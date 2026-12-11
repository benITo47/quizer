const db = require('../db');
const log = require('../log');
const { ADMIN_KEY } = require('../middleware/adminAuth');
const { gradeAnswer } = require('../routes/quizzes');
const { publishSessionFinished } = require('../events');

// ponytail: rooms, timers, and these maps live in process memory, so Cloud Run
// runs one instance (max_instance_count = 1). Scaling out needs the socket.io
// Redis adapter and timers moved to Cloud Tasks.
const adminSockets = new Map();   // joinCode → Set<socketId>
const sessionTimers = new Map();  // joinCode → { questionTimer, advanceTimer }
const resultsShown = new Set();   // joinCodes whose current question already shows results

function safeQuestion(q) {
  if (!q) return null;
  const base = { id: q.id, type: q.type, prompt: q.prompt, time_limit_s: q.time_limit_s, image_url: q.image_url || null };
  const options = q.type === 'multiple_choice' ? q.options.map(({ id, label, text }) => ({ id, label, text })) : [];
  return { ...base, options };
}

const getParticipantCount = (sessionId) => db.count('participants', { session_id: sessionId });
const getAnswerCount = (sessionId, questionId) =>
  db.count('answers', { session_id: sessionId, question_id: questionId });

async function getOpenAnswers(sessionId, questionId) {
  const answers = await db.getAnswers(sessionId, questionId);
  return answers.map(({ id, nickname, answer_text, is_correct }) => ({ id, nickname, answer_text, is_correct }));
}

function emitToAdmins(io, joinCode, event, data) {
  const adminSet = adminSockets.get(joinCode);
  if (!adminSet) return;
  for (const id of adminSet) io.to(id).emit(event, data);
}

function clearTimers(joinCode) {
  const t = sessionTimers.get(joinCode);
  if (t) {
    clearTimeout(t.questionTimer);
    clearTimeout(t.advanceTimer);
    sessionTimers.delete(joinCode);
  }
}

// Runs a timer callback and logs its failure instead of crashing the process.
function later(ms, fn, event) {
  return setTimeout(() => fn().catch(err => log.error('timer_failed', err, { event })), ms);
}

async function questionStartPayload(session, question) {
  const questions = await db.getQuestions(session.quiz_id);
  return {
    question: safeQuestion(question),
    questionIndex: questions.findIndex(q => q.id === question.id),
    totalQuestions: questions.length,
    timeLimitS: question.time_limit_s,
    startedAt: session.question_started_at,
  };
}

// Show results for current question, then schedule auto-advance after 5s
async function triggerResults(io, joinCode) {
  // Checked before any await, so two answers arriving together show results once.
  if (resultsShown.has(joinCode)) return;
  resultsShown.add(joinCode);

  const session = await db.get('sessions', joinCode);
  if (!session || session.status !== 'active') return;

  clearTimers(joinCode);

  const leaderboard = await db.getLeaderboard(session.id);
  const q = await db.get('questions', session.current_question_id);
  let correctAnswer = null;
  let distribution = [];
  if (q?.type === 'multiple_choice') {
    const opt = q.options.find(o => o.is_correct);
    if (opt) correctAnswer = { label: opt.label, text: opt.text };
    const counts = {};
    for (const a of await db.getAnswers(session.id, q.id)) counts[a.answer_text] = (counts[a.answer_text] || 0) + 1;
    distribution = Object.entries(counts).map(([label, count]) => ({ label, count }));
  } else if (q?.type === 'open_ended') {
    // Send open answers to admin for review during the 5s window
    emitToAdmins(io, joinCode, 'session:open_answers', { answers: await getOpenAnswers(session.id, q.id) });
  }

  io.to(joinCode).emit('session:results', { leaderboard, correctAnswer, autoAdvanceIn: 5, distribution });

  const advanceTimer = later(5000, () => autoNextQuestion(io, joinCode), 'auto_advance');
  sessionTimers.set(joinCode, { questionTimer: null, advanceTimer });
}

async function autoNextQuestion(io, joinCode) {
  const session = await db.get('sessions', joinCode);
  if (!session || session.status !== 'active') return;

  const questions = await db.getQuestions(session.quiz_id);
  const currentIdx = questions.findIndex(q => q.id === session.current_question_id);
  const nextQuestion = questions[currentIdx + 1];

  if (!nextQuestion) return finishSession(io, joinCode);
  await startQuestion(io, joinCode, nextQuestion);
}

