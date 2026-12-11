const express = require('express');
const db = require('../db');
const log = require('../log');

const router = express.Router();

// Get session state (public — for participant reconnect)
router.get('/:joinCode/state', async (req, res) => {
  const session = await db.get('sessions', req.params.joinCode);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  let currentQuestion = await db.get('questions', session.current_question_id);
  if (currentQuestion) {
    // Hide which option is correct from participants.
    currentQuestion.options = currentQuestion.options.map(({ id, label, text }) => ({ id, label, text }));
  }

  res.json({
    status: session.status,
    joinCode: session.join_code,
    currentQuestion: currentQuestion || null,
    participantCount: await db.count('participants', { session_id: session.id }),
  });
});

// Join session (public)
router.post('/:joinCode/join', async (req, res) => {
  const { nickname } = req.body;
  if (!nickname || !nickname.trim()) return res.status(400).json({ error: 'nickname required' });
  const name = nickname.trim();

  const session = await db.get('sessions', req.params.joinCode);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status === 'finished') return res.status(400).json({ error: 'Session already finished' });

  // The transaction makes the nickname check and the insert atomic,
  // replacing the old UNIQUE(session_id, nickname) constraint.
  const ref = db.col('participants').doc();
  const taken = await db.db.runTransaction(async (tx) => {
    const dup = await tx.get(
      db.col('participants').where('session_id', '==', session.id).where('nickname', '==', name)
    );
    if (!dup.empty) return true;
    tx.create(ref, { session_id: session.id, nickname: name, score: 0, joined_at: db.now() });
    return false;
  });
  if (taken) return res.status(409).json({ error: 'Nickname already taken in this session' });

  log.info('participant_joined', { joinCode: session.id, participantId: ref.id });
  res.status(201).json({ participantId: ref.id, nickname: name });
});

module.exports = router;
