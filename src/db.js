const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { config } = require('./config');
const logger = require('./logger');

const dbDir = path.dirname(config.db.path);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new DatabaseSync(config.db.path);

db.exec(`
  CREATE TABLE IF NOT EXISTS seen_ads (
    token TEXT PRIMARY KEY,
    title TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

const insertStmt = db.prepare(
  'INSERT OR IGNORE INTO seen_ads (token, title) VALUES (?, ?)'
);
const existsStmt = db.prepare('SELECT 1 FROM seen_ads WHERE token = ?');

function hasBeenSent(token) {
  return !!existsStmt.get(token);
}

function markAsSent(token, title) {
  try {
    insertStmt.run(token, title || null);
  } catch (err) {
    logger.error(`Error registering post in database (token=${token}): ${err.message}`);
  }
}

module.exports = { hasBeenSent, markAsSent, db };