/**
 * Linking a later appeal to an earlier article (A34). When a judgment says it is an appeal from a decision
 * ("Appeal from", "Decision under appeal", "Rayuan daripada") and names a citation or file number that an
 * existing article holds, that article gets a lawyer-level pending_appeal flag:
 * "An appeal in this case was decided on <date>: <citation>".
 * The flag is a manual one (auto = 0), so a sync never deletes it (A5).
 */
import { q } from '../db.js';
import { addFlag, getFlags } from '../repo.js';
import { normaliseFileNumber } from '../gate/index.js';
import { asList } from '../gate/normalise.js';
import { getCandidateMeta, ENGINE_ACTOR } from './store.js';

function longDate(v) {
  const s = String(v ?? '').trim();
  const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : Date.parse(s);
  if (!s || Number.isNaN(t)) return 'a date not yet recorded';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(t));
}

function appealOf(c) {
  try {
    const v = JSON.parse(String(c?.appeal_from || ''));
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

/**
 * Raise the flag on every article of the same edition whose citation or file numbers match what the appeal
 * came from. Returns { flagged: [article ids], errors }.
 */
export function linkAppeal(candidateId, { now } = {}) {
  const out = { flagged: [], errors: [] };
  const c = getCandidateMeta(candidateId);
  if (!c) return out;
  const from = appealOf(c);
  if (!from) return out;
  const wanted = new Set([...asList(from.citations), ...asList(from.file_numbers)].map(normaliseFileNumber).filter((k) => k && /\d/.test(k)));
  if (!wanted.size) return out;
  const rows = q.all(
    `SELECT a.id AS id, a.case_ref AS case_ref, a.candidate_id AS candidate_id, c.citation AS citation, c.file_numbers AS file_numbers
     FROM articles a LEFT JOIN candidates c ON c.id = a.candidate_id WHERE a.edition = ? ORDER BY a.id`,
    c.edition,
  );
  const ref = c.citation || asList(c.file_numbers)[0] || 'a judgment without a citation';
  const note = `An appeal in this case was decided on ${longDate(c.decision_date)}: ${ref}`;
  for (const a of rows) {
    if (Number(a.candidate_id) === Number(c.id) || Number(a.id) === Number(c.article_id)) continue;
    const held = [a.case_ref, a.citation, ...asList(a.file_numbers)].map(normaliseFileNumber).filter(Boolean);
    if (!held.some((k) => wanted.has(k))) continue;
    if (getFlags(a.id).some((f) => f.flag_type === 'pending_appeal' && f.note === note)) continue;
    try {
      const r = addFlag(a.id, 'pending_appeal', note, ENGINE_ACTOR, { severity: 'lawyer', evidence: String(from.text ?? '').slice(0, 200), now });
      if (r.ok) out.flagged.push(a.id);
      else out.errors.push(`Article ${a.id}: ${(r.problems || []).join(' ')}`);
    } catch (err) {
      out.errors.push(`Article ${a.id}: ${String(err?.message ?? err)}`);
    }
  }
  return out;
}
