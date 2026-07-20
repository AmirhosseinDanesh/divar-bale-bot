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
    chat_id TEXT,
    message_id TEXT,
    message_type TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS ad_details (
    token TEXT PRIMARY KEY,
    specs_json TEXT,
    attributes_json TEXT,
    description TEXT,
    fetched_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS kv_store (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

{
  const existingColumns = db
    .prepare("PRAGMA table_info(seen_ads)")
    .all()
    .map((col) => col.name);

  const requiredColumns = {
    chat_id: 'TEXT',
    message_id: 'TEXT',
    message_type: 'TEXT',
  };

  for (const [columnName, columnType] of Object.entries(requiredColumns)) {
    if (!existingColumns.includes(columnName)) {
      logger.warn(`Column "${columnName}" not found in table seen_ads; adding (auto-migration)...`);
      db.exec(`ALTER TABLE seen_ads ADD COLUMN ${columnName} ${columnType}`);
    }
  }
}


const insertSeenStmt = db.prepare(
  'INSERT OR IGNORE INTO seen_ads (token, title, chat_id, message_id, message_type) VALUES (?, ?, ?, ?, ?)'
);
const existsStmt = db.prepare('SELECT 1 FROM seen_ads WHERE token = ?');
const getSeenAdStmt = db.prepare('SELECT * FROM seen_ads WHERE token = ?');

function hasBeenSent(token) {
  return !!existsStmt.get(token);
}

function markAsSent(token, title, chatId, messageId, messageType) {
  try {
    insertSeenStmt.run(
      token,
      title || null,
      chatId != null ? String(chatId) : null,
      messageId != null ? String(messageId) : null,
      messageType || null
    );
  } catch (err) {
    logger.error(`Error registering post in database (token=${token}): ${err.message}`);
  }
}

function getSeenAd(token) {
  return getSeenAdStmt.get(token) || null;
}


const upsertDetailsStmt = db.prepare(`
  INSERT INTO ad_details (token, specs_json, attributes_json, description, fetched_at)
  VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  ON CONFLICT(token) DO UPDATE SET
    specs_json = excluded.specs_json,
    attributes_json = excluded.attributes_json,
    description = excluded.description,
    fetched_at = CURRENT_TIMESTAMP
`);
const getDetailsStmt = db.prepare('SELECT * FROM ad_details WHERE token = ?');

function saveAdDetails(token, details) {
  try {
    upsertDetailsStmt.run(
      token,
      JSON.stringify(details.specs || []),
      JSON.stringify(details.attributes || []),
      details.description || null
    );
  } catch (err) {
    logger.error(`Error saving post details (token=${token}): ${err.message}`);
  }
}

function getAdDetails(token) {
  const row = getDetailsStmt.get(token);
  if (!row) return null;
  return {
    specs: JSON.parse(row.specs_json || '[]'),
    attributes: JSON.parse(row.attributes_json || '[]'),
    description: row.description,
    fetchedAt: row.fetched_at,
  };
}


const kvGetStmt = db.prepare('SELECT value FROM kv_store WHERE key = ?');
const kvSetStmt = db.prepare(`
  INSERT INTO kv_store (key, value) VALUES (?, ?)
  ON CONFLICT(key) DO UPDATE SET value = excluded.value
`);

function getOffset() {
  const row = kvGetStmt.get('updates_offset');
  return row ? Number(row.value) : 0;
}

function setOffset(value) {
  kvSetStmt.run('updates_offset', String(value));
}

module.exports = {
  hasBeenSent,
  markAsSent,
  getSeenAd,
  saveAdDetails,
  getAdDetails,
  getOffset,
  setOffset,
  db,
};