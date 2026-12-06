import { q, tx, now } from './db.js';
import { config } from './config.js';
import { hashPassword, nameInUse } from './auth.js';
import { USER_ROLES } from './constants.js';

/*
 * Accounts, roles and lawyer status.
 *  - role is 'owner' or 'editor'. Only an active owner manages users.
 *  - is_lawyer is separate from the role and is set only with a note (lawyer_note), by an owner.
 *  - "Lawyer only" means is_lawyer = 1 and active = 1. "Owner only" means role 'owner' and active = 1.
 *  - The last active owner, and the account named by ADMIN_EMAIL, can never be demoted or deactivated.
 * Every change returns { ok: true, user } or { ok: false, problems: [...] }, plus forbidden: true when the
 * actor is not an active owner, so a route can answer 403.
 */

export const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 1000;
const MAX_NAME_LENGTH = 80;
const MAX_NOTE_LENGTH = 500;
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;
/** Names the software itself signs with in history; a person may not take them. */
const RESERVED_NAMES = ['engine', 'the legal gate'];
const COLUMNS = 'id, email, name, role, is_lawyer, active, lawyer_note, lawyer_set_by, lawyer_set_at, created_at';

/** An active owner. Pass the session user (read afresh on every request) or a row from getUser(). */
export const isOwner = (user) => Boolean(user && Number(user.id) > 0 && user.role === 'owner' && Number(user.active) === 1);

/** An active lawyer. An owner is not a lawyer unless is_lawyer is set. */
export const isLawyer = (user) => Boolean(user && Number(user.id) > 0 && Number(user.is_lawyer) === 1 && Number(user.active) === 1);

/** The account as stored now, without its password hash, or null. Use it to check an actor server-side. */
export function getUser(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  return q.get(`SELECT ${COLUMNS} FROM users WHERE id = ?`, n) || null;
}

export function listUsers() {
  return q.all(`SELECT ${COLUMNS} FROM users ORDER BY active DESC, role = 'owner' DESC, name COLLATE NOCASE, id`);
}

/** True when there is at least one active lawyer account. */
export const lawyerExists = () => Boolean(q.get('SELECT 1 AS x FROM users WHERE is_lawyer = 1 AND active = 1 LIMIT 1'));

const activeOwnerCount = () => q.get(`SELECT COUNT(*) AS n FROM users WHERE role = 'owner' AND active = 1`).n;
const isAdminAccount = (user) => Boolean(config.admin.email) && String(user.email).toLowerCase() === config.admin.email;
const forbidden = () => ({ ok: false, forbidden: true, problems: ['Only an owner can manage users.'] });
const fail = (...problems) => ({ ok: false, problems });
const actorName = (actor) => String(actor?.name || '');

/** The actor, read afresh, when they are an active owner; otherwise null. Never trusts the object passed in. */
function ownerActor(actor) {
  const fresh = getUser(actor?.id);
  return isOwner(fresh) ? fresh : null;
}

