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

/*
 * Names (review F23). Sign-offs are stored and shown as names, so every name must be one a reader can tell apart
 * from every other, and from the names the software signs with.
 */

/**
 * Names the software itself records as the actor in history: the engine (ENGINE_ACTOR in engine/store.js), the
 * legal gate (GATE_ACTOR in repo.js), the scheduled publisher (publishDue in repo.js), and the word the pages show
 * when no one is recorded. A person may not take them, in any case or in any spelling that looks the same.
 */
export const RESERVED_NAMES = ['engine', 'the legal gate', 'scheduler', 'unknown'];

/**
 * Characters a reader cannot see, or that change how the text around them is shown: controls, format characters
 * (zero-width spaces and joiners, the soft hyphen, word joiners, direction marks, embeddings, overrides and
 * isolates, tag characters), private use, unassigned and surrogate code points, line and paragraph separators,
 * and the fillers and selectors that draw nothing.
 */
const HIDDEN_RE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}͏ᅟᅠ឴឵᠋-᠏⠀ㅤ︀-️ﾠ\u{E0100}-\u{E01EF}]/u;

/** Scripts told apart when a name mixes them. Anything else counts as one script, "Other". */
const SCRIPTS = [
  'Latin', 'Greek', 'Cyrillic', 'Armenian', 'Hebrew', 'Arabic', 'Syriac', 'Thaana', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati',
  'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Thai', 'Lao', 'Tibetan', 'Myanmar', 'Georgian', 'Hangul', 'Ethiopic',
  'Cherokee', 'Khmer', 'Mongolian', 'Hiragana', 'Katakana', 'Bopomofo', 'Han', 'Javanese', 'Balinese', 'Sundanese', 'Buginese', 'Tagalog',
].map((s) => [s, new RegExp(`\\p{Script=${s}}`, 'u')]);
/** Written together in one name: Chinese, Japanese and Korean. */
const EAST_ASIAN = new Set(['Han', 'Hiragana', 'Katakana', 'Bopomofo', 'Hangul']);
/** Scripts with letters that look like Latin letters. A name never mixes one of them with any other script. */
const LOOKALIKE_SCRIPTS = new Set(['Greek', 'Cyrillic', 'Armenian', 'Cherokee']);

function scriptsOf(name) {
  const found = new Set();
  for (const ch of name) {
    if (!/[\p{L}\p{M}]/u.test(ch) || /[\p{Script=Common}\p{Script=Inherited}]/u.test(ch)) continue;
    const hit = SCRIPTS.find(([, re]) => re.test(ch));
    const s = hit ? hit[0] : 'Other';
    found.add(EAST_ASIAN.has(s) ? 'East Asian' : s);
  }
  return found;
}

/**
 * True when a name mixes scripts in a way used to fake another name: a lookalike script (Cyrillic, Greek, Armenian,
 * Cherokee) with any other, or more than one script besides Latin. Latin with one other script ("Muthu முத்து",
 * "Tan 陈亚明") is allowed, as is any single script.
 */
function mixedScripts(name) {
  const s = scriptsOf(name);
  if (s.size <= 1) return false;
  if ([...s].some((x) => LOOKALIKE_SCRIPTS.has(x))) return true;
  return !(s.size === 2 && s.has('Latin'));
}

/** Letters drawn like a Latin letter, mapped to it. Upper case first, so "I" is read as "l", as it looks. */
const LOOKS_LIKE = {
  // Cyrillic
  'А': 'a', 'В': 'b', 'Е': 'e', 'К': 'k', 'М': 'm', 'Н': 'h', 'О': 'o', 'Р': 'p', 'С': 'c', 'Т': 't', 'У': 'y', 'Х': 'x', 'Ѕ': 's', 'І': 'l', 'Ј': 'j', 'Ӏ': 'l',
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'ѕ': 's', 'і': 'i', 'ј': 'j', 'ԁ': 'd', 'һ': 'h', 'ԛ': 'q', 'ԝ': 'w', 'ӏ': 'l',
  // Greek
  'Α': 'a', 'Β': 'b', 'Ε': 'e', 'Ζ': 'z', 'Η': 'h', 'Ι': 'l', 'Κ': 'k', 'Μ': 'm', 'Ν': 'n', 'Ο': 'o', 'Ρ': 'p', 'Τ': 't', 'Υ': 'y', 'Χ': 'x',
  'α': 'a', 'ο': 'o', 'ρ': 'p', 'ν': 'v', 'ι': 'i', 'κ': 'k', 'υ': 'u', 'χ': 'x', 'γ': 'y', 'ϲ': 'c', 'ϳ': 'j',
  // Armenian
  'օ': 'o', 'ո': 'n', 'ս': 'u', 'հ': 'h', 'ց': 'g', 'զ': 'q',
  // Latin letters, digits and marks drawn like another letter
  'I': 'l', 'ı': 'i', 'ɑ': 'a', 'ɡ': 'g', 'ℓ': 'l', 'ǀ': 'l', '|': 'l', '1': 'l', '0': 'o',
};

