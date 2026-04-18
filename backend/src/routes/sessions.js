const express = require('express');
const db = require('../db');

const router = express.Router();

// Get session state (public — for participant reconnect)
router.get('/:joinCode/state', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE join_code = ?').get(req.params.joinCode);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  let currentQuestion = null;
  if (session.current_question_id) {
    currentQuestion = db.prepare('SELECT * FROM questions WHERE id = ?').get(session.current_question_id);
    if (currentQuestion && currentQuestion.type === 'multiple_choice') {
      currentQuestion.options = db.prepare(
        'SELECT id, label, text FROM options WHERE question_id = ? ORDER BY label'
      ).all(currentQuestion.id);
    }
  }

  const participantCount = db.prepare('SELECT COUNT(*) as c FROM participants WHERE session_id = ?').get(session.id).c;

  res.json({
    status: session.status,
    joinCode: session.join_code,
    currentQuestion,
    participantCount,
  });
});

// Join session (public)
router.post('/:joinCode/join', (req, res) => {
  const { nickname } = req.body;
  if (!nickname || !nickname.trim()) return res.status(400).json({ error: 'nickname required' });

  const session = db.prepare('SELECT * FROM sessions WHERE join_code = ?').get(req.params.joinCode);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status === 'finished') return res.status(400).json({ error: 'Session already finished' });

  try {
    const result = db.prepare(
      'INSERT INTO participants (session_id, nickname) VALUES (?, ?)'
    ).run(session.id, nickname.trim());
    res.status(201).json({ participantId: result.lastInsertRowid, nickname: nickname.trim() });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'Nickname already taken in this session' });
    }
    throw err;
  }
});

module.exports = router;
