// Plays one full quiz game against a running app: creates a quiz, starts a session,
// joins bots over socket.io, answers every question, and finishes the session.
// Use it to check a deployment end to end and to fill the dashboard with data.
// Usage: node scripts/demo-game.js <app_url> <admin_key> [bots=5]
const { io } = require('socket.io-client');

const [url, adminKey, botCount = '5'] = process.argv.slice(2);
if (!url || !adminKey) {
  console.error('Usage: node scripts/demo-game.js <app_url> <admin_key> [bots=5]');
  process.exit(1);
}

async function api(method, path, body) {
  const res = await fetch(url + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-admin-key': adminKey },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

const QUESTIONS = [
  ['Which GCP service runs this app?', ['Cloud Run', 'App Engine', 'GKE', 'Compute Engine']],
  ['Where are the answers stored?', ['Firestore', 'Cloud SQL', 'Bigtable', 'Spanner']],
  ['What triggers the report function?', ['Pub/Sub', 'Cloud Scheduler', 'HTTP', 'Cloud Tasks']],
];

const connect = () => io(url, { transports: ['websocket'] });
const once = (socket, event) => new Promise(resolve => socket.once(event, resolve));
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const quiz = await api('POST', '/api/admin/quizzes', { title: `Demo ${new Date().toISOString().slice(0, 16)}` });
  for (const [prompt, texts] of QUESTIONS) {
    await api('POST', `/api/admin/quizzes/${quiz.id}/questions`, {
      type: 'multiple_choice', prompt, time_limit_s: 15,
      options: texts.map((text, i) => ({ label: 'ABCD'[i], text, is_correct: i === 0 })),
    });
  }
  const { joinCode } = await api('POST', `/api/admin/quizzes/${quiz.id}/sessions`);
  console.log(`Quiz ${quiz.id}, session ${joinCode}`);

  const admin = connect();
  admin.emit('admin:join', { joinCode, adminKey });
  await once(admin, 'session:state');

  const bots = [];
  for (let i = 1; i <= Number(botCount); i++) {
    const nickname = `bot${i}`;
    const { participantId } = await api('POST', `/api/sessions/${joinCode}/join`, { nickname });
    const socket = connect();
    socket.emit('participant:join', { joinCode, nickname, participantId });
    // Each bot answers after a random delay; about 70% of answers are correct.
    socket.on('session:question_start', async ({ question }) => {
      await sleep(500 + Math.random() * 5000);
      const answerText = Math.random() < 0.7 ? 'A' : 'BCD'[Math.floor(Math.random() * 3)];
      socket.emit('participant:answer', { participantId, questionId: question.id, answerText });
    });
    bots.push(socket);
  }
  await sleep(1000);

  const finished = once(bots[0], 'session:finished');
  admin.on('session:results', ({ leaderboard }) => console.log('  results:', leaderboard.map(e => `${e.nickname}=${e.score}`).join(' ')));
  admin.emit('admin:next_question', { joinCode });
  const { finalLeaderboard } = await finished;
  console.log('Finished. Winner:', finalLeaderboard[0]);

  [admin, ...bots].forEach(s => s.disconnect());
}

main().catch(err => { console.error(err); process.exit(1); });
