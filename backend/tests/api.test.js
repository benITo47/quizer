const request = require('supertest');
const { createApp } = require('./helpers');

const app = createApp();
const KEY = process.env.ADMIN_KEY;
const auth = { 'x-admin-key': KEY };

// ─── Health ───────────────────────────────────────────────────────────────────
describe('GET /health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});

// ─── Admin verify ─────────────────────────────────────────────────────────────
describe('POST /api/admin/verify', () => {
  it('returns ok with correct key', async () => {
    const res = await request(app).post('/api/admin/verify').set(auth);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('returns 401 with wrong key', async () => {
    const res = await request(app).post('/api/admin/verify').set('x-admin-key', 'wrong');
    expect(res.status).toBe(401);
  });

  it('returns 401 with no key', async () => {
    const res = await request(app).post('/api/admin/verify');
    expect(res.status).toBe(401);
  });
});

// ─── Quizzes ──────────────────────────────────────────────────────────────────
describe('Quizzes CRUD', () => {
  let quizId;

  it('POST /api/admin/quizzes - creates a quiz', async () => {
    const res = await request(app)
      .post('/api/admin/quizzes')
      .set(auth)
      .send({ title: 'Test Quiz' });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Test Quiz');
    expect(res.body.id).toBeDefined();
    quizId = res.body.id;
  });

  it('POST /api/admin/quizzes - rejects missing title', async () => {
    const res = await request(app).post('/api/admin/quizzes').set(auth).send({});
    expect(res.status).toBe(400);
  });

  it('GET /api/admin/quizzes - lists quizzes', async () => {
    const res = await request(app).get('/api/admin/quizzes').set(auth);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.some(q => q.id === quizId)).toBe(true);
  });

  it('GET /api/admin/quizzes/:id - returns quiz with questions', async () => {
    const res = await request(app).get(`/api/admin/quizzes/${quizId}`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Test Quiz');
    expect(Array.isArray(res.body.questions)).toBe(true);
  });

  it('GET /api/admin/quizzes/:id - 404 on unknown id', async () => {
    const res = await request(app).get('/api/admin/quizzes/99999').set(auth);
    expect(res.status).toBe(404);
  });

  it('PUT /api/admin/quizzes/:id - updates title', async () => {
    const res = await request(app)
      .put(`/api/admin/quizzes/${quizId}`)
      .set(auth)
      .send({ title: 'Updated Quiz' });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Updated Quiz');
  });

  it('DELETE /api/admin/quizzes/:id - deletes quiz', async () => {
    const create = await request(app).post('/api/admin/quizzes').set(auth).send({ title: 'Temp' });
    const id = create.body.id;
    const del = await request(app).delete(`/api/admin/quizzes/${id}`).set(auth);
    expect(del.status).toBe(204);
    const get = await request(app).get(`/api/admin/quizzes/${id}`).set(auth);
    expect(get.status).toBe(404);
  });
});

// ─── Questions ────────────────────────────────────────────────────────────────
describe('Questions', () => {
  let quizId, mcQuestionId, openQuestionId;

  beforeAll(async () => {
    const res = await request(app).post('/api/admin/quizzes').set(auth).send({ title: 'Q Test Quiz' });
    quizId = res.body.id;
  });

  it('POST questions - adds multiple choice question', async () => {
    const res = await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set(auth)
      .send({
        type: 'multiple_choice',
        prompt: 'What is 2+2?',
        time_limit_s: 20,
        image_url: 'https://example.com/img.png',
        options: [
          { label: 'A', text: '3', is_correct: false },
          { label: 'B', text: '4', is_correct: true },
          { label: 'C', text: '5', is_correct: false },
          { label: 'D', text: '6', is_correct: false },
        ],
      });
    expect(res.status).toBe(201);
    expect(res.body.type).toBe('multiple_choice');
    expect(res.body.prompt).toBe('What is 2+2?');
    expect(res.body.image_url).toBe('https://example.com/img.png');
    expect(res.body.options).toHaveLength(4);
    mcQuestionId = res.body.id;
  });

  it('POST questions - adds open-ended question', async () => {
    const res = await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set(auth)
      .send({ type: 'open_ended', prompt: 'Describe AI', time_limit_s: 60 });
    expect(res.status).toBe(201);
    expect(res.body.type).toBe('open_ended');
    openQuestionId = res.body.id;
  });

  it('POST questions - rejects missing prompt', async () => {
    const res = await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set(auth)
      .send({ type: 'multiple_choice' });
    expect(res.status).toBe(400);
  });

  it('PUT /api/admin/questions/:id - updates question', async () => {
    const res = await request(app)
      .put(`/api/admin/questions/${mcQuestionId}`)
      .set(auth)
      .send({
        prompt: 'What is 2+2? (updated)',
        time_limit_s: 30,
        options: [
          { label: 'A', text: '3', is_correct: false },
          { label: 'B', text: '4', is_correct: true },
          { label: 'C', text: '5', is_correct: false },
          { label: 'D', text: '6', is_correct: false },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.prompt).toBe('What is 2+2? (updated)');
    expect(res.body.time_limit_s).toBe(30);
  });

  it('GET quiz returns questions with correct positions', async () => {
    const res = await request(app).get(`/api/admin/quizzes/${quizId}`).set(auth);
    expect(res.body.questions).toHaveLength(2);
    expect(res.body.questions[0].position).toBe(1);
    expect(res.body.questions[1].position).toBe(2);
  });

  it('PUT reorder - reorders questions', async () => {
    const res = await request(app)
      .put(`/api/admin/quizzes/${quizId}/questions/reorder`)
      .set(auth)
      .send({ orderedIds: [openQuestionId, mcQuestionId] });
    expect(res.status).toBe(204);

    const quiz = await request(app).get(`/api/admin/quizzes/${quizId}`).set(auth);
    expect(quiz.body.questions[0].id).toBe(openQuestionId);
    expect(quiz.body.questions[1].id).toBe(mcQuestionId);
  });

  it('DELETE /api/admin/questions/:id - removes question', async () => {
    const add = await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set(auth)
      .send({ type: 'open_ended', prompt: 'Temp question', time_limit_s: 10 });
    const qid = add.body.id;

    const del = await request(app).delete(`/api/admin/questions/${qid}`).set(auth);
    expect(del.status).toBe(204);

    const quiz = await request(app).get(`/api/admin/quizzes/${quizId}`).set(auth);
    expect(quiz.body.questions.find(q => q.id === qid)).toBeUndefined();
  });
});

// ─── Sessions ─────────────────────────────────────────────────────────────────
describe('Sessions', () => {
  let quizId, joinCode;

  beforeAll(async () => {
    const quiz = await request(app).post('/api/admin/quizzes').set(auth).send({ title: 'Session Quiz' });
    quizId = quiz.body.id;
    await request(app)
      .post(`/api/admin/quizzes/${quizId}/questions`)
      .set(auth)
      .send({
        type: 'multiple_choice',
        prompt: 'Pick one',
        time_limit_s: 30,
        options: [
          { label: 'A', text: 'Alpha', is_correct: true },
          { label: 'B', text: 'Beta', is_correct: false },
          { label: 'C', text: 'Gamma', is_correct: false },
          { label: 'D', text: 'Delta', is_correct: false },
        ],
      });
  });

  it('POST /api/admin/quizzes/:id/sessions - creates session', async () => {
    const res = await request(app)
      .post(`/api/admin/quizzes/${quizId}/sessions`)
      .set(auth);
    expect(res.status).toBe(201);
    expect(res.body.joinCode).toMatch(/^[A-Z0-9]{6}$/);
    joinCode = res.body.joinCode;
  });

  it('GET /api/admin/sessions/:joinCode - returns session state', async () => {
    const res = await request(app).get(`/api/admin/sessions/${joinCode}`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.join_code).toBe(joinCode);
    expect(res.body.status).toBe('lobby');
  });

  it('GET /api/sessions/:joinCode/state - public state endpoint', async () => {
    const res = await request(app).get(`/api/sessions/${joinCode}/state`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('lobby');
    expect(res.body.joinCode).toBe(joinCode);
  });

  it('GET /api/admin/sessions - lists all sessions', async () => {
    const res = await request(app).get('/api/admin/sessions').set(auth);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.some(s => s.join_code === joinCode)).toBe(true);
  });
});

// ─── Participant join ─────────────────────────────────────────────────────────
describe('Participant join', () => {
  let joinCode;

  beforeAll(async () => {
    const quiz = await request(app).post('/api/admin/quizzes').set(auth).send({ title: 'Join Test' });
    const session = await request(app).post(`/api/admin/quizzes/${quiz.body.id}/sessions`).set(auth);
    joinCode = session.body.joinCode;
  });

  it('POST /api/sessions/:joinCode/join - joins with valid nickname', async () => {
    const res = await request(app)
      .post(`/api/sessions/${joinCode}/join`)
      .send({ nickname: 'Alice' });
    expect(res.status).toBe(201);
    expect(res.body.nickname).toBe('Alice');
    expect(res.body.participantId).toBeDefined();
  });

  it('POST join - rejects empty nickname', async () => {
    const res = await request(app)
      .post(`/api/sessions/${joinCode}/join`)
      .send({ nickname: '  ' });
    expect(res.status).toBe(400);
  });

  it('POST join - rejects duplicate nickname', async () => {
    const res = await request(app)
      .post(`/api/sessions/${joinCode}/join`)
      .send({ nickname: 'Alice' });
    expect(res.status).toBe(409);
  });

  it('POST join - 404 for unknown join code', async () => {
    const res = await request(app)
      .post('/api/sessions/XXXXXX/join')
      .send({ nickname: 'Bob' });
    expect(res.status).toBe(404);
  });
});

// ─── Auth guard on all admin routes ──────────────────────────────────────────
describe('Admin auth guard', () => {
  it('rejects quiz list without key', async () => {
    const res = await request(app).get('/api/admin/quizzes');
    expect(res.status).toBe(401);
  });

  it('rejects session creation without key', async () => {
    const res = await request(app).post('/api/admin/quizzes/1/sessions');
    expect(res.status).toBe(401);
  });
});
