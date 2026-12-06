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

/** A name as people read it: case, spacing and width ignored, so "Aisyah" and "AISYAH " are the same name. */
export const nameKey = (name) => String(name || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

/** True when another account already uses this name, ignoring case. Sign-offs are stored as names, so names must be unique. */
export function nameInUse(name, exceptId = 0) {
  const key = nameKey(name);
  if (!key) return false;
  return q.all('SELECT id, name FROM users').some((u) => u.id !== exceptId && nameKey(u.name) === key);
}

/**
 * Create or update the account named by ADMIN_EMAIL. On every start it makes that account an active owner,
 * whether or not the password changed. It never changes whether the account is a lawyer.
 */
export function bootstrapAdmin() {
  const { email, password, name } = config.admin;
  if (!email) return false;
  let account = q.get('SELECT * FROM users WHERE email = ?', email);
  if (password) {
    if (!account) {
      // A name already used by another account would make sign-offs ambiguous, so use the address instead.
      const useName = nameInUse(name) ? email : name;
      q.run(
        `INSERT INTO users(email, name, password_hash, created_at, role, active) VALUES(?,?,?,?, 'owner', 1)`,
        email, useName, hashPassword(password), now(),
      );
    } else {
      const useName = nameInUse(name, account.id) ? account.name : name;
      if (!verifyPassword(password, account.password_hash) || account.name !== useName) {
        q.run('UPDATE users SET password_hash = ?, name = ? WHERE id = ?', hashPassword(password), useName, account.id);
        q.run('DELETE FROM sessions WHERE user_id = ?', account.id);
      }
    }
    account = q.get('SELECT * FROM users WHERE email = ?', email);
  }
  if (!account) return false;
  if (account.role !== 'owner' || Number(account.active) !== 1) {
    q.run(`UPDATE users SET role = 'owner', active = 1 WHERE id = ?`, account.id);
  }
  return true;
}

export const userCount = () => q.get('SELECT COUNT(*) AS n FROM users').n;

export function login(email, password) {
  const user = q.get('SELECT * FROM users WHERE email = ?', String(email || '').trim().toLowerCase());
  // Always run a hash comparison so response time does not reveal whether the account exists.
  const ok = verifyPassword(String(password || ''), user?.password_hash || hashPassword('placeholder-not-a-real-password'));
  if (!user || !ok) return null;
  // Checked after the comparison, so a deactivated account takes as long to refuse as a wrong password.
  if (Number(user.active) !== 1) return null;
  const tokenValue = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_HOURS * 3600 * 1000).toISOString();
  q.run('DELETE FROM sessions WHERE expires_at < ?', now());
  q.run('INSERT INTO sessions(token_hash, user_id, csrf, expires_at) VALUES(?,?,?,?)', sha(tokenValue), user.id, crypto.randomBytes(24).toString('base64url'), expires);
  return { token: tokenValue, maxAge: SESSION_HOURS * 3600 };
}

/** The signed-in user, read afresh on every request, so a change of role, lawyer status or deactivation applies at once. */
export function sessionFromToken(tokenValue) {
  if (!tokenValue) return null;
  const row = q.get(
    `SELECT s.csrf, s.expires_at, u.id, u.email, u.name, u.role, u.is_lawyer, u.active
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    sha(tokenValue),
  );
  if (!row || row.expires_at < now()) return null;
  if (Number(row.active) !== 1) return null;
  return {
    user: { id: row.id, email: row.email, name: row.name, role: row.role, is_lawyer: Number(row.is_lawyer) === 1 ? 1 : 0, active: 1 },
    csrf: row.csrf,
  };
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
