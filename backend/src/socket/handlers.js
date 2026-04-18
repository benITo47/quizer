const db = require('../db');
const { ADMIN_KEY } = require('../middleware/adminAuth');

const adminSockets = new Map();   // joinCode → Set<socketId>
const sessionTimers = new Map();  // sessionId → { questionTimer, advanceTimer }

function getSession(joinCode) {
  return db.prepare('SELECT * FROM sessions WHERE join_code = ?').get(joinCode);
}

function getLeaderboard(sessionId) {
  return db.prepare(
    'SELECT id, nickname, score FROM participants WHERE session_id = ? ORDER BY score DESC, joined_at ASC'
  ).all(sessionId);
}

function getQuestions(quizId) {
  return db.prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY position').all(quizId);
}

function safeQuestion(q) {
  if (!q) return null;
  const base = { id: q.id, type: q.type, prompt: q.prompt, time_limit_s: q.time_limit_s, image_url: q.image_url || null };
  if (q.type === 'multiple_choice') {
    const opts = db.prepare('SELECT id, label, text FROM options WHERE question_id = ? ORDER BY label').all(q.id);
    return { ...base, options: opts };
  }
  return { ...base, options: [] };
}

function getAnswerCount(sessionId, questionId) {
  return db.prepare(
    'SELECT COUNT(*) as c FROM answers WHERE session_id = ? AND question_id = ?'
  ).get(sessionId, questionId).c;
}

function getParticipantCount(sessionId) {
  return db.prepare('SELECT COUNT(*) as c FROM participants WHERE session_id = ?').get(sessionId).c;
}

function emitToAdmins(io, joinCode, event, data) {
  const adminSet = adminSockets.get(joinCode);
  if (!adminSet) return;
  for (const id of adminSet) io.to(id).emit(event, data);
}

function clearTimers(sessionId) {
  const t = sessionTimers.get(sessionId);
  if (t) {
    clearTimeout(t.questionTimer);
    clearTimeout(t.advanceTimer);
    sessionTimers.delete(sessionId);
  }
}

// Show results for current question, then schedule auto-advance after 5s
function triggerResults(io, joinCode) {
  const session = getSession(joinCode);
  if (!session || session.status !== 'active') return;

  clearTimers(session.id);

  const leaderboard = getLeaderboard(session.id);
  let correctAnswer = null;
  const q = session.current_question_id
    ? db.prepare('SELECT * FROM questions WHERE id = ?').get(session.current_question_id)
    : null;
  if (q?.type === 'multiple_choice') {
    const opt = db.prepare('SELECT label, text FROM options WHERE question_id = ? AND is_correct = 1').get(q.id);
    if (opt) correctAnswer = opt;
  }

  // Send open answers to admin for review during the 5s window
  let distribution = [];
  if (q?.type === 'open_ended') {
    const answers = db.prepare(`
      SELECT a.id, p.nickname, a.answer_text, a.is_correct
      FROM answers a JOIN participants p ON p.id = a.participant_id
      WHERE a.session_id = ? AND a.question_id = ?
    `).all(session.id, q.id);
    emitToAdmins(io, joinCode, 'session:open_answers', { answers });
  } else if (q?.type === 'multiple_choice') {
    distribution = db.prepare(
      'SELECT answer_text as label, COUNT(*) as count FROM answers WHERE session_id = ? AND question_id = ? GROUP BY answer_text'
    ).all(session.id, q.id);
  }

  io.to(joinCode).emit('session:results', { leaderboard, correctAnswer, autoAdvanceIn: 5, distribution });

  // Auto-advance after 5 seconds
  const advanceTimer = setTimeout(() => {
    autoNextQuestion(io, joinCode);
  }, 5000);

  sessionTimers.set(session.id, { questionTimer: null, advanceTimer });
}

function autoNextQuestion(io, joinCode) {
  const session = getSession(joinCode);
  if (!session) return;

  const questions = getQuestions(session.quiz_id);
  const currentIdx = session.current_question_id
    ? questions.findIndex(q => q.id === session.current_question_id)
    : -1;
  const nextQuestion = questions[currentIdx + 1];

  if (!nextQuestion) {
    // No more questions — finish
    db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('finished', session.id);
    io.to(joinCode).emit('session:finished', { finalLeaderboard: getLeaderboard(session.id) });
    clearTimers(session.id);
    return;
  }

  startQuestion(io, joinCode, nextQuestion, questions);
}

