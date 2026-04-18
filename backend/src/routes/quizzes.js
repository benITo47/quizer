const express = require('express');
const db = require('../db');
const { adminAuth } = require('../middleware/adminAuth');

const router = express.Router();
router.use(adminAuth);

// List all quizzes
router.get('/quizzes', (req, res) => {
  const quizzes = db.prepare('SELECT * FROM quizzes ORDER BY created_at DESC').all();
  res.json(quizzes);
});

// Create quiz
router.post('/quizzes', (req, res) => {
  const { title } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const result = db.prepare('INSERT INTO quizzes (title) VALUES (?)').run(title);
  res.status(201).json({ id: result.lastInsertRowid, title });
});

// Get quiz with questions and options
router.get('/quizzes/:id', (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Not found' });
  const questions = db.prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY position').all(quiz.id);
  for (const q of questions) {
    q.options = db.prepare('SELECT * FROM options WHERE question_id = ? ORDER BY label').all(q.id);
  }
  res.json({ ...quiz, questions });
});

// Update quiz title
router.put('/quizzes/:id', (req, res) => {
  const { title } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const result = db.prepare('UPDATE quizzes SET title = ? WHERE id = ?').run(title, req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'Not found' });
  res.json({ id: Number(req.params.id), title });
});

// Delete quiz (cascades to questions → options → answers via schema)
router.delete('/quizzes/:id', (req, res) => {
  const result = db.prepare('DELETE FROM quizzes WHERE id = ?').run(req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'Not found' });
  res.status(204).end();
});

// Add question to quiz
router.post('/quizzes/:id/questions', (req, res) => {
  const { type, prompt, time_limit_s = 30, image_url, options } = req.body;
  if (!type || !prompt) return res.status(400).json({ error: 'type and prompt required' });

  const quiz = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

  const maxPos = db.prepare('SELECT COALESCE(MAX(position), 0) as m FROM questions WHERE quiz_id = ?').get(req.params.id);
  const position = (maxPos ? maxPos.m : 0) + 1;

  const result = db.prepare(
    'INSERT INTO questions (quiz_id, position, type, prompt, time_limit_s, image_url) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(Number(req.params.id), position, type, prompt, Number(time_limit_s), image_url || null);

  const questionId = result.lastInsertRowid;

  if (type === 'multiple_choice' && Array.isArray(options)) {
    const insertOpt = db.prepare('INSERT INTO options (question_id, label, text, is_correct) VALUES (?, ?, ?, ?)');
    for (const opt of options) {
      insertOpt.run(questionId, opt.label, opt.text, opt.is_correct ? 1 : 0);
    }
  }

  const question = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId);
  question.options = db.prepare('SELECT * FROM options WHERE question_id = ?').all(questionId);
  res.status(201).json(question);
});

// Reorder questions
router.put('/quizzes/:id/questions/reorder', (req, res) => {
  const { orderedIds } = req.body;
  if (!Array.isArray(orderedIds)) return res.status(400).json({ error: 'orderedIds required' });
  const update = db.prepare('UPDATE questions SET position = ? WHERE id = ? AND quiz_id = ?');
  const tx = db.transaction(() => {
    orderedIds.forEach((qid, idx) => update.run(idx + 1, Number(qid), Number(req.params.id)));
  });
  tx();
  res.status(204).end();
});

// Update question
router.put('/questions/:id', (req, res) => {
  const { prompt, time_limit_s, image_url, options } = req.body;
  const q = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.id);
  if (!q) return res.status(404).json({ error: 'Not found' });

  db.prepare('UPDATE questions SET prompt = ?, time_limit_s = ?, image_url = ? WHERE id = ?').run(
    prompt ?? q.prompt,
    Number(time_limit_s ?? q.time_limit_s),
    image_url !== undefined ? (image_url || null) : q.image_url,
    Number(req.params.id)
  );

  if (q.type === 'multiple_choice' && Array.isArray(options)) {
    db.prepare('DELETE FROM options WHERE question_id = ?').run(Number(req.params.id));
    const insertOpt = db.prepare('INSERT INTO options (question_id, label, text, is_correct) VALUES (?, ?, ?, ?)');
    for (const opt of options) {
      insertOpt.run(Number(req.params.id), opt.label, opt.text, opt.is_correct ? 1 : 0);
    }
  }

  const updated = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.id);
  updated.options = db.prepare('SELECT * FROM options WHERE question_id = ?').all(req.params.id);
  res.json(updated);
});