async function startQuestion(io, joinCode, question) {
  clearTimers(joinCode);
  resultsShown.delete(joinCode);

  const startedAt = Date.now();
  await db.col('sessions').doc(joinCode).update({
    current_question_id: question.id, status: 'active', question_started_at: startedAt,
  });
  const session = await db.get('sessions', joinCode);

  io.to(joinCode).emit('session:question_start', await questionStartPayload(session, question));
  emitToAdmins(io, joinCode, 'session:answer_count', { count: 0, total: await getParticipantCount(joinCode) });
  log.info('question_started', { joinCode, questionId: question.id, questionType: question.type });

  // Server-side timer: auto-show results when time runs out
  const questionTimer = later(question.time_limit_s * 1000, () => triggerResults(io, joinCode), 'question_timeout');
  sessionTimers.set(joinCode, { questionTimer, advanceTimer: null });
}

async function finishSession(io, joinCode) {
  clearTimers(joinCode);
  resultsShown.delete(joinCode);
  await db.col('sessions').doc(joinCode).update({ status: 'finished' });
  const finalLeaderboard = await db.getLeaderboard(joinCode);
  io.to(joinCode).emit('session:finished', { finalLeaderboard });
  log.info('session_finished', { joinCode, participants: finalLeaderboard.length });

  try {
    await publishSessionFinished(await db.getSessionResults(joinCode));
  } catch (err) {
    log.error('session_results_publish_failed', err, { joinCode });
  }
}