/**
 * How a name looks, as a set of keys: compatibility forms folded (full-width letters, ligatures), accents and other
 * marks shared by every script dropped, lookalike letters mapped to Latin, case ignored, and spaces, punctuation and
 * symbols left out. Read once as typed and once in lower case, so "ENGINE" and "Ian" are caught both ways.
 */
function looks(name) {
  // The Japanese voicing marks are kept: they change the letter visibly.
  const base = String(name || '').normalize('NFKD').replace(/\p{Mn}/gu, (m) => (/\p{Script=Inherited}/u.test(m) && !/[\u3099\u309A]/u.test(m) ? '' : m));
  const keys = new Set();
  for (const variant of [base, base.toLowerCase()]) {
    const key = [...variant].map((ch) => LOOKS_LIKE[ch] ?? ch).join('').toLowerCase()
      .replace(/[\p{P}\p{S}\p{Z}\s]/gu, '').replace(/rn/g, 'm').replace(/vv/g, 'w').normalize('NFC');
    if (key) keys.add(key);
  }
  return keys;
}

/** True when two names are the same, or would look the same to a reader. */
export function namesLookAlike(a, b) {
  if (nameKey(a) && nameKey(a) === nameKey(b)) return true;
  const kb = looks(b);
  return [...looks(a)].some((k) => kb.has(k));
}

/** A name as stored: NFC, with runs of spaces made one space and the ends trimmed. */
export const cleanName = (v) => String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

/** True when another account already uses this name, or one that looks the same. Sign-offs are stored as names, so names must be unique. */
export function nameInUse(name, exceptId = 0) {
  if (!nameKey(name)) return false;
  return q.all('SELECT id, name FROM users').some((u) => u.id !== exceptId && namesLookAlike(u.name, name));
}

/**
 * Why a name cannot be used, or '' when it can (review F23). Pass the name as typed: hidden characters are looked for
 * before spaces are tidied. exceptId: the account the name is for, which may keep its own name.
 */
export function nameProblem(raw, exceptId = 0) {
  const typed = String(raw ?? '').normalize('NFC');
  if (HIDDEN_RE.test(typed)) return 'The name has a hidden or control character, such as a zero-width space or a direction mark. Type the name again rather than pasting it.';
  const name = cleanName(typed);
  if (!name) return 'Enter a name.';
  if (!/\p{L}/u.test(name)) return 'The name must have at least one letter.';
  if (mixedScripts(name)) return 'The name mixes letters from alphabets that can look alike, for example Latin and Cyrillic. Write it in one alphabet, or in Latin letters and one other.';
  if (RESERVED_NAMES.some((r) => namesLookAlike(r, name))) return 'That name is used by the software. Choose another.';
  if (nameInUse(name, exceptId)) return 'Another account already uses that name, or one that looks the same. Names must be different, because sign-offs are recorded by name.';
  return '';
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
      // A name already used by another account, one the software uses, or one with hidden or lookalike characters
      // would make sign-offs ambiguous, so use the address instead (review F23).
      const useName = nameProblem(name) ? email : cleanName(name);
      q.run(
        `INSERT INTO users(email, name, password_hash, created_at, role, active, must_change_password, password_set_at) VALUES(?,?,?,?, 'owner', 1, 0, ?)`,
        email, useName, hashPassword(password), now(), now(),
      );
    } else {
      const useName = nameProblem(name, account.id) ? account.name : cleanName(name);
      if (!verifyPassword(password, account.password_hash) || account.name !== useName) {
        q.run('UPDATE users SET password_hash = ?, name = ?, password_set_at = ? WHERE id = ?', hashPassword(password), useName, now(), account.id);
        q.run('DELETE FROM sessions WHERE user_id = ?', account.id);
      }
      // This account's password comes from the server environment, not from another owner (review F21).
      if (Number(account.must_change_password) !== 0) q.run('UPDATE users SET must_change_password = 0 WHERE id = ?', account.id);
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
    `SELECT s.csrf, s.expires_at, u.id, u.email, u.name, u.role, u.is_lawyer, u.active, u.must_change_password
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    sha(tokenValue),
  );
  if (!row || row.expires_at < now()) return null;
  if (Number(row.active) !== 1) return null;
  return {
    user: {
      id: row.id, email: row.email, name: row.name, role: row.role, is_lawyer: Number(row.is_lawyer) === 1 ? 1 : 0, active: 1,
      must_change_password: Number(row.must_change_password) === 0 ? 0 : 1,
    },
    csrf: row.csrf,
  };
}

/** End every session of a user except the one with this token (when given). */
export function endOtherSessions(userId, keepToken = '') {
  if (keepToken) q.run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', userId, sha(keepToken));
  else q.run('DELETE FROM sessions WHERE user_id = ?', userId);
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
