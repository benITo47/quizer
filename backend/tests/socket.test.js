const { createServer } = require('./helpers');
const { io: Client } = require('socket.io-client');
const request = require('supertest');

const KEY = process.env.ADMIN_KEY;
const adminHeaders = { 'x-admin-key': KEY };

let server, app, serverUrl;

beforeAll((done) => {
  const created = createServer();
  server = created.server;
  app = created.app;
  server.listen(0, () => {
    serverUrl = `http://localhost:${server.address().port}`;
    done();
  });
});

afterAll((done) => {
  server.close(done);
});

function connectClient(opts = {}) {
  return Client(serverUrl, { autoConnect: true, transports: ['websocket'], ...opts });
}

function waitFor(socket, event) {
  return new Promise((resolve) => socket.once(event, resolve));
}

function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// ─── Setup helpers ────────────────────────────────────────────────────────────
async function createQuizWithQuestion({ type = 'multiple_choice' } = {}) {
  const quiz = await request(app).post('/api/admin/quizzes').set(adminHeaders).send({ title: 'Socket Quiz' });
  const quizId = quiz.body.id;

  const options = type === 'multiple_choice' ? [
    { label: 'A', text: 'Wrong', is_correct: false },
    { label: 'B', text: 'Right', is_correct: true },
    { label: 'C', text: 'Wrong', is_correct: false },
    { label: 'D', text: 'Wrong', is_correct: false },
  ] : undefined;

  await request(app)
    .post(`/api/admin/quizzes/${quizId}/questions`)
    .set(adminHeaders)
    .send({ type, prompt: 'Test question?', time_limit_s: 30, options });

  const session = await request(app).post(`/api/admin/quizzes/${quizId}/sessions`).set(adminHeaders);
  return { quizId, joinCode: session.body.joinCode };
}

async function joinParticipant(joinCode, nickname) {
  const res = await request(app).post(`/api/sessions/${joinCode}/join`).send({ nickname });
  return res.body.participantId;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Admin socket auth', () => {
  it('emits session:state on valid admin:join', async () => {
    const { joinCode } = await createQuizWithQuestion();
    const admin = connectClient();
    admin.emit('admin:join', { joinCode, adminKey: KEY });
    const state = await waitFor(admin, 'session:state');
    expect(state.status).toBe('lobby');
    admin.disconnect();
  });

  it('emits error on invalid admin key', async () => {
    const { joinCode } = await createQuizWithQuestion();
    const admin = connectClient();
    admin.emit('admin:join', { joinCode, adminKey: 'bad-key' });
    const err = await waitFor(admin, 'error');
    expect(err.message).toMatch(/invalid admin key/i);
    admin.disconnect();
  });
});

describe('Participant join via socket', () => {
  it('admin receives participant_joined when participant connects', async () => {
    const { joinCode } = await createQuizWithQuestion();
    const participantId = await joinParticipant(joinCode, 'Bob');

    const admin = connectClient();
    admin.emit('admin:join', { joinCode, adminKey: KEY });
    await waitFor(admin, 'session:state');

    const participant = connectClient();
    const joined = waitFor(admin, 'session:participant_joined');
    participant.emit('participant:join', { joinCode, nickname: 'Bob', participantId });

    const data = await joined;
    expect(data.nickname).toBe('Bob');
    admin.disconnect();
    participant.disconnect();
  });
});

describe('Question flow', () => {
  it('admin:next_question starts first question for all clients', async () => {
    const { joinCode } = await createQuizWithQuestion();
    const participantId = await joinParticipant(joinCode, 'Player1');

    const admin = connectClient();
    const participant = connectClient();

    admin.emit('admin:join', { joinCode, adminKey: KEY });
    await waitFor(admin, 'session:state');

    participant.emit('participant:join', { joinCode, nickname: 'Player1', participantId });
    await waitFor(admin, 'session:participant_joined');

    admin.emit('admin:next_question', { joinCode });

    const [adminQ, partQ] = await Promise.all([
      waitFor(admin, 'session:question_start'),
      waitFor(participant, 'session:question_start'),
    ]);

    expect(adminQ.question.prompt).toBe('Test question?');
    expect(adminQ.questionIndex).toBe(0);
    expect(adminQ.totalQuestions).toBe(1);
    expect(adminQ.startedAt).toBeDefined();
    expect(partQ.question.options).toBeDefined();
    // is_correct must not be leaked to participants
    partQ.question.options.forEach(o => expect(o.is_correct).toBeUndefined());

    admin.disconnect();
    participant.disconnect();
  });
});