function cleanName(v) {
  return String(v ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

/**
 * Add a user. Owner only.
 * input: { email, name, password, role } where password is the temporary password (12 or more characters)
 * and role is 'owner' or 'editor' (default 'editor'). The email is stored in lower case.
 */
export function createUser(input, actor) {
  if (!ownerActor(actor)) return forbidden();
  const password = String(input?.password ?? '');
  const passwordOk = password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH;
  // Hash before the transaction, so the slow hash does not hold the database's write lock.
  const passwordHash = passwordOk ? hashPassword(password) : '';
  return tx(() => {
    const owner = ownerActor(actor);
    if (!owner) return forbidden();
    const email = String(input?.email ?? '').trim().toLowerCase();
    const name = cleanName(input?.name);
    const role = input?.role === undefined || input?.role === '' ? 'editor' : String(input.role);
    const problems = [];
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) problems.push('Enter a valid email address.');
    else if (q.get('SELECT id FROM users WHERE email = ?', email)) problems.push('An account with that email address already exists.');
    if (!name) problems.push('Enter a name.');
    else if (name.length > MAX_NAME_LENGTH) problems.push(`Keep the name to ${MAX_NAME_LENGTH} characters.`);
    else if (/[\u0000-\u001f\u007f]/.test(name)) problems.push('The name has characters that cannot be shown.');
    else if (RESERVED_NAMES.includes(name.toLowerCase())) problems.push('That name is used by the software. Choose another.');
    else if (nameInUse(name)) problems.push('Another account already uses that name. Names must be different, because sign-offs are recorded by name.');
    if (password.length < MIN_PASSWORD_LENGTH) problems.push(`The temporary password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    else if (password.length > MAX_PASSWORD_LENGTH) problems.push(`Keep the password to ${MAX_PASSWORD_LENGTH} characters.`);
    if (!USER_ROLES[role]) problems.push('Choose a role: owner or editor.');
    if (problems.length) return { ok: false, problems };
    const res = q.run(
      'INSERT INTO users(email, name, password_hash, created_at, role, is_lawyer, active) VALUES(?,?,?,?,?,0,1)',
      email, name, passwordHash, now(), role,
    );
    return { ok: true, user: getUser(Number(res.lastInsertRowid)) };
  });
}

/** Change a user's role. Owner only. Refuses to demote the last active owner or the ADMIN_EMAIL account. */
export function setRole(id, role, actor) {
  return tx(() => {
    const owner = ownerActor(actor);
    if (!owner) return forbidden();
    const target = getUser(id);
    if (!target) return fail('User not found.');
    const wanted = String(role ?? '');
    if (!USER_ROLES[wanted]) return fail('Choose a role: owner or editor.');
    if (target.role === wanted) return { ok: true, user: target };
    if (target.role === 'owner') {
      if (isAdminAccount(target)) return fail('The account set by ADMIN_EMAIL is always an owner.');
      if (Number(target.active) === 1 && activeOwnerCount() <= 1) return fail('This is the last active owner. Make someone else an owner first.');
    }
    q.run('UPDATE users SET role = ? WHERE id = ?', wanted, target.id);
    return { ok: true, user: getUser(target.id) };
  });
}

/**
 * Record whether a user is a lawyer. Owner only, and an owner can only make themselves a lawyer the same way.
 * Making someone a lawyer needs a note saying what was seen, for example
 * "Advocate and solicitor, practising certificate seen 2026-12-06". The note is kept on the account.
 * Removing lawyer status keeps the note given with the removal, if any.
 */
export function setLawyer(id, isLawyerValue, note, actor) {
  return tx(() => {
    const owner = ownerActor(actor);
    if (!owner) return forbidden();
    const target = getUser(id);
    if (!target) return fail('User not found.');
    const want = isLawyerValue === true || isLawyerValue === 1 || isLawyerValue === '1';
    const text = String(note ?? '').replace(/\r\n/g, '\n').trim();
    if (text.length > MAX_NOTE_LENGTH) return fail(`Keep the note to ${MAX_NOTE_LENGTH} characters.`);
    if (want) {
      if (!text) return fail('Say what shows this person is a lawyer, for example the practising certificate you saw and when.');
      if (Number(target.active) !== 1) return fail('This account is deactivated. Reactivate it first.');
    }
    q.run(
      'UPDATE users SET is_lawyer = ?, lawyer_note = ?, lawyer_set_by = ?, lawyer_set_at = ? WHERE id = ?',
      want ? 1 : 0, text, actorName(owner), now(), target.id,
    );
    return { ok: true, user: getUser(target.id) };
  });
}

/**
 * Activate or deactivate a user. Owner only. A deactivated user cannot sign in, and their sessions are
 * deleted at once. Refuses to deactivate the last active owner or the ADMIN_EMAIL account.
 */
export function setActive(id, active, actor) {
  return tx(() => {
    const owner = ownerActor(actor);
    if (!owner) return forbidden();
    const target = getUser(id);
    if (!target) return fail('User not found.');
    const want = active === true || active === 1 || active === '1';
    if (want) {
      if (Number(target.active) !== 1) q.run('UPDATE users SET active = 1 WHERE id = ?', target.id);
      return { ok: true, user: getUser(target.id) };
    }
    if (isAdminAccount(target)) return fail('The account set by ADMIN_EMAIL cannot be deactivated.');
    if (target.role === 'owner' && Number(target.active) === 1 && activeOwnerCount() <= 1) {
      return fail('This is the last active owner. Make someone else an owner first.');
    }
    q.run('UPDATE users SET active = 0 WHERE id = ?', target.id);
    q.run('DELETE FROM sessions WHERE user_id = ?', target.id);
    return { ok: true, user: getUser(target.id) };
  });
}
