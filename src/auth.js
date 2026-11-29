import crypto from 'node:crypto';
import { q, now } from './db.js';
import { config } from './config.js';

const SESSION_HOURS = 12;
export const SESSION_COOKIE = 'lg_admin';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  const [scheme, saltB64, hashB64] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

const sha = (v) => crypto.createHmac('sha256', config.sessionSecret).update(v).digest('hex');

/** Create or update the first editor account from environment variables. */
export function bootstrapAdmin() {
  const { email, password, name } = config.admin;
  if (!email || !password) return false;
  const existing = q.get('SELECT * FROM users WHERE email = ?', email);
  if (!existing) {
    q.run('INSERT INTO users(email, name, password_hash, created_at) VALUES(?,?,?,?)', email, name, hashPassword(password), now());
  } else if (!verifyPassword(password, existing.password_hash) || existing.name !== name) {
    q.run('UPDATE users SET password_hash = ?, name = ? WHERE id = ?', hashPassword(password), name, existing.id);
    q.run('DELETE FROM sessions WHERE user_id = ?', existing.id);
  }
  return true;
}

export const userCount = () => q.get('SELECT COUNT(*) AS n FROM users').n;

export function login(email, password) {
  const user = q.get('SELECT * FROM users WHERE email = ?', String(email || '').trim().toLowerCase());
  // Always run a hash comparison so response time does not reveal whether the account exists.
  const ok = verifyPassword(String(password || ''), user?.password_hash || hashPassword('placeholder-not-a-real-password'));
  if (!user || !ok) return null;
  const tokenValue = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_HOURS * 3600 * 1000).toISOString();
  q.run('DELETE FROM sessions WHERE expires_at < ?', now());
  q.run('INSERT INTO sessions(token_hash, user_id, csrf, expires_at) VALUES(?,?,?,?)', sha(tokenValue), user.id, crypto.randomBytes(24).toString('base64url'), expires);
  return { token: tokenValue, maxAge: SESSION_HOURS * 3600 };
}

export function sessionFromToken(tokenValue) {
  if (!tokenValue) return null;
  const row = q.get(
    `SELECT s.csrf, s.expires_at, u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    sha(tokenValue),
  );
  if (!row || row.expires_at < now()) return null;
  return { user: { id: row.id, email: row.email, name: row.name }, csrf: row.csrf };
}

export function logout(tokenValue) {
  if (tokenValue) q.run('DELETE FROM sessions WHERE token_hash = ?', sha(tokenValue));
}

export function csrfOk(session, supplied) {
  if (!session || !supplied) return false;
  const a = Buffer.from(session.csrf);
  const b = Buffer.from(String(supplied));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
