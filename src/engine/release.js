/**
 * Release and dismissal of candidates (A9, A30, DECISIONS 5).
 *
 * releaseCandidate: lawyer only. It records released_keys (rule_id:cond_key of every block finding at the
 * moment of release), sets the status to 'triaged', and saves "What may not be published" as a restrictions
 * entry linked to the candidate (case_ref is its citation), so REGISTER checks every draft written from it.
 * An optional instruction is added to the drafting prompt. A block finding that appears later is not
 * covered: the next time the gate runs, the candidate goes back to 'blocked'.
 */
import { q, tx, now as nowIso } from '../db.js';
import { getUser, isLawyer } from '../users.js';
import { nameKey } from '../auth.js';
import { ENGINE_ACTOR, findingKey, gateCandidate, getCandidateMeta } from './store.js';

/** The acting account read again from the database; a name counts only when exactly one account has it. */
function actingUser(actor) {
  if (actor && typeof actor === 'object') return getUser(actor.id);
  const key = nameKey(actor);
  if (!key) return null;
  const hits = q.all('SELECT id, name FROM users').filter((u) => nameKey(u.name) === key);
  return hits.length === 1 ? getUser(hits[0].id) : null;
}

const NOTHING_RX = /^(?:none|nothing(?: further)?|no further restrictions?)\.?$/i;
const lines = (s) => String(s ?? '').replace(/\r\n/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean);

/**
 * Release a blocked candidate.
 *  input: { note (why, required), may_not_publish (required, one item per line), instruction (optional) }
 * Returns { ok: true, candidate, restriction_id, released_keys } or { ok: false, forbidden?, problems }.
 */
export function releaseCandidate(id, input = {}, actor, { now } = {}) {
  const user = actingUser(actor);
  if (!isLawyer(user)) return { ok: false, forbidden: true, problems: ['Only a lawyer can release a candidate the legal gate holds.'] };
  const c = getCandidateMeta(id);
  if (!c) return { ok: false, problems: ['Candidate not found.'] };
  if (c.status !== 'blocked') return { ok: false, problems: ['Only a blocked candidate can be released.'] };
  const problems = [];
  const note = String(input.note ?? '').trim();
  const mayNot = lines(input.may_not_publish);
  const instruction = String(input.instruction ?? '').trim();
  if (!note) problems.push('Say why this candidate may be drafted.');
  if (!mayNot.length) problems.push('Say what may not be published, one item per line. Write "Nothing further" only if that is your advice.');
  if (note.length > 2000 || instruction.length > 2000) problems.push('Keep the note and the instruction under 2,000 characters each.');
  if (mayNot.join('\n').length > 4000) problems.push('Keep "What may not be published" under 4,000 characters.');
  if (problems.length) return { ok: false, problems };

  const when = now instanceof Date ? now : new Date();
  // The findings at the moment of release are the ones the lawyer has seen.
  const gate = gateCandidate(c.id, { now: when, setStatus: false });
  const keys = [...new Set(gate.findings.filter((f) => f.severity === 'block').map(findingKey))];
  const t = when.toISOString();
  // "Nothing further" is an answer, not a term: it must not match ordinary words in a draft.
  const terms = mayNot.every((l) => NOTHING_RX.test(l)) ? [] : mayNot.filter((l) => !NOTHING_RX.test(l));
  return tx(() => {
    const fresh = getCandidateMeta(c.id);
    if (!fresh || fresh.status !== 'blocked') return { ok: false, problems: ['The candidate changed while you were releasing it. Look again.'] };
    const res = q.run(
      `INSERT INTO restrictions(edition, court, case_ref, terms, order_text, source, received_at, candidate_id, added_by, added_by_user_id, created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      c.edition, c.court, c.citation, terms.join('\n'), `What may not be published, recorded by a lawyer at release: ${mayNot.join('; ')}`.slice(0, 4000),
      'Release of a held candidate', t.slice(0, 10), c.id, user.name, user.id, t,
    );
    q.run(
      `UPDATE candidates SET status = 'triaged', released_by = ?, released_by_user_id = ?, released_at = ?, release_note = ?, released_keys = ?,
       release_instruction = ?, reason = '', updated_at = ? WHERE id = ? AND status = 'blocked'`,
      user.name, user.id, t, note, JSON.stringify(keys), instruction, nowIso(), c.id,
    );
    return { ok: true, candidate: getCandidateMeta(c.id), restriction_id: Number(res.lastInsertRowid), released_keys: keys };
  });
}

/**
 * Dismiss a candidate that has not been drafted, with a reason. Any signed-in user.
 * Returns { ok: true, candidate } or { ok: false, problems }.
 */
export function dismissCandidate(id, reason, actor) {
  const why = String(reason ?? '').trim();
  if (!why) return { ok: false, problems: ['Say why this candidate is dismissed.'] };
  const name = actor && typeof actor === 'object' ? String(actor.name ?? '') : String(actor ?? '');
  const r = q.run(
    `UPDATE candidates SET status = 'dismissed', reason = ?, updated_at = ? WHERE id = ? AND status IN ('new', 'blocked', 'triaged', 'rejected')`,
    `Dismissed by ${name || ENGINE_ACTOR}: ${why}`.slice(0, 1500), nowIso(), Number(id),
  );
  if (!Number(r.changes)) return { ok: false, problems: ['Only a candidate that has not been drafted can be dismissed.'] };
  return { ok: true, candidate: getCandidateMeta(id) };
}
