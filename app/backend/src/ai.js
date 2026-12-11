// Quiz generator on Vertex AI (Gemini). Cloud Run calls it as the app service
// account, so it needs no API key. Locally it uses your gcloud credentials.
const { GoogleGenAI } = require('@google/genai');
const log = require('./log');

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
// The newest Gemini models are served from the global endpoint, not from europe-central2.
const LOCATION = process.env.GEMINI_LOCATION || 'global';
const LABELS = ['A', 'B', 'C', 'D'];

let client;
function getClient() {
  client ??= new GoogleGenAI({ vertexai: true, project: process.env.GOOGLE_CLOUD_PROJECT, location: LOCATION });
  return client;
}

// JSON Schema for the model's answer (structured output).
const QUIZ_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          options: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 },
          correct_index: { type: 'integer', minimum: 0, maximum: 3 },
        },
        required: ['prompt', 'options', 'correct_index'],
      },
    },
  },
  required: ['title', 'questions'],
};

// Turns the model's JSON into the question shape the editor and API use.
// Drops malformed questions instead of trusting the model blindly.
function normalizeQuiz(raw, timeLimitS = 20) {
  const questions = (Array.isArray(raw?.questions) ? raw.questions : [])
    .filter(q =>
      typeof q?.prompt === 'string' && q.prompt.trim() &&
      Array.isArray(q.options) && q.options.length === 4 &&
      q.options.every(o => typeof o === 'string' && o.trim()) &&
      Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index <= 3)
    .map(q => ({
      type: 'multiple_choice',
      prompt: q.prompt.trim(),
      time_limit_s: timeLimitS,
      options: q.options.map((text, i) => ({ label: LABELS[i], text: text.trim(), is_correct: i === q.correct_index })),
    }));
  return { title: String(raw?.title || '').trim(), questions };
}

async function generateQuiz({ topic, count, difficulty }) {
  const started = Date.now();
  const response = await getClient().models.generateContent({
    model: MODEL,
    contents:
      `Create a multiple-choice quiz with exactly ${count} questions about: ${topic}\n` +
      `Difficulty: ${difficulty}. Write the title, questions, and options in the language of the topic. ` +
      'Each question has 4 short options and exactly one correct answer. Vary the position of the correct answer.',
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: QUIZ_SCHEMA,
      thinkingConfig: { thinkingLevel: 'LOW' },
    },
  });
  const quiz = normalizeQuiz(JSON.parse(response.text));

  // Feeds the quizer/ai_tokens metric in infra/monitoring.tf.
  log.info('ai_quiz_generated', {
    model: MODEL,
    latency_ms: Date.now() - started,
    tokens: response.usageMetadata?.totalTokenCount ?? 0,
    questions: quiz.questions.length,
  });
  return quiz;
}

module.exports = { generateQuiz, normalizeQuiz };
