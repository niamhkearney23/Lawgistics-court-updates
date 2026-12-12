/**
 * Candidates: reading, writing, and running the gate on them.
 *
 * List queries name their columns and leave out `text` (A19); text is loaded one candidate at a time, by id.
 * The gate reads the whole text it was given, before the 400,000 character storage cap (DECISIONS 2).
 */
import { q, tx, now as nowIso } from '../db.js';
import { getSetting, listActiveRestrictionsEveryEdition } from '../repo.js';
import { runGate } from '../gate/index.js';
import { asList, clip, hashKey, normalise, sha256 } from '../gate/normalise.js';
import { enteredLinkProblem, getSource } from './sources.js';
import { linkProblem } from './fetch.js';

/** The name the engine signs with. users.js reserves it, so no account can take it. */
export const ENGINE_ACTOR = 'engine';
/** Characters of judgment text kept in the database. */
export const STORE_CAP = 400_000;
/** Below this the gate has not read a judgment (NO_TEXT). */
export const MIN_TEXT = 2_000;
/** Rejected and dismissed candidates lose their text after this many days (A19). */
export const TEXT_KEEP_DAYS = 30;
/** Findings recomputed on every gate run, never carried over from an earlier full read. */
const RECOMPUTED = new Set(['SOURCE', 'REGISTER', 'NO_TEXT', 'GATE_ERROR']);
const LINK_REFUSED = 'Link refused: ';

export const LIST_COLUMNS = [
  'id', 'edition', 'source_key', 'url', 'citation', 'case_name', 'court', 'court_code', 'decision_date', 'grounds_date', 'title', 'summary',
  'practice_area', 'file_numbers', 'party_terms', 'parties_text', 'restriction_notice', 'appeal_from', 'text_hash', 'text_status', 'text_length',
  'text_cleared_at', 'fetch_note', 'status', 'scores', 'gate', 'gate_at', 'reason', 'article_id', 'released_by', 'released_by_user_id',
  'released_at', 'release_note', 'released_keys', 'release_instruction', 'created_by', 'created_at', 'updated_at',
].join(', ');

const iso = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : nowIso());