// Delete question (cascades to options + answers via schema)
router.delete('/questions/:id', (req, res) => {
  const result = db.prepare('DELETE FROM questions WHERE id = ?').run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'Not found' });
  res.status(204).end();
});

// Start session
router.post('/quizzes/:id/sessions', (req, res) => {
  const { generateJoinCode } = require('../utils/joinCode');
  const quiz = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });
  const joinCode = generateJoinCode();
  const result = db.prepare('INSERT INTO sessions (quiz_id, join_code) VALUES (?, ?)').run(Number(req.params.id), joinCode);
  res.status(201).json({ joinCode, sessionId: result.lastInsertRowid });
});

// Get session state (admin)
router.get('/sessions/:joinCode', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE join_code = ?').get(req.params.joinCode);
  if (!session) return res.status(404).json({ error: 'Not found' });
  const participants = db.prepare('SELECT * FROM participants WHERE session_id = ? ORDER BY score DESC').all(session.id);
  res.json({ ...session, participants });
});

// Get answers for current question (admin)
router.get('/sessions/:joinCode/answers', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE join_code = ?').get(req.params.joinCode);
  if (!session || !session.current_question_id) return res.json({ answers: [] });
  const answers = db.prepare(`
    SELECT a.*, p.nickname FROM answers a
    JOIN participants p ON p.id = a.participant_id
    WHERE a.session_id = ? AND a.question_id = ?
  `).all(session.id, session.current_question_id);
  res.json({ answers });
});

// Grade answer
router.patch('/answers/:id/grade', (req, res) => {
  const { isCorrect } = req.body;
  const points = isCorrect ? 1000 : 0;
  const answer = db.prepare('SELECT * FROM answers WHERE id = ?').get(req.params.id);
  if (!answer) return res.status(404).json({ error: 'Not found' });

  const prevPoints = answer.points_awarded || 0;
  db.prepare('UPDATE answers SET is_correct = ?, points_awarded = ? WHERE id = ?').run(
    isCorrect ? 1 : 0, points, Number(req.params.id)
  );
  // Adjust score by delta
  const delta = points - prevPoints;
  if (delta !== 0) {
    db.prepare('UPDATE participants SET score = score + ? WHERE id = ?').run(delta, answer.participant_id);
  }
  res.json({ id: Number(req.params.id), isCorrect, points });
});

// List all sessions (archive)
router.get('/sessions', (req, res) => {
  const sessions = db.prepare(`
    SELECT s.*, q.title as quiz_title,
      (SELECT COUNT(*) FROM participants WHERE session_id = s.id) as participant_count
    FROM sessions s JOIN quizzes q ON q.id = s.quiz_id
    ORDER BY s.created_at DESC
  `).all();
  res.json(sessions);
});

// Full session results: questions + all answers per participant
router.get('/sessions/:joinCode/results', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE join_code = ?').get(req.params.joinCode);
  if (!session) return res.status(404).json({ error: 'Not found' });

  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(session.quiz_id);
  const participants = db.prepare(
    'SELECT * FROM participants WHERE session_id = ? ORDER BY score DESC'
  ).all(session.id);
  const questions = db.prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY position').all(session.quiz_id);

  for (const q of questions) {
    q.options = db.prepare('SELECT * FROM options WHERE question_id = ? ORDER BY label').all(q.id);
    q.answers = db.prepare(`
      SELECT a.*, p.nickname FROM answers a
      JOIN participants p ON p.id = a.participant_id
      WHERE a.session_id = ? AND a.question_id = ?
      ORDER BY a.submitted_at
    `).all(session.id, q.id);
  }

  res.json({ session, quiz, participants, questions });
});

module.exports = router;