function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    // Handlers are async, so each socket's events run one at a time, in arrival order
    // (as they did with synchronous SQLite): a double-submitted answer keeps the first one.
    // Errors are logged instead of crashing the process.
    let queue = Promise.resolve();
    const on = (event, fn) => socket.on(event, (payload) => {
      queue = queue
        .then(() => fn(payload || {}))
        .catch(err => log.error('socket_handler_failed', err, { event }));
    });

    // ─── Participant join ────────────────────────────────────────────────────
    on('participant:join', async ({ joinCode, nickname, participantId }) => {
      const session = await db.get('sessions', joinCode);
      if (!session || session.status === 'finished') {
        return socket.emit('error', { message: 'Session not available' });
      }
      socket.join(joinCode);
      socket.data = { joinCode, participantId, nickname };

      const count = await getParticipantCount(session.id);
      emitToAdmins(io, joinCode, 'session:participant_joined', { nickname, participantCount: count });

      // If question already in progress, sync them
      if (session.status === 'active' && session.current_question_id) {
        const q = await db.get('questions', session.current_question_id);
        socket.emit('session:question_start', await questionStartPayload(session, q));
      }
    });

    // ─── Participant reconnect ───────────────────────────────────────────────
    on('participant:reconnect', async ({ joinCode, participantId }) => {
      const session = await db.get('sessions', joinCode);
      if (!session) return socket.emit('error', { message: 'Session not found' });
      const participant = await db.get('participants', participantId);
      if (!participant || participant.session_id !== session.id) {
        return socket.emit('error', { message: 'Participant not found' });
      }

      socket.join(joinCode);
      socket.data = { joinCode, participantId, nickname: participant.nickname };

      if (session.status === 'active' && session.current_question_id) {
        const q = await db.get('questions', session.current_question_id);
        socket.emit('session:question_start', await questionStartPayload(session, q));
      } else if (session.status === 'finished') {
        socket.emit('session:finished', { finalLeaderboard: await db.getLeaderboard(session.id) });
      }
    });

    // ─── Participant answer ──────────────────────────────────────────────────
    on('participant:answer', async ({ participantId, questionId, answerText }) => {
      const { joinCode } = socket.data || {};
      if (!joinCode || !participantId) return;
      const session = await db.get('sessions', joinCode);
      if (!session || session.status !== 'active') return;
      if (session.current_question_id !== questionId) return;

      const question = await db.get('questions', questionId);
      if (!question) return;

      const latencyMs = Date.now() - (session.question_started_at || Date.now());
      let isCorrect = null;
      let points = 0;
      if (question.type === 'multiple_choice') {
        const correctOpt = question.options.find(o => o.is_correct);
        if (correctOpt && correctOpt.label === answerText) {
          isCorrect = 1;
          // Speed bonus: 500 base + up to 500 for answering quickly
          const ratio = Math.max(0, 1 - latencyMs / (question.time_limit_s * 1000));
          points = Math.round(500 + 500 * ratio);
        } else {
          isCorrect = 0;
        }
      }

      // The document ID allows one answer per participant and question:
      // create() fails if the participant already answered.
      try {
        await db.col('answers').doc(`${participantId}_${questionId}`).create({
          participant_id: participantId,
          question_id: questionId,
          session_id: session.id,
          answer_text: answerText,
          is_correct: isCorrect,
          points_awarded: points,
          submitted_at: db.now(),
        });
      } catch (err) {
        if (err.code === 6) return; // ALREADY_EXISTS: duplicate answer, ignore
        throw err;
      }
      if (points > 0) {
        await db.col('participants').doc(participantId).update({ score: db.FieldValue.increment(points) });
      }

      // Feeds the log-based metrics in infra/monitoring.tf.
      log.info('answer_submitted', {
        joinCode,
        questionType: question.type,
        result: isCorrect === null ? 'pending' : isCorrect ? 'correct' : 'wrong',
        latency_ms: latencyMs,
        points,
      });

      const [count, total] = await Promise.all([
        getAnswerCount(session.id, questionId),
        getParticipantCount(session.id),
      ]);
      emitToAdmins(io, joinCode, 'session:answer_count', { count, total });

      if (question.type === 'open_ended') {
        emitToAdmins(io, joinCode, 'session:open_answers', { answers: await getOpenAnswers(session.id, questionId) });
      }

      // All participants answered → trigger results early
      if (count >= total && total > 0) await triggerResults(io, joinCode);
    });

    // ─── Admin join ──────────────────────────────────────────────────────────
    on('admin:join', async ({ joinCode, adminKey }) => {
      if (adminKey !== ADMIN_KEY) return socket.emit('error', { message: 'Invalid admin key' });
      const session = await db.get('sessions', joinCode);
      if (!session) return socket.emit('error', { message: 'Session not found' });

      socket.join(joinCode);
      socket.data = { joinCode, isAdmin: true };
      if (!adminSockets.has(joinCode)) adminSockets.set(joinCode, new Set());
      adminSockets.get(joinCode).add(socket.id);

      const participants = (await db.where('participants', 'session_id', session.id))
        .sort((a, b) => a.joined_at.localeCompare(b.joined_at))
        .map(({ id, nickname, score }) => ({ id, nickname, score }));
      socket.emit('session:state', {
        status: session.status,
        participants,
        currentQuestionId: session.current_question_id,
        startedAt: session.question_started_at,
      });

      // If question active, send current answer count
      if (session.status === 'active' && session.current_question_id) {
        const [count, total] = await Promise.all([
          getAnswerCount(session.id, session.current_question_id),
          getParticipantCount(session.id),
        ]);
        socket.emit('session:answer_count', { count, total });
      }
    });

    // ─── Admin start / next question (manual trigger still supported) ────────
    on('admin:next_question', async ({ joinCode }) => {
      if (!isAdmin(socket, joinCode)) return socket.emit('error', { message: 'Unauthorized' });
      const session = await db.get('sessions', joinCode);
      if (!session) return;
      const questions = await db.getQuestions(session.quiz_id);
      if (!questions.length) return socket.emit('error', { message: 'No questions in quiz' });

      const idx = session.current_question_id
        ? questions.findIndex(q => q.id === session.current_question_id)
        : -1;
      const nextQuestion = questions[idx + 1];
      if (!nextQuestion) return socket.emit('error', { message: 'No more questions' });
      await startQuestion(io, joinCode, nextQuestion);
    });

    // ─── Admin show results early (manual) ──────────────────────────────────
    on('admin:show_results', async ({ joinCode }) => {
      if (!isAdmin(socket, joinCode)) return socket.emit('error', { message: 'Unauthorized' });
      await triggerResults(io, joinCode);
    });

    // ─── Admin grade answer ──────────────────────────────────────────────────
    on('admin:grade_answer', async ({ joinCode, answerId, isCorrect }) => {
      if (!isAdmin(socket, joinCode)) return socket.emit('error', { message: 'Unauthorized' });
      const answer = await db.get('answers', answerId);
      if (!answer || answer.session_id !== joinCode) return;

      const points = await gradeAnswer(answer, isCorrect);
      const participant = await db.get('participants', answer.participant_id);
      emitToAdmins(io, joinCode, 'session:answer_graded', {
        answerId, participantId: answer.participant_id,
        nickname: participant?.nickname, isCorrect: Boolean(isCorrect), pointsAwarded: points,
      });

      // Re-broadcast updated leaderboard so everyone sees score changes during results window
      io.to(joinCode).emit('session:leaderboard_update', { leaderboard: await db.getLeaderboard(joinCode) });
    });

    // ─── Admin finish session ────────────────────────────────────────────────
    on('admin:finish_session', async ({ joinCode }) => {
      if (!isAdmin(socket, joinCode)) return socket.emit('error', { message: 'Unauthorized' });
      if (!(await db.get('sessions', joinCode))) return;
      await finishSession(io, joinCode);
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