/** Candidates without their text, newest first. */
export function listCandidates({ edition, status, limit = 200, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (edition) {
    where.push('edition = ?');
    params.push(String(edition));
  }
  if (status) {
    const list = [].concat(status).map(String);
    where.push(`status IN (${list.map(() => '?').join(',')})`);
    params.push(...list);
  }
  const lim = Math.max(1, Math.min(Number(limit) || 200, 1000));
  const off = Math.max(0, Number(offset) || 0);
  return q.all(`SELECT ${LIST_COLUMNS} FROM candidates ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ${lim} OFFSET ${off}`, ...params);
}

/** One candidate without its text. */
export const getCandidateMeta = (id) => q.get(`SELECT ${LIST_COLUMNS} FROM candidates WHERE id = ?`, Number(id)) || null;
/** One candidate with its text. */
export const getCandidate = (id) => q.get('SELECT * FROM candidates WHERE id = ?', Number(id)) || null;

/** The key a release records for a finding: rule_id:cond_key (DECISIONS 5). */
export const findingKey = (f) => `${String(f?.rule_id ?? '').replace(/^cand:/, '')}:${String(f?.cond_key ?? '')}`;

/** The findings stored with a candidate, or []. */
export function storedFindings(c) {
  try {
    const v = JSON.parse(String(c?.gate || '[]'));
    return Array.isArray(v) ? v.filter((f) => f && typeof f === 'object') : [];
  } catch {
    return [];
  }
}

/**
 * True when the AI may be given this candidate's judgment as far as its text goes (A6, DECISIONS 2): text_status
 * 'full', at least MIN_TEXT characters, and no NO_TEXT finding, even a released one. findings: the gate's
 * findings; the stored ones when not given. Drafting and triage both use it (F15).
 */
export function hasFullText(c, findings) {
  const list = Array.isArray(findings) ? findings : storedFindings(c);
  return (
    c?.text_status === 'full' &&
    String(c?.text ?? '').length >= MIN_TEXT &&
    !list.some((f) => String(f?.rule_id ?? '').replace(/^cand:/, '') === 'NO_TEXT')
  );
}

/** A hash of a judgment's text after normalising, for spotting the same text pasted twice, or ''. */
export function textHash(text) {
  const t = normalise(text);
  return t ? sha256(t) : '';
}

/**
 * The text kept in the database: all of it up to 400,000 characters; above that the first 370,000 and the
 * last 30,000 (where the orders usually are), with a marker between.
 */
export function storageText(text) {
  const t = String(text ?? '');
  if (t.length <= STORE_CAP) return t;
  const gap = '\n\n[... part of the judgment not kept ...]\n\n';
  return `${t.slice(0, STORE_CAP - 30_000 - gap.length)}${gap}${t.slice(-30_000)}`;
}

/** Why a candidate's link may not be used for its source, or ''. Read from fetch_note and checked afresh. */
export function linkProblemOf(c, source) {
  const note = String(c?.fetch_note ?? '');
  const i = note.indexOf(LINK_REFUSED);
  if (i >= 0) return note.slice(i + LINK_REFUSED.length).split('\n')[0].trim() || 'the link was refused';
  // A collected candidate's link must be on the source's own hosts.
  if (c?.created_by === ENGINE_ACTOR && c?.url) return linkProblem(c.url, source?.hosts ?? []);
  // A link a person entered must not be on another source's site, nor off the chosen source's own sites (F12).
  if (!c?.url) return '';
  try {
    return enteredLinkProblem(c.url, source);
  } catch {
    return 'the source registry could not be read to check the link';
  }
}
export const linkRefusedNote = (problem) => `${LINK_REFUSED}${problem}`;

/** The case facts the gate reads for a candidate. */
export function candidateMeta(c) {
  return {
    citation: c.citation,
    case_name: c.case_name,
    court: c.court,
    court_code: c.court_code,
    decision_date: c.decision_date,
    grounds_date: c.grounds_date,
    title: c.title,
    description: c.summary,
    practice_area: c.practice_area,
    file_numbers: asList(c.file_numbers),
    party_terms: asList(c.party_terms),
    parties: c.parties_text,
    restriction_notice: c.restriction_notice,
    url: c.url,
  };
}

function gateErrorFinding(err) {
  return {
    rule_id: 'GATE_ERROR', flag_type: 'other', severity: 'block', sticky: true,
    message: `The legal gate could not run: ${clip(String(err?.message ?? err), 160)}`, evidence: '',
    cond_key: hashKey('GATE_ERROR', 'block', 'candidate'), ai_instruction: null,
  };
}

/** What is stored of a finding (no basis text; evidence is already capped by the gate). */
const slim = (f) => {
  const out = { rule_id: f.rule_id, flag_type: f.flag_type, severity: f.severity, sticky: Boolean(f.sticky), message: f.message, evidence: clip(f.evidence ?? '', 200), cond_key: f.cond_key, ai_instruction: f.ai_instruction ?? null };
  if (f.field) out.field = f.field;
  return out;
};

/**
 * Run the gate on a candidate and record what it found.
 *  options:
 *   - now: a Date (the deps clock);
 *   - fullText: the whole text as fetched or pasted, before the storage cap (collection and intake);
 *   - candidate: a row already loaded with its text (skips the read);
 *   - setStatus (default true): send it back to 'blocked' when a block finding is not covered by a release.
 * Returns { findings, worst, unreleased, blocked, candidate }.
 */
export function gateCandidate(id, { now, fullText, candidate: row, setStatus = true } = {}) {
  const c = row ?? getCandidate(id);
  if (!c) return null;
  const when = now instanceof Date ? now : new Date();
  const source = c.source_key ? getSource(c.source_key) : null;
  const text = fullText !== undefined ? String(fullText ?? '') : String(c.text ?? '');
  const link = linkProblemOf(c, source);
  const candidate = { ...c, text, link_problem: link || undefined };
  const sourceForGate = source ? { ...source, origin: c.created_by === ENGINE_ACTOR ? 'feed' : 'manual' } : null;
  let res;
  try {
    res = runGate({
      edition: c.edition,
      stage: 'candidate',
      meta: candidateMeta(c),
      text,
      candidate,
      source: sourceForGate,
      // Every edition's entries: a court order holds the judgment whatever edition it is entered under (review F13).
      restrictions: listActiveRestrictionsEveryEdition(when),
      now: when,
      known_bodies: getSetting('known_bodies', ''),
    });
  } catch (err) {
    res = { findings: [gateErrorFinding(err)] };
  }
  const findings = (res.findings || []).map(slim);
  // The stored text may be only part of the judgment: keep what an earlier read of all of it found.
  if (fullText === undefined && Number(c.text_length) > text.length) {
    const keys = new Set(findings.map(findingKey));
    for (const f of storedFindings(c)) {
      if (RECOMPUTED.has(String(f.rule_id))) continue;
      const k = findingKey(f);
      if (keys.has(k)) continue;
      keys.add(k);
      findings.push(slim(f));
    }
  }
  const released = new Set(asList(c.released_keys));
  const unreleased = findings.filter((f) => f.severity === 'block' && !released.has(findingKey(f)));
  const worst = findings.reduce((w, f) => (rank(f.severity) > rank(w) ? f.severity : w), null);
  const t = iso(when);
  let blocked = false;
  tx(() => {
    q.run('UPDATE candidates SET gate = ?, gate_at = ?, updated_at = ? WHERE id = ?', JSON.stringify(findings), t, nowIso(), c.id);
    if (unreleased.length && setStatus) {
      const reason = `Held by the legal gate: ${[...new Set(unreleased.map((f) => f.message))].join(' ')}`.slice(0, 1500);
      const r = q.run(`UPDATE candidates SET status = 'blocked', reason = ? WHERE id = ? AND status IN ('new', 'triaged', 'drafting')`, reason, c.id);
      blocked = Number(r.changes) > 0;
    }
  });
  return { findings, worst, unreleased, blocked: blocked || (unreleased.length > 0), candidate: { ...c, gate: JSON.stringify(findings) } };
}

const RANKS = { warn: 1, lawyer: 2, redact: 3, block: 4 };
const rank = (s) => (s ? RANKS[s] ?? 4 : 0);

/**
 * Claim a candidate for drafting (A11): only one caller wins. Returns true when this caller has it.
 */
export function claimForDrafting(id) {
  const r = q.run(`UPDATE candidates SET status = 'drafting', updated_at = ? WHERE id = ? AND status IN ('new', 'triaged')`, nowIso(), Number(id));
  return Number(r.changes) === 1;
}

/** Put a candidate that was being drafted back to 'triaged', with the reason. */
export function unclaim(id, reason) {
  q.run(`UPDATE candidates SET status = 'triaged', reason = ?, updated_at = ? WHERE id = ? AND status = 'drafting'`, String(reason ?? '').slice(0, 1500), nowIso(), Number(id));
}

/** A candidate already held for this edition with the same citation, url or (pasted) text, or null. */
export function findDuplicate(edition, { citation = '', url = '', text_hash: hash = '' } = {}) {
  const ed = String(edition ?? '');
  if (citation) {
    const hit = q.get(`SELECT ${LIST_COLUMNS} FROM candidates WHERE edition = ? AND citation = ?`, ed, citation);
    if (hit) return hit;
  }
  if (url) {
    const hit = q.get(`SELECT ${LIST_COLUMNS} FROM candidates WHERE edition = ? AND url = ?`, ed, url);
    if (hit) return hit;
  }
  if (hash) {
    const hit = q.get(`SELECT ${LIST_COLUMNS} FROM candidates WHERE edition = ? AND text_hash = ? ORDER BY id LIMIT 1`, ed, hash);
    if (hit) return hit;
  }
  return null;
}

const COLUMNS = [
  'edition', 'source_key', 'url', 'citation', 'case_name', 'court', 'court_code', 'decision_date', 'grounds_date', 'title', 'summary',
  'practice_area', 'file_numbers', 'party_terms', 'parties_text', 'restriction_notice', 'appeal_from', 'text', 'text_hash', 'text_status',
  'text_length', 'fetch_note', 'status', 'scores', 'reason', 'created_by',
];

/**
 * Insert a candidate unless one with the same citation, url or text hash exists (checked and inserted in one
 * transaction). `row.text` is the full text; it is cut for storage here. Returns { id, duplicate }.
 */
export function insertCandidate(row, { dedupeText = false } = {}) {
  return tx(() => {
    const dup = findDuplicate(row.edition, { citation: row.citation, url: row.url, text_hash: dedupeText ? row.text_hash : '' });
    if (dup) return { id: dup.id, duplicate: true };
    const t = nowIso();
    const data = {
      ...row,
      file_numbers: JSON.stringify(asList(row.file_numbers)),
      party_terms: JSON.stringify(asList(row.party_terms)),
      text: storageText(row.text),
      text_length: String(row.text ?? '').length,
      status: row.status || 'new',
      scores: row.scores || '',
      reason: row.reason || '',
    };
    const cols = COLUMNS.filter((k) => data[k] !== undefined);
    const res = q.run(
      `INSERT INTO candidates(${cols.join(', ')}, created_at, updated_at) VALUES(${cols.map(() => '?').join(', ')}, ?, ?)`,
      ...cols.map((k) => (typeof data[k] === 'number' ? data[k] : String(data[k] ?? ''))),
      t,
      t,
    );
    return { id: Number(res.lastInsertRowid), duplicate: false };
  });
}

/** Clear the text of rejected and dismissed candidates after 30 days, keeping text_hash (A19). Returns the count. */
export function clearOldText({ now } = {}) {
  const when = now instanceof Date ? now : new Date();
  const before = new Date(when.getTime() - TEXT_KEEP_DAYS * 86_400_000).toISOString();
  const r = q.run(
    `UPDATE candidates SET text = '', text_cleared_at = ? WHERE status IN ('rejected', 'dismissed') AND text <> '' AND updated_at < ?`,
    iso(when),
    before,
  );
  return Number(r.changes);
}

/** Record scores and the status that follows from them. */
export function saveScores(id, scores, status, reason = '') {
  q.run(`UPDATE candidates SET scores = ?, status = ?, reason = ?, updated_at = ? WHERE id = ?`, JSON.stringify(scores), status, String(reason).slice(0, 1500), nowIso(), Number(id));
}

/** The scores stored with a candidate, or null. */
export function storedScores(c) {
  try {
    const v = JSON.parse(String(c?.scores || ''));
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}
