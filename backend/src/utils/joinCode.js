const db = require('../db');

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function generateJoinCode() {
  let code;
  do {
    code = Array.from({ length: 6 }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join('');
  } while (db.prepare('SELECT 1 FROM sessions WHERE join_code = ?').get(code));
  return code;
}

module.exports = { generateJoinCode };
