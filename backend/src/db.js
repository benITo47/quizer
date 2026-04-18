const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const dbPath = process.env.DB_PATH || path.join(__dirname, '../../data/quizer.db');

const dir = path.dirname(dbPath);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS quizzes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('multiple_choice','open_ended')),
    prompt TEXT NOT NULL,
    time_limit_s INTEGER NOT NULL DEFAULT 30
  );

  CREATE TABLE IF NOT EXISTS options (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    text TEXT NOT NULL,
    is_correct INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    join_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'lobby' CHECK(status IN ('lobby','active','finished')),
    current_question_id INTEGER REFERENCES questions(id),
    question_started_at INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    nickname TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(session_id, nickname)
  );

  CREATE TABLE IF NOT EXISTS answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    answer_text TEXT NOT NULL,
    is_correct INTEGER,
    points_awarded INTEGER NOT NULL DEFAULT 0,
    submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(participant_id, question_id)
  );
`);

// Migration: add question_started_at to sessions if missing
try {
  db.exec('ALTER TABLE sessions ADD COLUMN question_started_at INTEGER');
} catch (_) {}

// Migration: add image_url to questions if missing
try {
  db.exec('ALTER TABLE questions ADD COLUMN image_url TEXT');
} catch (_) {}

// Migrate existing DB: recreate answers table with full CASCADE if missing
try {
  const info = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='answers'").get();
  if (info && !info.sql.includes('ON DELETE CASCADE')) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN;
      CREATE TABLE answers_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
        question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
        session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        answer_text TEXT NOT NULL,
        is_correct INTEGER,
        points_awarded INTEGER NOT NULL DEFAULT 0,
        submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(participant_id, question_id)
      );
      INSERT INTO answers_new SELECT * FROM answers;
      DROP TABLE answers;
      ALTER TABLE answers_new RENAME TO answers;
      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }
} catch (_) {}

// Wrap node:sqlite to match better-sqlite3 API shape
const _prepare = db.prepare.bind(db);
db.prepare = function(sql) {
  const stmt = _prepare(sql);
  return {
    run: (...args) => stmt.run(...args),
    get: (...args) => {
      const row = stmt.get(...args);
      return row ? Object.assign({}, row) : undefined;
    },
    all: (...args) => stmt.all(...args).map(r => Object.assign({}, r)),
  };
};

db.transaction = function(fn) {
  return (...args) => {
    db.exec('BEGIN');
    try {
      const result = fn(...args);
      db.exec('COMMIT');
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };
};

module.exports = db;