function startQuestion(io, joinCode, question, questions) {
  const session = getSession(joinCode);
  if (!session) return;

  clearTimers(session.id);

  const startedAt = Date.now();
  db.prepare('UPDATE sessions SET current_question_id = ?, status = ?, question_started_at = ? WHERE id = ?')
    .run(question.id, 'active', startedAt, session.id);

  const questionIndex = questions.findIndex(q => q.id === question.id);
  io.to(joinCode).emit('session:question_start', {
    question: safeQuestion(question),
    questionIndex,
    totalQuestions: questions.length,
    timeLimitS: question.time_limit_s,
    startedAt,
  });

  emitToAdmins(io, joinCode, 'session:answer_count', {
    count: 0,
    total: getParticipantCount(session.id),
  });

  // Server-side timer: auto-show results when time runs out
  const questionTimer = setTimeout(() => {
    triggerResults(io, joinCode);
  }, question.time_limit_s * 1000);

  sessionTimers.set(session.id, { questionTimer, advanceTimer: null });
}

function registerSocketHandlers(io) {
  io.on('connection', (socket) => {

    // ─── Participant join ────────────────────────────────────────────────────
    socket.on('participant:join', ({ joinCode, nickname, participantId }) => {
      const session = getSession(joinCode);
      if (!session || session.status === 'finished') {
        return socket.emit('error', { message: 'Session not available' });
      }
      socket.join(joinCode);
      socket.data = { joinCode, participantId, nickname };

      const count = getParticipantCount(session.id);
      emitToAdmins(io, joinCode, 'session:participant_joined', { nickname, participantCount: count });

      // If question already in progress, sync them
      if (session.status === 'active' && session.current_question_id) {
        const q = db.prepare('SELECT * FROM questions WHERE id = ?').get(session.current_question_id);
        const questions = getQuestions(session.quiz_id);
        const idx = questions.findIndex(x => x.id === q.id);
        socket.emit('session:question_start', {
          question: safeQuestion(q),
          questionIndex: idx,
          totalQuestions: questions.length,
          timeLimitS: q.time_limit_s,
          startedAt: session.question_started_at,
        });
      }
    });

    // ─── Participant reconnect ───────────────────────────────────────────────
    socket.on('participant:reconnect', ({ joinCode, participantId }) => {
      const session = getSession(joinCode);
      if (!session) return socket.emit('error', { message: 'Session not found' });
      const participant = db.prepare('SELECT * FROM participants WHERE id = ? AND session_id = ?')
        .get(participantId, session.id);
      if (!participant) return socket.emit('error', { message: 'Participant not found' });

      socket.join(joinCode);
      socket.data = { joinCode, participantId, nickname: participant.nickname };

      if (session.status === 'active' && session.current_question_id) {
        const q = db.prepare('SELECT * FROM questions WHERE id = ?').get(session.current_question_id);
        const questions = getQuestions(session.quiz_id);
        const idx = questions.findIndex(x => x.id === q.id);
        socket.emit('session:question_start', {
          question: safeQuestion(q),
          questionIndex: idx,
          totalQuestions: questions.length,
          timeLimitS: q.time_limit_s,
          startedAt: session.question_started_at,
        });
      } else if (session.status === 'finished') {
        socket.emit('session:finished', { finalLeaderboard: getLeaderboard(session.id) });
      }
    });

    // ─── Participant answer ──────────────────────────────────────────────────
    socket.on('participant:answer', ({ participantId, questionId, answerText }) => {
      const { joinCode } = socket.data || {};
      if (!joinCode) return;
      const session = getSession(joinCode);
      if (!session || session.status !== 'active') return;
      if (session.current_question_id !== questionId) return;

      const existing = db.prepare('SELECT id FROM answers WHERE participant_id = ? AND question_id = ?')
        .get(participantId, questionId);
      if (existing) return;

      const question = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId);
      if (!question) return;

      let isCorrect = null;
      let points = 0;
      if (question.type === 'multiple_choice') {
        const correctOpt = db.prepare('SELECT label FROM options WHERE question_id = ? AND is_correct = 1').get(questionId);
        if (correctOpt && correctOpt.label === answerText) {
          isCorrect = 1;
          // Speed bonus: 500 base + up to 500 for answering quickly
          const elapsed = Date.now() - (session.question_started_at || Date.now());
          const ratio = Math.max(0, 1 - elapsed / (question.time_limit_s * 1000));
          points = Math.round(500 + 500 * ratio);
        } else {
          isCorrect = 0;
        }
      }

      try {
        db.prepare(
          'INSERT INTO answers (participant_id, question_id, session_id, answer_text, is_correct, points_awarded) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(participantId, questionId, session.id, answerText, isCorrect, points);
        if (points > 0) db.prepare('UPDATE participants SET score = score + ? WHERE id = ?').run(points, participantId);
      } catch (err) {
        if (err.message.includes('UNIQUE')) return;
        throw err;
      }

      const count = getAnswerCount(session.id, questionId);
      const total = getParticipantCount(session.id);
      emitToAdmins(io, joinCode, 'session:answer_count', { count, total });

      if (question.type === 'open_ended') {
        const answers = db.prepare(`
          SELECT a.id, p.nickname, a.answer_text, a.is_correct
          FROM answers a JOIN participants p ON p.id = a.participant_id
          WHERE a.session_id = ? AND a.question_id = ?
        `).all(session.id, questionId);
        emitToAdmins(io, joinCode, 'session:open_answers', { answers });
      }

      // All participants answered → trigger results early
      if (count >= total && total > 0) {
        triggerResults(io, joinCode);
      }
    });

    // ─── Admin join ──────────────────────────────────────────────────────────
    socket.on('admin:join', ({ joinCode, adminKey }) => {
      if (adminKey !== ADMIN_KEY) return socket.emit('error', { message: 'Invalid admin key' });
      const session = getSession(joinCode);
      if (!session) return socket.emit('error', { message: 'Session not found' });

      socket.join(joinCode);
      socket.data = { joinCode, isAdmin: true };
      if (!adminSockets.has(joinCode)) adminSockets.set(joinCode, new Set());
      adminSockets.get(joinCode).add(socket.id);

      const participants = db.prepare(
        'SELECT id, nickname, score FROM participants WHERE session_id = ? ORDER BY joined_at ASC'
      ).all(session.id);
      socket.emit('session:state', {
        status: session.status,
        participants,
        currentQuestionId: session.current_question_id,
        startedAt: session.question_started_at,
      });

      // If question active, send current answer count
      if (session.status === 'active' && session.current_question_id) {
        const count = getAnswerCount(session.id, session.current_question_id);
        const total = getParticipantCount(session.id);
        socket.emit('session:answer_count', { count, total });
      }
    });

    // ─── Admin start / next question (manual trigger still supported) ────────
    socket.on('admin:next_question', ({ joinCode }) => {
      if (!isAdmin(socket, joinCode)) return socket.emit('error', { message: 'Unauthorized' });
      const session = getSession(joinCode);
      if (!session) return;
      const questions = getQuestions(session.quiz_id);
      if (!questions.length) return socket.emit('error', { message: 'No questions in quiz' });

      let nextQuestion;
      if (!session.current_question_id) {
        nextQuestion = questions[0];
      } else {
        const idx = questions.findIndex(q => q.id === session.current_question_id);
        nextQuestion = questions[idx + 1];
      }
      if (!nextQuestion) return socket.emit('error', { message: 'No more questions' });
      startQuestion(io, joinCode, nextQuestion, questions);
    });

    // ─── Admin show results early (manual) ──────────────────────────────────
    socket.on('admin:show_results', ({ joinCode }) => {
      if (!isAdmin(socket, joinCode)) return socket.emit('error', { message: 'Unauthorized' });
      triggerResults(io, joinCode);
    });

    // ─── Admin grade answer ──────────────────────────────────────────────────
    socket.on('admin:grade_answer', ({ joinCode, answerId, isCorrect }) => {
      if (!isAdmin(socket, joinCode)) return socket.emit('error', { message: 'Unauthorized' });
      const answer = db.prepare('SELECT * FROM answers WHERE id = ?').get(answerId);
      if (!answer) return;

      const points = isCorrect ? 1000 : 0;
      const delta = points - (answer.points_awarded || 0);
      db.prepare('UPDATE answers SET is_correct = ?, points_awarded = ? WHERE id = ?')
        .run(isCorrect ? 1 : 0, points, answerId);
      if (delta !== 0) db.prepare('UPDATE participants SET score = score + ? WHERE id = ?').run(delta, answer.participant_id);

      const participant = db.prepare('SELECT nickname FROM participants WHERE id = ?').get(answer.participant_id);
      emitToAdmins(io, joinCode, 'session:answer_graded', {
        answerId, participantId: answer.participant_id,
        nickname: participant?.nickname, isCorrect: Boolean(isCorrect), pointsAwarded: points,
      });

      // Re-broadcast updated leaderboard so everyone sees score changes during results window
      const session = getSession(joinCode);
      if (session) {
        const leaderboard = getLeaderboard(session.id);
        io.to(joinCode).emit('session:leaderboard_update', { leaderboard });
      }
    });

    // ─── Admin finish session ────────────────────────────────────────────────
    socket.on('admin:finish_session', ({ joinCode }) => {
      if (!isAdmin(socket, joinCode)) return socket.emit('error', { message: 'Unauthorized' });
      const session = getSession(joinCode);
      if (!session) return;
      clearTimers(session.id);
      db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('finished', session.id);
      io.to(joinCode).emit('session:finished', { finalLeaderboard: getLeaderboard(session.id) });
    });

    // ─── Cleanup ─────────────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      const { joinCode, isAdmin: wasAdmin } = socket.data || {};
      if (wasAdmin && joinCode) {
        const set = adminSockets.get(joinCode);
        if (set) { set.delete(socket.id); if (!set.size) adminSockets.delete(joinCode); }
      }
    });
  });
}

function isAdmin(socket, joinCode) {
  return socket.data?.isAdmin && socket.data?.joinCode === joinCode;
}

module.exports = registerSocketHandlers;
