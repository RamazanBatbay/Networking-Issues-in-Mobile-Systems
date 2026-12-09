/**
 * Database Module
 * Uses Node.js 24 native SQLite engine (node:sqlite)
 * Enforces PRAGMA foreign_keys = ON and WAL mode for concurrent reads/writes.
 */
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');

let dbInstance = null;

function getDatabase(dbFilePath = config.dbPath) {
  if (dbInstance) {
    return dbInstance;
  }

  // Ensure target directory exists
  const dir = path.dirname(dbFilePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  dbInstance = new DatabaseSync(dbFilePath);

  // Configure SQLite pragmas for resilience and performance
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  dbInstance.exec('PRAGMA journal_mode = WAL;');
  dbInstance.exec('PRAGMA synchronous = NORMAL;');

  // Run initial schema migration
  initSchema(dbInstance);

  return dbInstance;
}

function initSchema(db) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');
  db.exec(sql);

  // Safe migration for pre-existing databases lacking effective_date column
  try {
    db.exec('ALTER TABLE rates_cache ADD COLUMN effective_date TEXT;');
  } catch {
    // Column already exists
  }
}

/**
 * Execute a callback within an ACID transaction (BEGIN IMMEDIATE ... COMMIT / ROLLBACK)
 * Ensures serializable consistency for multi-wallet operations.
 */
function runInTransaction(db, callback) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = callback(db);
    db.exec('COMMIT;');
    return result;
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

module.exports = {
  getDatabase,
  runInTransaction
};

