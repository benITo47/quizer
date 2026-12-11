// Firestore data layer. Collections mirror the old SQLite tables:
//   quizzes/{id}        title, created_at
//   questions/{id}      quiz_id, position, type, prompt, time_limit_s, image_url, options[]
//   sessions/{joinCode} quiz_id, status, current_question_id, question_started_at, created_at
//   participants/{id}   session_id, nickname, score, joined_at
//   answers/{participantId_questionId}  the document ID enforces one answer per question
// Queries use equality filters only and sort in memory, so Firestore needs no composite indexes.
const { Firestore, FieldValue } = require('@google-cloud/firestore');

// On Cloud Run the client detects the project. Locally, FIRESTORE_EMULATOR_HOST
// points it at the emulator and GOOGLE_CLOUD_PROJECT names any project ID.
const db = new Firestore({ ignoreUndefinedProperties: true });

const col = (name) => db.collection(name);
const now = () => new Date().toISOString();

function toObj(snap) {
  return snap.exists ? { id: snap.id, ...snap.data() } : undefined;
}

async function get(collection, id) {
  if (!id) return undefined;
  return toObj(await col(collection).doc(String(id)).get());
}

async function where(collection, field, value) {
  const snap = await col(collection).where(field, '==', value).get();
  return snap.docs.map(toObj);
}

async function count(collection, filters) {
  let q = col(collection);
  for (const [field, value] of Object.entries(filters)) q = q.where(field, '==', value);
  return (await q.count().get()).data().count;
}

async function deleteWhere(collection, field, value) {
  const snap = await col(collection).where(field, '==', value).get();
  const writer = db.bulkWriter();
  snap.docs.forEach(d => writer.delete(d.ref));
  await writer.close();
}

async function getQuestions(quizId) {
  const qs = await where('questions', 'quiz_id', quizId);
  return qs.sort((a, b) => a.position - b.position);
}

async function getLeaderboard(sessionId) {
  const ps = await where('participants', 'session_id', sessionId);
  return ps
    .sort((a, b) => b.score - a.score || a.joined_at.localeCompare(b.joined_at))
    .map(({ id, nickname, score }) => ({ id, nickname, score }));
}

// Answers joined with the participant nickname, like the old SQL JOIN.
async function getAnswers(sessionId, questionId) {
  const [answers, participants] = await Promise.all([
    where('answers', 'session_id', sessionId),
    where('participants', 'session_id', sessionId),
  ]);
  const nick = Object.fromEntries(participants.map(p => [p.id, p.nickname]));
  return answers
    .filter(a => questionId === undefined || a.question_id === questionId)
    .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))
    .map(a => ({ ...a, nickname: nick[a.participant_id] }));
}

// Full session results: used by the admin results page and the Pub/Sub report.
async function getSessionResults(joinCode) {
  const session = await get('sessions', joinCode);
  if (!session) return undefined;
  const [quiz, participants, questions, answers] = await Promise.all([
    get('quizzes', session.quiz_id),
    where('participants', 'session_id', session.id),
    getQuestions(session.quiz_id),
    getAnswers(session.id),
  ]);
  participants.sort((a, b) => b.score - a.score);
  for (const q of questions) q.answers = answers.filter(a => a.question_id === q.id);
  return { session, quiz, participants, questions };
}

module.exports = {
  db, col, now, FieldValue,
  get, where, count, deleteWhere, getQuestions, getLeaderboard, getAnswers, getSessionResults,
};
