// Run with `npm test` (node:test, no extra dependencies).
const test = require('node:test');
const assert = require('node:assert');
const { toCsv } = require('./index');

test('toCsv ranks participants and counts correct answers', () => {
  const csv = toCsv({
    participants: [{ id: 'p1', nickname: 'Ala, "the best"', score: 1500 }, { id: 'p2', nickname: 'Ola', score: 0 }],
    questions: [
      { answers: [{ participant_id: 'p1', is_correct: 1 }, { participant_id: 'p2', is_correct: 0 }] },
      { answers: [{ participant_id: 'p1', is_correct: 1 }] },
    ],
  });
  assert.strictEqual(csv,
    'rank,nickname,score,correct_answers,answered\n' +
    '1,"Ala, ""the best""",1500,2,2\n' +
    '2,Ola,0,0,1\n');
});
