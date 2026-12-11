const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

// Uniqueness comes from the sessions/{joinCode} document: creating a session
// with a taken code fails, and the caller retries with a new code.
function generateJoinCode() {
  return Array.from({ length: 6 }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join('');
}

module.exports = { generateJoinCode };
