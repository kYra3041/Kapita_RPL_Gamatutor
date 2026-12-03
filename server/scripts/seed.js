/*
 * npm run seed   fills an empty database with sample data
 * npm run reset  deletes everything in the database first, then seeds
 */
import { DEFAULT_DB_PATH, openDb } from '../src/db.js';
import { SEED_PASSWORD, seedDatabase } from './seed-data.js';

const reset = process.argv.includes('--reset');
const path = process.env.DB_PATH || DEFAULT_DB_PATH;
const db = openDb(path);

const existing = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
if (existing && !reset) {
  console.error(`The database already has ${existing} users: ${path}`);
  console.error('Run "npm run reset" to delete everything in it and seed again.');
  process.exit(1);
}

// One transaction for the whole seed (the savepoints inside createProject etc. nest in it).
db.exec('BEGIN');
try {
  // Every table hangs off users with ON DELETE CASCADE, so this empties the database.
  if (reset) db.exec('DELETE FROM users');
  const users = await seedDatabase(db);
  db.exec('COMMIT');

  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  console.log(`Seeded ${path}`);
  console.log(`  ${count('users')} users, ${count('projects')} projects, ${count('project_versions')} versions, `
    + `${count('assets')} assets, ${count('events')} events`);
  console.log(`  Log in as any of: ${Object.values(users).map((u) => u.email).join(', ')}`);
  console.log(`  Password for all of them: ${SEED_PASSWORD}`);
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
} finally {
  db.close();
}
