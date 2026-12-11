const request = require('supertest');
const { normalizeQuiz } = require('../src/ai');
const { createApp } = require('./helpers');

describe('normalizeQuiz', () => {
  it('maps the model answer to editor questions with one correct option', () => {
    const quiz = normalizeQuiz({
      title: ' GCP ',
      questions: [{ prompt: 'Which runs containers?', options: ['GKE', 'Cloud Run', 'BigQuery', 'Pub/Sub'], correct_index: 1 }],
    });
    expect(quiz.title).toBe('GCP');
    expect(quiz.questions).toEqual([{
      type: 'multiple_choice',
      prompt: 'Which runs containers?',
      time_limit_s: 20,
      options: [
        { label: 'A', text: 'GKE', is_correct: false },
        { label: 'B', text: 'Cloud Run', is_correct: true },
        { label: 'C', text: 'BigQuery', is_correct: false },
        { label: 'D', text: 'Pub/Sub', is_correct: false },
      ],
    }]);
  });

  it('drops malformed questions', () => {
    const quiz = normalizeQuiz({
      title: 'x',
      questions: [
        { prompt: 'three options', options: ['a', 'b', 'c'], correct_index: 0 },
        { prompt: 'bad index', options: ['a', 'b', 'c', 'd'], correct_index: 4 },
        { prompt: ' ', options: ['a', 'b', 'c', 'd'], correct_index: 0 },
        { prompt: 'empty option', options: ['a', '', 'c', 'd'], correct_index: 0 },
        { prompt: 'ok', options: ['a', 'b', 'c', 'd'], correct_index: 3 },
      ],
    });
    expect(quiz.questions.map(q => q.prompt)).toEqual(['ok']);
  });

  it('handles a missing questions array', () => {
    expect(normalizeQuiz({}).questions).toEqual([]);
    expect(normalizeQuiz(null).questions).toEqual([]);
  });
});

describe('POST /api/admin/ai/generate-quiz validation', () => {
  const app = createApp();
  const auth = { 'x-admin-key': process.env.ADMIN_KEY };

  it('requires the admin key', async () => {
    const res = await request(app).post('/api/admin/ai/generate-quiz').send({ topic: 'GCP' });
    expect(res.status).toBe(401);
  });

  it.each([
    [{ topic: 'ab' }],
    [{ topic: 'GCP', count: 11 }],
    [{ topic: 'GCP', count: '5' }],
    [{ topic: 'GCP', difficulty: 'insane' }],
  ])('rejects %j', async (body) => {
    const res = await request(app).post('/api/admin/ai/generate-quiz').set(auth).send(body);
    expect(res.status).toBe(400);
  });
});