describe('Participant answering', () => {
  it('correct MC answer awards 500-1000 speed-based points', async () => {
    const { joinCode } = await createQuizWithQuestion({ type: 'multiple_choice' });
    const participantId = await joinParticipant(joinCode, 'Speedy');

    const admin = connectClient();
    const participant = connectClient();

    admin.emit('admin:join', { joinCode, adminKey: KEY });
    await waitFor(admin, 'session:state');
    participant.emit('participant:join', { joinCode, nickname: 'Speedy', participantId });
    await waitFor(admin, 'session:participant_joined');

    admin.emit('admin:next_question', { joinCode });
    const { question } = await waitFor(participant, 'session:question_start');

    participant.emit('participant:answer', { participantId, questionId: question.id, answerText: 'B' });

    const results = await waitFor(participant, 'session:results');
    expect(results.leaderboard).toHaveLength(1);
    const score = results.leaderboard[0].score;
    expect(score).toBeGreaterThanOrEqual(500);
    expect(score).toBeLessThanOrEqual(1000);

    admin.disconnect();
    participant.disconnect();
  });

  it('wrong MC answer awards 0 points', async () => {
    const { joinCode } = await createQuizWithQuestion({ type: 'multiple_choice' });
    const participantId = await joinParticipant(joinCode, 'WrongPlayer');

    const admin = connectClient();
    const participant = connectClient();

    admin.emit('admin:join', { joinCode, adminKey: KEY });
    await waitFor(admin, 'session:state');
    participant.emit('participant:join', { joinCode, nickname: 'WrongPlayer', participantId });
    await waitFor(admin, 'session:participant_joined');

    admin.emit('admin:next_question', { joinCode });
    const { question } = await waitFor(participant, 'session:question_start');

    participant.emit('participant:answer', { participantId, questionId: question.id, answerText: 'A' });

    const results = await waitFor(participant, 'session:results');
    expect(results.leaderboard[0].score).toBe(0);

    admin.disconnect();
    participant.disconnect();
  });

  it('all participants answered → auto-triggers results (no admin action needed)', async () => {
    const { joinCode } = await createQuizWithQuestion();
    const pid1 = await joinParticipant(joinCode, 'P1');
    const pid2 = await joinParticipant(joinCode, 'P2');

    const admin = connectClient();
    const p1 = connectClient();
    const p2 = connectClient();

    admin.emit('admin:join', { joinCode, adminKey: KEY });
    await waitFor(admin, 'session:state');
    p1.emit('participant:join', { joinCode, nickname: 'P1', participantId: pid1 });
    await waitFor(admin, 'session:participant_joined');
    p2.emit('participant:join', { joinCode, nickname: 'P2', participantId: pid2 });
    await waitFor(admin, 'session:participant_joined');

    admin.emit('admin:next_question', { joinCode });
    const { question: q1 } = await waitFor(p1, 'session:question_start');
    await waitFor(p2, 'session:question_start');

    const resultsPromise = waitFor(p1, 'session:results');
    p1.emit('participant:answer', { participantId: pid1, questionId: q1.id, answerText: 'B' });
    p2.emit('participant:answer', { participantId: pid2, questionId: q1.id, answerText: 'A' });

    const results = await resultsPromise;
    expect(results.leaderboard).toHaveLength(2);
    // distribution should be included
    expect(Array.isArray(results.distribution)).toBe(true);
    expect(results.distribution.length).toBeGreaterThan(0);

    admin.disconnect();
    p1.disconnect();
    p2.disconnect();
  });

  it('duplicate answer is ignored', async () => {
    const { joinCode } = await createQuizWithQuestion();
    const participantId = await joinParticipant(joinCode, 'Duplicate');

    const admin = connectClient();
    const participant = connectClient();

    admin.emit('admin:join', { joinCode, adminKey: KEY });
    await waitFor(admin, 'session:state');
    participant.emit('participant:join', { joinCode, nickname: 'Duplicate', participantId });
    await waitFor(admin, 'session:participant_joined');

    admin.emit('admin:next_question', { joinCode });
    const { question } = await waitFor(participant, 'session:question_start');

    participant.emit('participant:answer', { participantId, questionId: question.id, answerText: 'B' });
    // Second emit should be silently ignored — no error
    participant.emit('participant:answer', { participantId, questionId: question.id, answerText: 'A' });

    const results = await waitFor(participant, 'session:results');
    // Score must reflect only the first (correct) answer
    expect(results.leaderboard[0].score).toBeGreaterThanOrEqual(500);

    admin.disconnect();
    participant.disconnect();
  });
});

