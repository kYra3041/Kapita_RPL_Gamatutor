import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SERVER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_DB_PATH = resolve(SERVER_ROOT, 'data', 'gamatutor.db');
const SCHEMA = readFileSync(resolve(SERVER_ROOT, 'schema.sql'), 'utf8');

/** Opens (or creates) the database and applies schema.sql. Pass ':memory:' for a throwaway database. */
export function openDb(path = process.env.DB_PATH || DEFAULT_DB_PATH) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return db;
}

/**
 * Runs fn() atomically: everything it writes is kept, or nothing is.
 * Uses a savepoint, so calls can be nested (for example the seed script
 * calling createProject, which has its own transaction).
 */
export function transaction(db, fn) {
  db.exec('SAVEPOINT tx');
  try {
    const result = fn();
    db.exec('RELEASE tx');
    return result;
  } catch (err) {
    db.exec('ROLLBACK TO tx; RELEASE tx');
    throw err;
  }
}

/** Date | string | number -> ISO 8601 UTC string. */
export const toIso = (t = new Date()) => new Date(t).toISOString();
