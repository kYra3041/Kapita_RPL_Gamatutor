import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './http.js';
import { toIso } from './db.js';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 32;
const SESSION_DAYS = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Compared against when the email is unknown, so a login takes as long either way.
const DUMMY_HASH = `scrypt$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(KEY_LENGTH).toString('base64')}`;

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export const userOut = (u) => ({ id: u.id, email: u.email, name: u.name, createdAt: u.created_at });

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, salt, hash] = String(stored).split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

function checkCredentials(body, { register }) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!EMAIL_RE.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email address');
  if (!register) return { email, password };
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 100) throw new HttpError(400, 'Enter a name (up to 100 characters)');
  if (password.length < 8 || password.length > 200) throw new HttpError(400, 'Password must be 8 to 200 characters');
  return { email, password, name };
}

export async function register(db, body, now = new Date()) {
  const { email, password, name } = checkCredentials(body, { register: true });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
    throw new HttpError(409, 'An account with this email already exists');
  }
  const hash = await hashPassword(password);
  let lastInsertRowid;
  try {
    ({ lastInsertRowid } = db
      .prepare('INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)')
      .run(email, name, hash, toIso(now)));
  } catch (err) {
    // Two sign-ups with the same email at the same moment: the check above passed for both.
    if (/UNIQUE constraint failed: users\.email/.test(err.message)) {
      throw new HttpError(409, 'An account with this email already exists');
    }
    throw err;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid);
  return { user: userOut(user), token: createSession(db, user.id, now) };
}

export async function login(db, body) {
  const { email, password } = checkCredentials(body, { register: false });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const ok = await verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Wrong email or password');
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').run(user.id, toIso());
  return { user: userOut(user), token: createSession(db, user.id) };
}

export function createSession(db, userId, now = new Date()) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(new Date(now).getTime() + SESSION_DAYS * 86_400_000);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), userId, toIso(now), toIso(expires));
  return token;
}

export function logout(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

/** The user a token belongs to, or null if it is unknown or expired. */
export function userForToken(db, token) {
  if (!token) return null;
  return db.prepare(`
    SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha256(token), toIso()) ?? null;
}

/** "Authorization: Bearer <token>" -> token */
export function bearerToken(req) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
  return m ? m[1] : null;
}
