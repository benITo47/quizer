// Cloud Function (2nd gen) triggered by the `session-finished` Pub/Sub topic.
// Each message holds the full results of one quiz session (see app/backend/src/events.js).
// The function writes a CSV leaderboard to the reports bucket.
const functions = require('@google-cloud/functions-framework');
const { Storage } = require('@google-cloud/storage');

const bucketName = process.env.REPORTS_BUCKET;

function log(severity, event, fields = {}) {
  console.log(JSON.stringify({ severity, message: event, event, ...fields }));
}

function csvCell(value) {
  const s = String(value ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// One row per participant, best score first.
function toCsv({ participants, questions }) {
  const answers = questions.flatMap(q => q.answers || []);
  const rows = participants.map((p, i) => {
    const own = answers.filter(a => a.participant_id === p.id);
    return [i + 1, p.nickname, p.score, own.filter(a => a.is_correct === 1).length, own.length];
  });
  return [['rank', 'nickname', 'score', 'correct_answers', 'answered'], ...rows]
    .map(row => row.map(csvCell).join(','))
    .join('\n') + '\n';
}

functions.cloudEvent('sessionReport', async (event) => {
  const results = JSON.parse(Buffer.from(event.data.message.data, 'base64').toString());
  const joinCode = results.session.join_code;
  const title = (results.quiz?.title || 'quiz').replace(/[^\w-]+/g, '-');
  const fileName = `reports/${new Date().toISOString().slice(0, 10)}/${title}-${joinCode}.csv`;

  await new Storage().bucket(bucketName).file(fileName).save(toCsv(results), { contentType: 'text/csv' });
  log('INFO', 'report_written', { joinCode, file: `gs://${bucketName}/${fileName}`, participants: results.participants.length });
});

module.exports = { toCsv };
