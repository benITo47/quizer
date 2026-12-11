const express = require('express');
const db = require('../db');
const log = require('../log');
const { adminAuth } = require('../middleware/adminAuth');
const { generateJoinCode } = require('../utils/joinCode');
const { generateQuiz } = require('../ai');

const router = express.Router();
router.use(adminAuth);

// Firestore error code 6 means the document already exists.
const ALREADY_EXISTS = 6;

function toOptions(questionId, options) {
  if (!Array.isArray(options)) return [];
  return options.map(o => ({
    id: `${questionId}_${o.label}`,
    label: o.label,
    text: o.text,
    is_correct: o.is_correct ? 1 : 0,
  }));
}

// List all quizzes
router.get('/quizzes', async (req, res) => {
  const snap = await db.col('quizzes').orderBy('created_at', 'desc').get();
  res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
});

// Create quiz
router.post('/quizzes', async (req, res) => {
  const { title } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const ref = await db.col('quizzes').add({ title, created_at: db.now() });
  log.info('quiz_created', { quizId: ref.id });
  res.status(201).json({ id: ref.id, title });
});

// Get quiz with questions and options
router.get('/quizzes/:id', async (req, res) => {
  const quiz = await db.get('quizzes', req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Not found' });
  res.json({ ...quiz, questions: await db.getQuestions(quiz.id) });
});

// Update quiz title
router.put('/quizzes/:id', async (req, res) => {
  const { title } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  if (!(await db.get('quizzes', req.params.id))) return res.status(404).json({ error: 'Not found' });
  await db.col('quizzes').doc(req.params.id).update({ title });
  res.json({ id: req.params.id, title });
});

// Delete quiz with its questions, sessions, participants, and answers
// (the old schema did this with ON DELETE CASCADE).
router.delete('/quizzes/:id', async (req, res) => {
  const quiz = await db.get('quizzes', req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Not found' });
  const sessions = await db.where('sessions', 'quiz_id', quiz.id);
  for (const s of sessions) {
    await db.deleteWhere('answers', 'session_id', s.id);
    await db.deleteWhere('participants', 'session_id', s.id);
  }
  await db.deleteWhere('sessions', 'quiz_id', quiz.id);
  await db.deleteWhere('questions', 'quiz_id', quiz.id);
  await db.col('quizzes').doc(quiz.id).delete();
  res.status(204).end();
});

// Add question to quiz
router.post('/quizzes/:id/questions', async (req, res) => {
  const { type, prompt, time_limit_s = 30, image_url, options } = req.body;
  if (!type || !prompt) return res.status(400).json({ error: 'type and prompt required' });

  const quiz = await db.get('quizzes', req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

  const existing = await db.getQuestions(quiz.id);
  const position = existing.reduce((max, q) => Math.max(max, q.position), 0) + 1;

  const ref = db.col('questions').doc();
  const question = {
    quiz_id: quiz.id,
    position,
    type,
    prompt,
    time_limit_s: Number(time_limit_s),
    image_url: image_url || null,
    options: type === 'multiple_choice' ? toOptions(ref.id, options) : [],
  };
  await ref.set(question);
  res.status(201).json({ id: ref.id, ...question });
});

// Reorder questions
router.put('/quizzes/:id/questions/reorder', async (req, res) => {
  const { orderedIds } = req.body;
  if (!Array.isArray(orderedIds)) return res.status(400).json({ error: 'orderedIds required' });
  const batch = db.db.batch();
  const own = new Set((await db.getQuestions(req.params.id)).map(q => q.id));
  orderedIds.forEach((qid, idx) => {
    if (own.has(String(qid))) batch.update(db.col('questions').doc(String(qid)), { position: idx + 1 });
  });
  await batch.commit();
  res.status(204).end();
});

// Update question
router.put('/questions/:id', async (req, res) => {
  const { prompt, time_limit_s, image_url, options } = req.body;
  const q = await db.get('questions', req.params.id);
  if (!q) return res.status(404).json({ error: 'Not found' });

  const update = {
    prompt: prompt ?? q.prompt,
    time_limit_s: Number(time_limit_s ?? q.time_limit_s),
    image_url: image_url !== undefined ? (image_url || null) : q.image_url,
  };
  if (q.type === 'multiple_choice' && Array.isArray(options)) update.options = toOptions(q.id, options);
  await db.col('questions').doc(q.id).update(update);
  res.json({ ...q, ...update });
});

// Delete question and its answers
router.delete('/questions/:id', async (req, res) => {
  if (!(await db.get('questions', req.params.id))) return res.status(404).json({ error: 'Not found' });
  await db.deleteWhere('answers', 'question_id', req.params.id);
  await db.col('questions').doc(req.params.id).delete();
  res.status(204).end();
});

// Start session
router.post('/quizzes/:id/sessions', async (req, res) => {
  const quiz = await db.get('quizzes', req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });
  for (;;) {
    const joinCode = generateJoinCode();
    try {
      await db.col('sessions').doc(joinCode).create({
        quiz_id: quiz.id,
        join_code: joinCode,
        status: 'lobby',
        current_question_id: null,
        question_started_at: null,
        created_at: db.now(),
      });
      log.info('session_created', { joinCode, quizId: quiz.id });
      return res.status(201).json({ joinCode, sessionId: joinCode });
    } catch (err) {
      if (err.code !== ALREADY_EXISTS) throw err;
    }
  }
});

// Get session state (admin)
router.get('/sessions/:joinCode', async (req, res) => {
  const session = await db.get('sessions', req.params.joinCode);
  if (!session) return res.status(404).json({ error: 'Not found' });
  const participants = (await db.where('participants', 'session_id', session.id))
    .sort((a, b) => b.score - a.score);
  res.json({ ...session, participants });
});

// Get answers for current question (admin)
router.get('/sessions/:joinCode/answers', async (req, res) => {
  const session = await db.get('sessions', req.params.joinCode);
  if (!session || !session.current_question_id) return res.json({ answers: [] });
  res.json({ answers: await db.getAnswers(session.id, session.current_question_id) });
});

// Grade answer
router.patch('/answers/:id/grade', async (req, res) => {
  const { isCorrect } = req.body;
  const answer = await db.get('answers', req.params.id);
  if (!answer) return res.status(404).json({ error: 'Not found' });
  const points = await gradeAnswer(answer, isCorrect);
  res.json({ id: req.params.id, isCorrect, points });
});

// Sets an open answer's grade and adjusts the participant's score by the delta.
async function gradeAnswer(answer, isCorrect) {
  const points = isCorrect ? 1000 : 0;
  const delta = points - (answer.points_awarded || 0);
  const batch = db.db.batch();
  batch.update(db.col('answers').doc(answer.id), { is_correct: isCorrect ? 1 : 0, points_awarded: points });
  if (delta !== 0) {
    batch.update(db.col('participants').doc(answer.participant_id), { score: db.FieldValue.increment(delta) });
  }
  await batch.commit();
  log.info('answer_graded', { answerId: answer.id, result: isCorrect ? 'correct' : 'wrong' });
  return points;
}

// List all sessions (archive)
router.get('/sessions', async (req, res) => {
  const [sessions, quizzes] = await Promise.all([
    db.col('sessions').orderBy('created_at', 'desc').get(),
    db.col('quizzes').get(),
  ]);
  const titles = Object.fromEntries(quizzes.docs.map(d => [d.id, d.data().title]));
  const rows = await Promise.all(sessions.docs.map(async d => ({
    id: d.id,
    ...d.data(),
    quiz_title: titles[d.data().quiz_id],
    participant_count: await db.count('participants', { session_id: d.id }),
  })));
  res.json(rows);
});

// Generate quiz questions with Gemini. Returns a draft; the editor saves it through the usual routes.
router.post('/ai/generate-quiz', async (req, res) => {
  const { topic, count = 5, difficulty = 'medium' } = req.body;
  if (typeof topic !== 'string' || topic.trim().length < 3 || topic.length > 300) {
    return res.status(400).json({ error: 'topic must be 3–300 characters' });
  }
  if (!Number.isInteger(count) || count < 1 || count > 10) {
    return res.status(400).json({ error: 'count must be an integer from 1 to 10' });
  }
  if (!['easy', 'medium', 'hard'].includes(difficulty)) {
    return res.status(400).json({ error: 'difficulty must be easy, medium, or hard' });
  }
  try {
    const quiz = await generateQuiz({ topic: topic.trim(), count, difficulty });
    if (!quiz.questions.length) return res.status(502).json({ error: 'The AI returned no usable questions. Try again.' });
    res.json(quiz);
  } catch (err) {
    log.error('ai_quiz_generation_failed', err);
    res.status(502).json({ error: 'AI generation failed. Try again in a moment.' });
  }
});

// Full session results: questions + all answers per participant
router.get('/sessions/:joinCode/results', async (req, res) => {
  const results = await db.getSessionResults(req.params.joinCode);
  if (!results) return res.status(404).json({ error: 'Not found' });
  res.json(results);
});

module.exports = router;
module.exports.gradeAnswer = gradeAnswer;