describe('Admin show results early', () => {
  it('admin:show_results triggers results before time expires', async () => {
    const { joinCode } = await createQuizWithQuestion();
    const participantId = await joinParticipant(joinCode, 'EarlyPlayer');

    const admin = connectClient();
    const participant = connectClient();

    admin.emit('admin:join', { joinCode, adminKey: KEY });
    await waitFor(admin, 'session:state');
    participant.emit('participant:join', { joinCode, nickname: 'EarlyPlayer', participantId });
    await waitFor(admin, 'session:participant_joined');

    admin.emit('admin:next_question', { joinCode });
    await waitFor(participant, 'session:question_start');

    const resultsPromise = waitFor(participant, 'session:results');
    admin.emit('admin:show_results', { joinCode });
    const results = await resultsPromise;

    expect(Array.isArray(results.leaderboard)).toBe(true);
    expect(results.autoAdvanceIn).toBe(5);

    admin.disconnect();
    participant.disconnect();
  });
});

describe('Open-ended question grading', () => {
  it('admin grades answer → leaderboard updates for all', async () => {
    const { joinCode } = await createQuizWithQuestion({ type: 'open_ended' });
    const participantId = await joinParticipant(joinCode, 'Writer');

    const admin = connectClient();
    const participant = connectClient();

    admin.emit('admin:join', { joinCode, adminKey: KEY });
    await waitFor(admin, 'session:state');
    participant.emit('participant:join', { joinCode, nickname: 'Writer', participantId });
    await waitFor(admin, 'session:participant_joined');

    admin.emit('admin:next_question', { joinCode });
    const { question } = await waitFor(participant, 'session:question_start');

    // Register open_answers listener BEFORE answering (auto-trigger fires when 1/1 answered)
    const openAnswersPromise = waitFor(admin, 'session:open_answers');
    participant.emit('participant:answer', { participantId, questionId: question.id, answerText: 'My answer' });

    // Wait for auto-triggered results and open answers simultaneously
    const [openAnswersData] = await Promise.all([
      openAnswersPromise,
      waitFor(participant, 'session:results'),
    ]);

    const answerId = openAnswersData.answers[0]?.id;
    expect(answerId).toBeDefined();

    // Grade immediately before auto-advance fires
    const leaderboardUpdate = waitFor(participant, 'session:leaderboard_update');
    admin.emit('admin:grade_answer', { joinCode, answerId, isCorrect: true });
    const update = await leaderboardUpdate;
    expect(update.leaderboard[0].score).toBeGreaterThan(0);

    admin.disconnect();
    participant.disconnect();
  });
});

describe('Session finish', () => {
  it('admin:finish_session emits finished with final leaderboard', async () => {
    const { joinCode } = await createQuizWithQuestion();
    const participantId = await joinParticipant(joinCode, 'Finisher');

    const admin = connectClient();
    const participant = connectClient();

    admin.emit('admin:join', { joinCode, adminKey: KEY });
    await waitFor(admin, 'session:state');
    participant.emit('participant:join', { joinCode, nickname: 'Finisher', participantId });
    await waitFor(admin, 'session:participant_joined');

    const finished = waitFor(participant, 'session:finished');
    admin.emit('admin:finish_session', { joinCode });

    const data = await finished;
    expect(Array.isArray(data.finalLeaderboard)).toBe(true);

    admin.disconnect();
    participant.disconnect();
  });
});
