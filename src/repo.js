import crypto from 'node:crypto';
import { q, tx, now } from './db.js';
import { config } from './config.js';
import { TOPICS, TOPIC_BY_SLUG, KINDS, STAGES, SOURCE_TYPES, FLAG_TYPES, NEXT_STEPS, AUDIENCES, SEVERITIES, isLawyerSeverity, manualSeverity } from './constants.js';
import { checkTransition, requiredAutoFlags, checkWorkshopConfirm, isWorkflowRule, WORKFLOW_RULES, editionProblem } from './workflow.js';
import { runGate, publicSurface, surfaceHash, toFields, ruleById, rulesHash, SURFACE_FIELDS } from './gate/index.js';
import { hashKey, asList } from './gate/normalise.js';
import { getUser, isLawyer, isOwner } from './users.js';
import { nameKey } from './auth.js';

export const token = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');

export function slugify(text) {
  return (
    String(text || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
      .replace(/-+$/, '') || 'untitled'
  );
}

/* ---------- settings ---------- */

export function getSetting(key, fallback = '') {
  const row = q.get('SELECT value FROM settings WHERE key = ?', key);
  return row ? row.value : fallback;
}
export function setSetting(key, value) {
  q.run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value ?? ''));
}
export function allSettings() {
  return Object.fromEntries(q.all('SELECT key, value FROM settings').map((r) => [r.key, r.value]));
}

/** Set once by the owner action "Apply the legal gate to existing articles" (DECISIONS 8). Never moved forward. */
export const GATE_APPLIED_SETTING = 'gate_applied_at';
/** The rulesHash() the live articles were last re-gated with (A39). */
export const RULES_HASH_SETTING = 'gate_rules_hash';
/** Set when the automatic flags kept from before the gate have been given their rule_id and cond_key (A3 point 4). */
export const AUTO_FLAG_KEYS_SETTING = 'auto_flag_keys_at';

const gateAppliedAt = () => getSetting(GATE_APPLIED_SETTING, '') || null;
const knownBodies = () => getSetting('known_bodies', '');

/* ---------- actors and the clock ---------- */

/** The name the legal gate signs with in history. users.js reserves it, so no account can take it. */
export const GATE_ACTOR = 'the legal gate';

/** The name to record for an actor given as a user object or as a name. */
function actorName(actor) {
  if (actor && typeof actor === 'object') return String(actor.name ?? '').trim();
  return String(actor ?? '').trim();
}

/**
 * The acting account as stored now, or null. A user object is read again by id, so a role in the object
 * passed in is never trusted. A name is accepted only when exactly one account has it (names are unique
 * ignoring case); anything else is no account, which fails closed for lawyer and owner actions.
 */
function actorUser(actor) {
  if (actor && typeof actor === 'object') return getUser(actor.id);
  const key = nameKey(actor);
  if (!key) return null;
  const hits = q.all('SELECT id, name FROM users').filter((u) => nameKey(u.name) === key);
  return hits.length === 1 ? getUser(hits[0].id) : null;
}

function clock(at) {
  if (at instanceof Date && !Number.isNaN(at.getTime())) return at;
  if (at !== undefined && at !== null && at !== '') {
    const d = new Date(at);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}
const iso = (at) => clock(at).toISOString();
const longDate = (v) => {
  const d = new Date(v);
  if (!v || Number.isNaN(d.getTime())) return 'an earlier date';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: config.timezone }).format(d);
};

/** Severities a lawyer must resolve. An unknown severity counts as one (fail closed). */
const needsLawyer = (severity) => !SEVERITIES[severity] || isLawyerSeverity(severity);

/* ---------- articles ---------- */

const EDITABLE = [
  'kind', 'hook', 'title', 'dek', 'what_happened', 'decision', 'why_it_matters', 'limits', 'record',
  'next_step_kind', 'next_step_text', 'topic', 'court', 'court_place', 'jurisdiction', 'case_name', 'case_ref',
  'decision_date', 'procedural_stage', 'author', 'image_alt', 'image_credit', 'image_licence',
  'image_source', 'seo_title', 'seo_description',
];
/** Fields whose change after review means the review no longer covers the text. */
const SUBSTANTIVE = [
  'kind', 'hook', 'title', 'dek', 'what_happened', 'decision', 'why_it_matters', 'limits', 'record',
  'court', 'court_place', 'case_name', 'case_ref', 'decision_date', 'procedural_stage', 'next_step_text',
  'seo_title', 'seo_description',
];
const LIVE = ['published', 'scheduled'];
const CHECKED = ['source_checked', 'reviewed', 'scheduled'];

function cleanArticleInput(input) {
  const out = {};
  for (const f of EDITABLE) {
    if (input[f] === undefined) continue;
    out[f] = String(input[f]).replace(/\r\n/g, '\n').trim();
  }
  if (out.kind !== undefined && !KINDS[out.kind]) out.kind = 'court_update';
  if (out.topic !== undefined && out.topic && !TOPIC_BY_SLUG[out.topic]) out.topic = '';
  if (out.procedural_stage !== undefined && out.procedural_stage && !STAGES[out.procedural_stage]) out.procedural_stage = '';
  if (out.next_step_kind !== undefined && !NEXT_STEPS[out.next_step_kind]) out.next_step_kind = 'newsletter';
  if (out.image_source !== undefined && out.image_source && !/^https?:\/\/[^\s<>"]+$/i.test(out.image_source)) out.image_source = '';
  return out;
}

const PLACEHOLDER_SLUG = /^draft-[0-9a-f]{6}$/;
/** True for the draft-xxxxxx address a new article gets until its headline is settled (A17, A28). */
export const isPlaceholderSlug = (slug) => PLACEHOLDER_SLUG.test(String(slug ?? ''));

/** An address is taken when an article has it or it was retired to slug_gone (it answers 410 for good). */
const slugTaken = (slug, exceptId = 0) =>
  Boolean(q.get('SELECT id FROM articles WHERE slug = ? AND id != ?', slug, exceptId) || q.get('SELECT slug FROM slug_gone WHERE slug = ?', slug));

function uniqueSlug(base, exceptId = 0) {
  let slug = base;
  let n = 2;
  while (slugTaken(slug, exceptId)) slug = `${base}-${n++}`;
  return slug;
}

/** A free draft-xxxxxx address. */
export function placeholderSlug() {
  for (;;) {
    const slug = `draft-${crypto.randomBytes(3).toString('hex')}`;
    if (!slugTaken(slug)) return slug;
  }
}

/** A retired address (slug_gone row), for the public route to answer 410, or undefined. */
export const slugGone = (slug) => q.get('SELECT * FROM slug_gone WHERE slug = ?', String(slug ?? ''));

export function logHistory(articleId, actor, action, note = '') {
  q.run('INSERT INTO history(article_id, actor, action, note, created_at) VALUES(?,?,?,?,?)', articleId, actorName(actor), action, note, now());
}

/** Any change to an article's public text makes its social drafts unreviewed again (fix b, A29). */
function unreviewSocial(articleId) {
  q.run(`UPDATE social_drafts SET review_status = 'unreviewed', reviewed_by = NULL, reviewed_at = NULL WHERE article_id = ? AND review_status != 'unreviewed'`, articleId);
}

function sendBackToDraft(articleId, actor, why) {
  q.run(
    `UPDATE articles SET status = 'draft', scheduled_for = NULL, source_checked_by = NULL, source_checked_at = NULL,
     reviewed_by = NULL, reviewed_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?`,
    articleId,
  );
  logHistory(articleId, actor, 'returned to draft', why);
  unreviewSocial(articleId);
}

function addRevision(articleId, kind, note, actor) {
  q.run('INSERT INTO revisions(article_id, kind, note, created_by, created_at) VALUES(?,?,?,?,?)', articleId, kind, note, actorName(actor), now());
  logHistory(articleId, actor, kind, note);
  unreviewSocial(articleId);
}

/**
 * Create an article. Runs in one transaction with its first sync of the automatic flags.
 * options:
 *  - isDemo: sample content, hidden outside preview mode;
 *  - edition: 'MY' or 'AU' (default SITE_EDITION);
 *  - candidate_id: the linked candidate (engine articles); such an article gets a draft-xxxxxx address
 *    unless input.slug is given, so its address follows the edited headline (A17);
 *  - ai_assisted, court_code, party_terms (a list; admin only, never shown publicly);
 *  - now: the clock for the gate.
 * Returns the article row.
 */
export function createArticle(input = {}, actor, options = {}) {
  const { isDemo = false, edition, candidate_id: candidateId = null, ai_assisted: aiAssisted = false, court_code: courtCode = '', party_terms: partyTerms, now: at } = options;
  return tx(() => {
    const data = cleanArticleInput(input);
    const t = now();
    const linked = candidateId !== null && candidateId !== undefined && candidateId !== '';
    const slug = linked && !input.slug ? placeholderSlug() : uniqueSlug(slugify(input.slug || data.title || 'untitled'));
    const extra = {
      edition: String(edition ?? config.siteEdition ?? 'MY'),
      ai_assisted: aiAssisted ? 1 : 0,
      // A link that is not a whole number is stored as none, so NO_JUDGMENT_GATE holds a court update (fail closed).
      candidate_id: linked && Number.isInteger(Number(candidateId)) ? Number(candidateId) : null,
      court_code: String(courtCode ?? ''),
      party_terms: JSON.stringify(asList(partyTerms)),
    };
    const cols = ['slug', 'created_at', 'updated_at', 'is_demo', ...Object.keys(extra), ...Object.keys(data)];
    const vals = [slug, t, t, isDemo ? 1 : 0, ...Object.values(extra), ...Object.values(data)];
    const res = q.run(`INSERT INTO articles(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, ...vals);
    const id = Number(res.lastInsertRowid);
    logHistory(id, actor, 'created');
    syncAutoFlags(id, { now: at, actor });
    return getArticle(id);
  });
}

export const getArticle = (id) => q.get('SELECT * FROM articles WHERE id = ?', id);
export const getSources = (id) => q.all('SELECT * FROM sources WHERE article_id = ? ORDER BY id', id);
export const getFlags = (id) => q.all('SELECT * FROM flags WHERE article_id = ? ORDER BY resolved, id', id);
export const getHistory = (id) => q.all('SELECT * FROM history WHERE article_id = ? ORDER BY id DESC', id);
export const getRevisions = (id) => q.all('SELECT * FROM revisions WHERE article_id = ? ORDER BY id DESC', id);

/**
 * Save edits. Rules:
 *  - Published: a substantive edit needs a public correction or update note. The note is run through the
 *    legal gate before it is saved, and refused if it trips a block, lawyer or redact finding (A28).
 *  - Reviewed or scheduled: a substantive edit sends the article back to draft, because the review no longer covers it.
 *  - The flags are synced in the same transaction. A new block, lawyer or redact finding on a live article
 *    takes it down, and the edit is kept (A4).
 * Returns { ok, article, changed, sentBack, takenDown } or { ok: false, problems }.
 */
export function updateArticle(id, input, actor, { revisionKind = '', revisionNote = '', now: at } = {}) {
  return tx(() => {
    const before = getArticle(id);
    if (!before) return { ok: false, problems: ['Article not found.'] };
    const data = cleanArticleInput(input);
    const changed = Object.keys(data).filter((f) => data[f] !== before[f]);
    const substantive = changed.some((f) => SUBSTANTIVE.includes(f));
    const note = String(revisionNote || '').trim();
    const correcting = before.status === 'published' && substantive;

    if (correcting) {
      if (!['correction', 'update'].includes(revisionKind) || !note) {
        return { ok: false, problems: ['This article is published. Describe the change as a correction or an update; the note is shown to readers.'] };
      }
      const held = revisionNoteProblems({ ...before, ...data }, note, at);
      if (held.length) return { ok: false, problems: held };
    }
    if (input.slug !== undefined && before.status === 'draft' && !before.published_at) {
      const wanted = slugify(input.slug);
      if (wanted && wanted !== before.slug) {
        data.slug = uniqueSlug(wanted, id);
        changed.push('slug');
      }
    }
    if (!changed.length) return { ok: true, article: before, changed: [], sentBack: false, takenDown: false };

    const sets = Object.keys(data).filter((f) => changed.includes(f));
    q.run(`UPDATE articles SET ${sets.map((f) => `${f} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...sets.map((f) => data[f]), now(), id);

    let sentBack = false;
    if (substantive && CHECKED.includes(before.status)) {
      sendBackToDraft(id, actor, `Edited after ${before.status.replace('_', ' ')}: ${changed.join(', ')}. Checks must be repeated.`);
      sentBack = true;
    } else {
      logHistory(id, actor, 'edited', changed.join(', '));
    }
    if (correcting) addRevision(id, revisionKind, note, actor);
    const sync = syncAutoFlags(id, { now: at, actor });
    return { ok: true, article: getArticle(id), changed, sentBack, takenDown: sync.takenDown };
  });
}

/**
 * Add, change or remove the article's image (A28). Runs in one transaction with the flag sync, so the
 * IMAGE_IDENTITY check (lawyer level) is raised at once on a story about a child, a family matter, a sexual
 * offence, a protected person or a private person.
 *  - Adding or changing the image of a published article needs a correction or update note (gated first).
 *    Removing it does not.
 *  - Any change on a source-checked, reviewed or scheduled article sends it back to draft.
 * Returns { ok, article, changed, sentBack, takenDown } or { ok: false, problems }.
 */
export function setArticleImage(id, imagePath, actor, { revisionKind = '', revisionNote = '', now: at } = {}) {
  return tx(() => {
    const before = getArticle(id);
    if (!before) return { ok: false, problems: ['Article not found.'] };
    const path = String(imagePath ?? '');
    if (path === before.image_path) return { ok: true, article: before, changed: false, sentBack: false, takenDown: false };
    const adding = Boolean(path);
    const note = String(revisionNote || '').trim();
    const correcting = before.status === 'published' && adding;
    if (correcting) {
      if (!['correction', 'update'].includes(revisionKind) || !note) {
        return { ok: false, problems: ['This article is published. Describe the new image as a correction or an update; the note is shown to readers.'] };
      }
      const held = revisionNoteProblems(before, note, at);
      if (held.length) return { ok: false, problems: held };
    }
    q.run('UPDATE articles SET image_path = ?, updated_at = ? WHERE id = ?', path, now(), id);
    logHistory(id, actor, adding ? 'image added' : 'image removed');
    let sentBack = false;
    if (CHECKED.includes(before.status)) {
      sendBackToDraft(id, actor, `The image was ${adding ? 'changed' : 'removed'} after ${before.status.replace('_', ' ')}. Checks must be repeated.`);
      sentBack = true;
    }
    if (correcting) addRevision(id, revisionKind, note, actor);
    const sync = syncAutoFlags(id, { now: at, actor });
    return { ok: true, article: getArticle(id), changed: true, sentBack, takenDown: sync.takenDown };
  });
}

export function deleteArticle(id) {
  const a = getArticle(id);
  if (!a) return { ok: false, problems: ['Article not found.'] };
  if (a.published_at && !a.is_demo) return { ok: false, problems: ['An article that has been published cannot be deleted. Unpublish it and record why.'] };
  q.run('DELETE FROM articles WHERE id = ?', id);
  return { ok: true };
}

/* sources */

function unreviewIfNeeded(articleId, actor, why) {
  const a = getArticle(articleId);
  if (CHECKED.includes(a.status)) sendBackToDraft(articleId, actor, why);
}

export function addSource(articleId, input, actor, { now: at } = {}) {
  const title = String(input.title || '').trim();
  const url = String(input.url || '').trim();
  const type = String(input.source_type || '');
  const problems = [];
  if (!title) problems.push('Give the source a title.');
  if (!SOURCE_TYPES[type]) problems.push('Choose a source type.');
  if (url && !/^https?:\/\/\S+$/.test(url)) problems.push('The source URL must start with http:// or https://');
  if (problems.length) return { ok: false, problems };
  return tx(() => {
    if (!getArticle(articleId)) return { ok: false, problems: ['Article not found.'] };
    q.run('INSERT INTO sources(article_id, url, title, source_type, note, created_at) VALUES(?,?,?,?,?,?)', articleId, url, title, type, String(input.note || '').trim(), now());
    logHistory(articleId, actor, 'source added', `${SOURCE_TYPES[type].label}: ${title}`);
    unreviewIfNeeded(articleId, actor, 'A source was added after checks were completed.');
    const sync = syncAutoFlags(articleId, { now: at, actor });
    return { ok: true, takenDown: sync.takenDown };
  });
}

/** Mark a source read and checked, or withdraw that. Withdrawing it after source check sends the article back to draft (fix a). */
export function setSourceChecked(articleId, sourceId, checked, actor, { now: at } = {}) {
  return tx(() => {
    const s = q.get('SELECT * FROM sources WHERE id = ? AND article_id = ?', sourceId, articleId);
    if (!s) return { ok: false, problems: ['Source not found.'] };
    const name = actorName(actor);
    q.run('UPDATE sources SET checked = ?, checked_by = ?, checked_at = ? WHERE id = ?', checked ? 1 : 0, checked ? name : null, checked ? now() : null, sourceId);
    logHistory(articleId, name, checked ? 'source checked' : 'source check withdrawn', s.title);
    if (!checked && s.checked) unreviewIfNeeded(articleId, name, 'A source check was withdrawn after checks were completed.');
    const sync = syncAutoFlags(articleId, { now: at, actor: name });
    return { ok: true, takenDown: sync.takenDown };
  });
}

export function deleteSource(articleId, sourceId, actor, { now: at } = {}) {
  return tx(() => {
    const s = q.get('SELECT * FROM sources WHERE id = ? AND article_id = ?', sourceId, articleId);
    if (!s) return { ok: false, problems: ['Source not found.'] };
    q.run('DELETE FROM sources WHERE id = ?', sourceId);
    logHistory(articleId, actor, 'source removed', s.title);
    unreviewIfNeeded(articleId, actor, 'A source was removed after checks were completed.');
    const sync = syncAutoFlags(articleId, { now: at, actor });
    return { ok: true, takenDown: sync.takenDown };
  });
}

/* ---------- the legal gate on articles ---------- */

/**
 * The register entries in force for an edition (and those for every edition, '*'), oldest first.
 * An entry with no expiry stays in force. A date-only expiry (YYYY-MM-DD) lasts to the end of that day:
 * it ends at midnight UTC after it, which is after the end of that day in Malaysia and Australia. An
 * expiry that cannot be read keeps the entry in force (fail closed).
 */
export function listActiveRestrictions(edition, at) {
  return inForce(q.all(`SELECT * FROM restrictions WHERE edition IN (?, '*') AND removed_at IS NULL ORDER BY id`, String(edition ?? '')), at);
}

/**
 * The register entries in force for every edition, oldest first. A judgment is checked against all of them
 * before anything is written from it: its edition is a label an editor picks, not where the court sits, so a
 * court order holds the judgment whatever edition it is entered under (review F13).
 */
export function listActiveRestrictionsEveryEdition(at) {
  return inForce(q.all(`SELECT * FROM restrictions WHERE removed_at IS NULL ORDER BY id`), at);
}

function inForce(rows, at) {
  const t = clock(at).getTime();
  return rows.filter((r) => {
    const v = String(r.expires_at ?? '').trim();
    if (!v) return true;
    const end = /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) + 24 * 3600 * 1000 : Date.parse(v);
    if (Number.isNaN(end)) return true;
    return end > t;
  });
}

function linkedCandidate(a) {
  if (a.candidate_id === null || a.candidate_id === undefined || a.candidate_id === '') return null;
  return q.get('SELECT * FROM candidates WHERE id = ?', a.candidate_id) || null;
}
/** The judgment source of a linked candidate. Only an article with a candidate has one (A1: SOURCE needs candidate_id). */
function linkedSource(a, candidate) {
  if (!candidate || !candidate.source_key) return null;
  return q.get('SELECT * FROM judgment_sources WHERE key = ?', candidate.source_key) || null;
}

/** The case facts the gate reads: from the linked candidate when there is one (A23), else from the article. */
function gateMeta(a, candidate) {
  if (candidate) {
    return {
      citation: candidate.citation,
      case_name: candidate.case_name,
      court: candidate.court,
      court_code: candidate.court_code,
      decision_date: candidate.decision_date,
      grounds_date: candidate.grounds_date,
      title: candidate.title,
      description: candidate.summary,
      practice_area: candidate.practice_area,
      file_numbers: asList(candidate.file_numbers),
      party_terms: [...asList(candidate.party_terms), ...asList(a.party_terms)],
      parties: candidate.parties_text,
      restriction_notice: candidate.restriction_notice,
      url: candidate.url,
    };
  }
  return { citation: a.case_ref, case_name: a.case_name, court: a.court, court_code: a.court_code, decision_date: a.decision_date, party_terms: asList(a.party_terms) };
}

/** The public surface of an article as stored now (A28). */
function articleSurface(a) {
  return publicSurface(a, getSources(a.id), getRevisions(a.id));
}

const SURFACE_LABELS = Object.fromEntries(SURFACE_FIELDS);
function fieldLabel(key, labels) {
  if (labels[key]) return labels[key];
  if (SURFACE_LABELS[key]) return SURFACE_LABELS[key];
  if (/^source:.*:title$/.test(key)) return 'Source title';
  if (/^source:.*:url$/.test(key)) return 'Source address';
  if (/^source:.*:note$/.test(key)) return 'Source note';
  if (/^revision:/.test(key)) return 'Correction or update note';
  return key;
}

/** The surface hash, with a short hash per field so a re-raised flag can say which fields changed. */
function surfaceState(surface) {
  const fields = toFields(surface);
  const f = {};
  const labels = {};
  for (const x of fields) {
    f[x.key] = hashKey(x.key, x.text).slice(0, 8);
    labels[x.key] = x.label;
  }
  return { h: surfaceHash(surface), f, labels };
}

/**
 * resolved_surface_hash holds {"h": surfaceHash, "f": {field key: short hash}} for a flag a lawyer resolved
 * (A24). A plain hash, or nothing, is read as { h } with no field detail.
 */
export function storedSurfaceHash(value) {
  const s = String(value ?? '');
  if (s.startsWith('{')) {
    try {
      const o = JSON.parse(s);
      if (o && typeof o.h === 'string') return { h: o.h, f: o.f && typeof o.f === 'object' ? o.f : null };
    } catch {
      /* fall through */
    }
  }
  return { h: s, f: null };
}

function changedFields(stored, state) {
  if (!stored.f) return 'the public text';
  const keys = new Set([...Object.keys(stored.f), ...Object.keys(state.f)]);
  const labels = [];
  for (const k of [...keys].sort()) {
    if (stored.f[k] === state.f[k]) continue;
    const label = fieldLabel(k, state.labels);
    if (!labels.includes(label)) labels.push(label);
  }
  return labels.length ? labels.join(', ') : 'the public text';
}

function gateErrorFinding(err) {
  const why = String(err && err.message ? err.message : err).slice(0, 160);
  return {
    rule_id: 'GATE_ERROR', flag_type: 'other', severity: 'block', sticky: true,
    message: `The legal gate could not run: ${why}`, evidence: '', cond_key: hashKey('GATE_ERROR', 'block', 'sync'), ai_instruction: null, basis: '',
  };
}
/** runGate never throws by design (A18); if it ever does, the article is held (fail closed). */
function safeGate(input) {
  try {
    return runGate(input);
  } catch (err) {
    return { findings: [gateErrorFinding(err)], worst: 'block' };
  }
}

/** Run the gate on an article with a public surface of our choosing: the stored one, or one test field. */
function gateArticle(a, { surface, findingsSoFar = [], at, gateApplied, restrictions, known }) {
  const candidate = linkedCandidate(a);
  return safeGate({
    edition: a.edition,
    stage: 'article',
    meta: gateMeta(a, candidate),
    text: candidate ? candidate.text : '',
    candidate,
    source: linkedSource(a, candidate),
    // published_at is set at the first publication and kept on unpublish, so it is the first publication date.
    article: { ...a, first_published_at: a.published_at },
    surface,
    restrictions: Array.isArray(restrictions) ? restrictions : listActiveRestrictions(a.edition, at),
    findingsSoFar,
    known_bodies: known === undefined ? knownBodies() : known,
    gate_applied_at: gateApplied === undefined ? gateAppliedAt() : gateApplied,
    now: clock(at),
  });
}

/**
 * What the legal gate finds on an article as it is stored now, with the same inputs syncAutoFlags uses.
 * Writes nothing. options.restrictions replaces the register entries in force, so the restrictions
 * register can show what a new entry would match before it is saved (A1 point 4).
 * Returns { findings, worst }, or null when there is no such article.
 */
export function articleGateFindings(id, { restrictions, now: at } = {}) {
  const a = getArticle(id);
  if (!a) return null;
  return gateArticle(a, { surface: articleSurface(a), at: clock(at), restrictions });
}

/** Findings at block, lawyer or redact level in one field only (a revision note or the address). */
function fieldFindings(a, key, label, text, at) {
  if (!String(text ?? '').trim()) return [];
  return gateArticle(a, { surface: [{ key, label, text }], at }).findings.filter((f) => f.field === key && needsLawyer(f.severity));
}

const NEW_NOTE_KEY = 'revision:new:note';
/** A correction or update note is gated before it is saved (A28). Returns problems, or []. */
function revisionNoteProblems(article, note, at) {
  const found = fieldFindings(article, NEW_NOTE_KEY, 'Correction or update note', note, at);
  const messages = [...new Set(found.map((f) => f.message))];
  return messages.map((m) => `The correction or update note cannot be saved as written. ${m}`);
}

/** The block, lawyer or redact findings this address would trip (a party's name, for example), as messages. */
function slugFindings(a, slug, at) {
  return [...new Set(fieldFindings(a, 'slug', 'Web address', String(slug).replace(/[-_]+/g, ' '), at).map((f) => f.message))];
}

const CLEARED_NOTE = 'No longer detected in the text; a lawyer confirms.';
const KNOWN_BODIES_NOTE = 'No longer detected because of the known bodies setting, not the text; a lawyer confirms.';
const baseKey = (k) => String(k ?? '').split('~')[0];
const flagKey = (flagType, ruleId, condKey) => `${flagType}\u001f${ruleId}\u001f${condKey}`;
const isCand = (f) => String(f.rule_id ?? '').startsWith('cand:');

/** Sticky by its rule (DECISIONS 1). The workflow flags are not; an unknown rule counts as sticky (fail closed). */
function stickyRule(ruleId) {
  if (isWorkflowRule(ruleId)) return false;
  const rule = ruleById(ruleId);
  return rule ? Boolean(rule.sticky) : true;
}
/** Kept, not deleted, when its condition goes: register_match always, and sticky rules at block, lawyer or redact. */
const keptWhenGone = (f) => f.flag_type === 'register_match' || (stickyRule(f.rule_id) && needsLawyer(f.severity));

/**
 * Work out what a sync would change, without writing anything. `flags` are the article's flag rows.
 * Returns { inserts, refresh, clear, remove, state, findings }.
 */
function planSync(a, flags, { at, gateApplied }) {
  const surface = articleSurface(a);
  const state = surfaceState(surface);
  // What the gate already knows about the case: every flag except the open automatic ones this run recomputes.
  const prior = flags
    .filter((f) => !(f.auto && !f.resolved && !isCand(f) && !keptWhenGone(f)))
    .map((f) => ({ rule_id: f.rule_id, flag_type: f.flag_type, severity: f.severity }));
  const res = gateArticle(a, { surface, findingsSoFar: prior, at, gateApplied });
  const wanted = [
    ...requiredAutoFlags(a, getSources(a.id)),
    ...res.findings.map((f) => ({ ...f, severity: SEVERITIES[f.severity] ? f.severity : 'block' })),
  ];

  const auto = flags.filter((f) => f.auto);
  const taken = new Set(auto.map((f) => flagKey(f.flag_type, f.rule_id, f.cond_key)));
  const matched = new Set();
  const plan = { inserts: [], refresh: [], clear: [], remove: [], state, findings: res.findings };
  const seen = new Set();

  for (const w of wanted) {
    const wk = flagKey(w.flag_type, w.rule_id, w.cond_key);
    if (seen.has(wk)) continue;
    seen.add(wk);
    const rows = auto.filter((f) => f.flag_type === w.flag_type && f.rule_id === w.rule_id && baseKey(f.cond_key) === w.cond_key);
    for (const r of rows) matched.add(r.id);
    const open = rows.find((r) => !r.resolved);
    if (open) {
      plan.refresh.push({ row: open, w });
      continue;
    }
    if (rows.length) {
      // A warn resolution stands. A lawyer's resolution stands only while the public surface is the one they saw (A24).
      const lawyerRows = rows.filter((r) => needsLawyer(r.severity));
      if (!lawyerRows.length) continue;
      if (lawyerRows.some((r) => storedSurfaceHash(r.resolved_surface_hash).h === state.h)) continue;
      const latest = lawyerRows.reduce((x, y) => (String(y.resolved_at ?? '') > String(x.resolved_at ?? '') || (y.resolved_at === x.resolved_at && y.id > x.id) ? y : x));
      let key = `${w.cond_key}~${state.h}`;
      for (let n = 2; taken.has(flagKey(w.flag_type, w.rule_id, key)); n++) key = `${w.cond_key}~${state.h}~${n}`;
      taken.add(flagKey(w.flag_type, w.rule_id, key));
      const fields = changedFields(storedSurfaceHash(latest.resolved_surface_hash), state);
      plan.inserts.push({ w, cond_key: key, message: `Changed since a lawyer cleared it on ${longDate(latest.resolved_at)}: ${fields}. ${w.message}` });
      continue;
    }
    taken.add(wk);
    plan.inserts.push({ w, cond_key: w.cond_key, message: w.message });
  }

  // A24 for the findings from the judgment (review F16). A cand: check stands for as long as the judgment it came
  // from, which a sync does not read again, so its condition still holds. A lawyer's clearance of one stands only
  // while the public surface is the one they saw; after a change it is asked again, with the same rule and severity.
  const candGroups = new Map();
  for (const f of auto) {
    if (!isCand(f) || !needsLawyer(f.severity)) continue;
    const k = flagKey(f.flag_type, f.rule_id, baseKey(f.cond_key));
    if (!candGroups.has(k)) candGroups.set(k, []);
    candGroups.get(k).push(f);
  }
  for (const rows of candGroups.values()) {
    if (rows.some((r) => !r.resolved)) continue;
    if (rows.some((r) => storedSurfaceHash(r.resolved_surface_hash).h === state.h)) continue;
    const latest = rows.reduce((x, y) => (String(y.resolved_at ?? '') > String(x.resolved_at ?? '') || (y.resolved_at === x.resolved_at && y.id > x.id) ? y : x));
    const first = rows.find((r) => !String(r.cond_key ?? '').includes('~')) || latest;
    const base = baseKey(first.cond_key);
    let key = `${base}~${state.h}`;
    for (let n = 2; taken.has(flagKey(first.flag_type, first.rule_id, key)); n++) key = `${base}~${state.h}~${n}`;
    taken.add(flagKey(first.flag_type, first.rule_id, key));
    const fields = changedFields(storedSurfaceHash(latest.resolved_surface_hash), state);
    const w = { flag_type: first.flag_type, rule_id: first.rule_id, severity: SEVERITIES[latest.severity] ? latest.severity : 'block', evidence: first.evidence, message: first.note };
    plan.inserts.push({ w, cond_key: key, message: `Changed since a lawyer cleared it on ${longDate(latest.resolved_at)}: ${fields}. ${String(first.note ?? '').trim()}`.trim() });
  }

  for (const f of auto) {
    if (matched.has(f.id) || isCand(f) || f.resolved) continue;
    if (keptWhenGone(f)) {
      if (!f.cleared_at) plan.clear.push(f);
      continue;
    }
    plan.remove.push(f);
  }

  // Review F19: a check that needs a lawyer goes, unresolved, only when the text stops tripping it (DECISIONS 1).
  // The known bodies setting is not the text: a check that the gate still finds without it stays open for a lawyer.
  const lawyerRemovals = plan.remove.filter((f) => needsLawyer(f.severity));
  if (lawyerRemovals.length && String(knownBodies()).trim()) {
    const without = gateArticle(a, { surface, findingsSoFar: prior, at, gateApplied, known: '' });
    const failed = without.findings.some((f) => f.rule_id === 'GATE_ERROR');
    const still = new Set(without.findings.map((f) => flagKey(f.flag_type, f.rule_id, f.cond_key)));
    for (const f of lawyerRemovals) {
      if (!failed && !still.has(flagKey(f.flag_type, f.rule_id, baseKey(f.cond_key)))) continue;
      plan.remove = plan.remove.filter((x) => x !== f);
      if (!f.cleared_at) plan.clear.push({ ...f, clearNote: KNOWN_BODIES_NOTE });
    }
  }
  return plan;
}

function applyPlan(a, plan, { at, actor }) {
  const t = iso(at);
  const inserted = [];
  for (const ins of plan.inserts) {
    const w = ins.w;
    const res = q.run(
      `INSERT OR IGNORE INTO flags(article_id, flag_type, note, auto, created_at, severity, rule_id, evidence, cond_key) VALUES(?,?,?,1,?,?,?,?,?)`,
      a.id, w.flag_type, ins.message, t, w.severity, w.rule_id, String(w.evidence ?? '').slice(0, 200), ins.cond_key,
    );
    if (Number(res.changes) > 0) {
      inserted.push({ id: Number(res.lastInsertRowid), flag_type: w.flag_type, rule_id: w.rule_id, severity: w.severity, message: ins.message, cond_key: ins.cond_key });
    }
  }
  for (const { row, w } of plan.refresh) {
    const reRaised = String(row.cond_key).includes('~');
    const note = reRaised ? String(row.note).replace(` ${CLEARED_NOTE}`, '').replace(` ${KNOWN_BODIES_NOTE}`, '') : w.message;
    const evidence = String(w.evidence ?? '').slice(0, 200);
    if (note !== row.note || evidence !== row.evidence || row.cleared_at) {
      q.run('UPDATE flags SET note = ?, evidence = ?, cleared_at = NULL WHERE id = ? AND resolved = 0', note, evidence, row.id);
    }
  }
  for (const f of plan.clear) {
    const why = f.clearNote || CLEARED_NOTE;
    const note = String(f.note).includes(why) ? f.note : `${f.note} ${why}`.trim();
    q.run('UPDATE flags SET cleared_at = ?, note = ? WHERE id = ? AND resolved = 0', t, note, f.id);
  }
  for (const f of plan.remove) q.run('DELETE FROM flags WHERE id = ? AND auto = 1 AND resolved = 0', f.id);

  let takenDown = false;
  if (LIVE.includes(a.status)) {
    const serious = inserted.filter((f) => needsLawyer(f.severity));
    // Also a safety net: a live article must never carry an open flag that needs a lawyer.
    const open = serious.length ? serious : getFlags(a.id).filter((f) => !f.resolved && needsLawyer(f.severity)).map((f) => ({ message: f.note }));
    if (open.length) {
      const who = actorName(actor);
      const messages = [...new Set(open.map((f) => f.message))].join(' ').slice(0, 1200);
      takenDown = takeDownInTx(a.id, GATE_ACTOR, `Taken down by the legal gate: ${messages}${who && who !== GATE_ACTOR ? ` Triggered by ${who}.` : ''}`);
    }
  }
  return { inserted, takenDown };
}

/**
 * Keep an article's automatic flags in step with the legal gate and the workflow rules (A3, A4, A15, A21, A24).
 *  - Runs the gate on the public surface, with the case facts from the linked candidate when there is one,
 *    the active register entries for the article's edition, and the candidate's judgment source.
 *  - Inserts missing flags with INSERT OR IGNORE on the partial unique index.
 *  - Never deletes or rewords cand: flags. Keeps register_match flags and unresolved sticky block, lawyer and redact
 *    flags whose condition has gone (cleared_at and a note: a lawyer confirms). Also keeps an unresolved block,
 *    lawyer or redact flag that the gate still finds with the known bodies setting left out (review F19). Deletes
 *    the rest.
 *  - Re-raises a flag a lawyer resolved when the public surface has changed since, cand: flags included (review F16).
 *  - Takes a published or scheduled article down when it inserts a block, lawyer or redact flag.
 * Runs in one transaction (re-entrant). Returns { inserted: [{ id, flag_type, rule_id, severity, message }], takenDown }.
 */
export function syncAutoFlags(articleId, { now: at, actor } = {}) {
  return tx(() => {
    backfillAutoFlagKeys({ now: at });
    const a = getArticle(articleId);
    if (!a) return { inserted: [], takenDown: false };
    const when = clock(at);
    const plan = planSync(a, getFlags(articleId), { at: when });
    return applyPlan(a, plan, { at: when, actor });
  });
}

/**
 * Take a published or scheduled article down to reviewed: approval and schedule cleared, a history line,
 * and its social drafts unreviewed. Call it inside a transaction (it opens one if there is none).
 * Returns true when it took the article down.
 */
export function takeDownInTx(id, actor, reason) {
  return tx(() => {
    const res = q.run(`UPDATE articles SET status = 'reviewed', approved_by = NULL, approved_at = NULL, scheduled_for = NULL WHERE id = ? AND status IN ('published', 'scheduled')`, id);
    if (!Number(res.changes)) return false;
    logHistory(id, actorName(actor) || GATE_ACTOR, 'taken down', String(reason ?? ''));
    unreviewSocial(id);
    return true;
  });
}

/**
 * Take a published or scheduled article down by hand. Any signed-in user may do this; a reason is required.
 * It also raises a warn-level check carrying the reason, so the article cannot go back up until someone
 * has looked at why it came down.
 */
export function takeDown(id, actor, reason, { now: at } = {}) {
  const why = String(reason ?? '').trim();
  if (!why) return { ok: false, problems: ['Say why this article is being taken down.'] };
  return tx(() => {
    const a = getArticle(id);
    if (!a) return { ok: false, problems: ['Article not found.'] };
    if (!LIVE.includes(a.status)) return { ok: false, problems: ['Only a published or scheduled article can be taken down.'] };
    const name = actorName(actor) || 'A user';
    takeDownInTx(id, name, `Taken down by ${name}: ${why}`);
    q.run(`INSERT INTO flags(article_id, flag_type, note, auto, created_at, severity) VALUES(?, 'other', ?, 0, ?, ?)`, id, `Taken down by ${name}: ${why}`, iso(at), manualSeverity('other', 'warn'));
    return { ok: true, article: getArticle(id) };
  });
}

/* flags */

/**
 * Raise a check by hand (or for a complaint, or the engine). Manual flags are auto = 0, so a sync never
 * deletes them (A5). The severity is raised to the floor for the type, and a missing or unknown choice
 * becomes lawyer (A37).
 *  - On a published article, a block, lawyer or redact check takes it down at once.
 *  - On a reviewed or scheduled article, any check sends it back to source checked.
 * Returns { ok, flag_id, severity, takenDown }.
 */
export function addFlag(articleId, type, note, actor, { severity, evidence = '', now: at } = {}) {
  if (!FLAG_TYPES[type]) return { ok: false, problems: ['Choose a type of check.'] };
  return tx(() => {
    const a = getArticle(articleId);
    if (!a) return { ok: false, problems: ['Article not found.'] };
    const sev = manualSeverity(type, severity);
    const res = q.run(
      'INSERT INTO flags(article_id, flag_type, note, auto, created_at, severity, evidence) VALUES(?,?,?,0,?,?,?)',
      articleId, type, String(note || '').trim(), iso(at), sev, String(evidence ?? '').slice(0, 200),
    );
    const flagId = Number(res.lastInsertRowid);
    logHistory(articleId, actor, 'check raised', `${FLAG_TYPES[type]}. ${SEVERITIES[sev].label}.`);
    let takenDown = false;
    if (a.status === 'published' && needsLawyer(sev)) {
      takenDown = takeDownInTx(articleId, actor, `Taken down: a check that needs a lawyer was raised: ${FLAG_TYPES[type]}.`);
    } else if (['reviewed', 'scheduled'].includes(a.status)) {
      q.run(`UPDATE articles SET status = 'source_checked', scheduled_for = NULL, reviewed_by = NULL, reviewed_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?`, articleId);
      logHistory(articleId, actor, 'returned to source checked', 'A new check was raised after review.');
    }
    const sync = syncAutoFlags(articleId, { now: at, actor });
    return { ok: true, flag_id: flagId, severity: sev, takenDown: takenDown || sync.takenDown };
  });
}

/**
 * Resolve a check. A block, lawyer or redact check (or one of unknown severity) needs an active lawyer,
 * read afresh from the database; pass the session user (a name is accepted when one account has it).
 * For those checks the public surface the lawyer saw is stored, so a later change asks again (A24).
 */
export function resolveFlag(articleId, flagId, note, actor, { now: at } = {}) {
  const text = String(note || '').trim();
  if (!text) return { ok: false, problems: ['Say how this check was resolved.'] };
  return tx(() => {
    const f = q.get('SELECT * FROM flags WHERE id = ? AND article_id = ?', flagId, articleId);
    if (!f) return { ok: false, problems: ['Check not found.'] };
    if (f.resolved) return { ok: false, problems: ['This check is already resolved.'] };
    const lawyerOnly = needsLawyer(f.severity);
    const user = actorUser(actor);
    if (lawyerOnly && !isLawyer(user)) return { ok: false, forbidden: true, problems: ['Only a lawyer can resolve this check.'] };
    const name = user ? user.name : actorName(actor);
    let stored = '';
    if (lawyerOnly) {
      const state = surfaceState(articleSurface(getArticle(articleId)));
      stored = JSON.stringify({ h: state.h, f: state.f });
    }
    q.run(
      'UPDATE flags SET resolved = 1, resolution_note = ?, resolved_by = ?, resolved_by_user_id = ?, resolved_at = ?, resolved_surface_hash = ? WHERE id = ? AND resolved = 0',
      text, name, user ? user.id : null, iso(at), stored, flagId,
    );
    logHistory(articleId, name, 'check resolved', `${FLAG_TYPES[f.flag_type] || f.flag_type}: ${text}${lawyerOnly ? ' [Resolved by a lawyer.]' : ''}`);
    return { ok: true };
  });
}

/* the legacy automatic flags (A3 point 4) */

/**
 * The rule_id and cond_key each pre-gate automatic flag of an article should have: what requiredAutoFlags
 * computes for the article now, so a resolved row still matches and stays resolved. A row whose type is no
 * longer wanted, a duplicate, or one whose key is already taken gets 'legacy-<id>'.
 */
function legacyAssignments(article, rows, autoRows) {
  const wanted = new Map(requiredAutoFlags(article, getSources(article.id)).map((w) => [w.flag_type, w]));
  const taken = new Set(autoRows.filter((f) => f.rule_id).map((f) => flagKey(f.flag_type, f.rule_id, f.cond_key)));
  const out = [];
  for (const r of rows) {
    const ruleId = WORKFLOW_RULES[r.flag_type] || 'LEGACY';
    const w = wanted.get(r.flag_type);
    let condKey = `legacy-${r.id}`;
    if (w && !String(r.cond_key ?? '').startsWith('legacy-') && !taken.has(flagKey(r.flag_type, ruleId, w.cond_key))) condKey = w.cond_key;
    taken.add(flagKey(r.flag_type, ruleId, condKey));
    out.push({ id: r.id, rule_id: ruleId, cond_key: condKey });
  }
  return out;
}

/**
 * Give every automatic flag kept from before the gate (rule_id '') its rule_id and cond_key. Runs once,
 * guarded by the setting auto_flag_keys_at; syncAutoFlags and bootGateCheck call it. Resolved rows stay resolved.
 */
export function backfillAutoFlagKeys({ now: at } = {}) {
  if (getSetting(AUTO_FLAG_KEYS_SETTING)) return { ran: false, updated: 0 };
  return tx(() => {
    if (getSetting(AUTO_FLAG_KEYS_SETTING)) return { ran: false, updated: 0 };
    const rows = q.all(`SELECT * FROM flags WHERE auto = 1 AND rule_id = '' ORDER BY article_id, id`);
    let updated = 0;
    const byArticle = new Map();
    for (const r of rows) byArticle.set(r.article_id, [...(byArticle.get(r.article_id) || []), r]);
    for (const [articleId, list] of byArticle) {
      const a = getArticle(articleId);
      if (!a) continue;
      const autoRows = q.all('SELECT * FROM flags WHERE article_id = ? AND auto = 1', articleId);
      for (const x of legacyAssignments(a, list, autoRows)) {
        q.run(`UPDATE flags SET rule_id = ?, cond_key = ? WHERE id = ? AND rule_id = ''`, x.rule_id, x.cond_key, x.id);
        updated++;
      }
    }
    setSetting(AUTO_FLAG_KEYS_SETTING, iso(at));
    return { ran: true, updated };
  });
}

/** The backfill as it would apply, in memory only (for the dry run). */
function withBackfill(a, flags) {
  const legacy = flags.filter((f) => f.auto && f.rule_id === '').sort((x, y) => x.id - y.id);
  if (!legacy.length) return flags;
  const assigned = new Map(legacyAssignments(a, legacy, flags.filter((f) => f.auto)).map((x) => [x.id, x]));
  return flags.map((f) => (assigned.has(f.id) ? { ...f, ...assigned.get(f.id) } : f));
}

/* the first application, re-gating and the dry run (A1, A39, DECISIONS 8) */

/**
 * Re-gate every published and scheduled article of an edition, each in its own transaction. Does nothing
 * until gate_applied_at exists. Returns { ran, edition, checked, takenDown: [ids], errors: [{ id, message }] }.
 */
export function regateLive(edition, { now: at, actor = GATE_ACTOR } = {}) {
  if (!gateAppliedAt()) return { ran: false, reason: 'The legal gate has not been applied to existing articles yet.', edition, checked: 0, takenDown: [], errors: [] };
  const when = clock(at);
  const ids = q.all(`SELECT id FROM articles WHERE edition = ? AND status IN ('published', 'scheduled') ORDER BY id`, String(edition ?? '')).map((r) => r.id);
  const takenDown = [];
  const errors = [];
  for (const id of ids) {
    try {
      if (tx(() => syncAutoFlags(id, { now: when, actor })).takenDown) takenDown.push(id);
    } catch (err) {
      errors.push({ id, message: String(err && err.message ? err.message : err) });
    }
  }
  return { ran: true, edition, checked: ids.length, takenDown, errors };
}

/** regateLive for every edition that has published or scheduled articles. */
export function regateAllLive({ now: at, actor = GATE_ACTOR } = {}) {
  if (!gateAppliedAt()) return { ran: false, reason: 'The legal gate has not been applied to existing articles yet.', checked: 0, takenDown: [], errors: [], editions: [] };
  const editions = q.all(`SELECT DISTINCT edition FROM articles WHERE status IN ('published', 'scheduled') ORDER BY edition`).map((r) => r.edition);
  const out = { ran: true, checked: 0, takenDown: [], errors: [], editions };
  for (const ed of editions) {
    const r = regateLive(ed, { now: at, actor });
    out.checked += r.checked;
    out.takenDown.push(...r.takenDown);
    out.errors.push(...r.errors);
  }
  return out;
}

/**
 * At boot: when the rules have changed since the live articles were last gated (rulesHash against
 * gate_rules_hash), re-gate them all, then store the new hash (A39). Only after gate_applied_at exists.
 * The hash is stored only when every article was re-gated without an error, so a failure is tried again.
 */
export function bootGateCheck({ now: at } = {}) {
  backfillAutoFlagKeys({ now: at });
  if (!gateAppliedAt()) return { ran: false, reason: 'The legal gate has not been applied to existing articles yet.' };
  const h = rulesHash();
  if (getSetting(RULES_HASH_SETTING) === h) return { ran: false, reason: 'The rules have not changed.', rulesHash: h };
  const res = regateAllLive({ now: at, actor: GATE_ACTOR });
  if (!res.errors.length) setSetting(RULES_HASH_SETTING, h);
  return { ...res, rulesHash: h };
}

/**
 * The dry run: what the legal gate would raise on every article, and which live ones would come down.
 * Writes nothing. Before the first application it shows what applying now would do (gate_applied_at = now).
 */
export function gateReport({ now: at } = {}) {
  const when = clock(at);
  const applied = gateAppliedAt();
  const gateApplied = applied || when.toISOString();
  const backfilled = Boolean(getSetting(AUTO_FLAG_KEYS_SETTING));
  const articles = [];
  for (const a of q.all('SELECT * FROM articles ORDER BY id')) {
    let flags = getFlags(a.id);
    if (!backfilled) flags = withBackfill(a, flags);
    const plan = planSync(a, flags, { at: when, gateApplied });
    const live = LIVE.includes(a.status);
    const wouldRaise = plan.inserts.map((x) => ({ rule_id: x.w.rule_id, flag_type: x.w.flag_type, severity: x.w.severity, message: x.message, evidence: x.w.evidence || '' }));
    const openLawyer = flags.some((f) => !f.resolved && needsLawyer(f.severity));
    const neverChecked =
      a.status === 'published' && a.kind === 'court_update' && (a.candidate_id === null || a.candidate_id === undefined) &&
      Boolean(a.published_at) && new Date(a.published_at).getTime() < new Date(gateApplied).getTime();
    articles.push({
      id: a.id, title: a.title, slug: a.slug, status: a.status, edition: a.edition, kind: a.kind, live,
      wouldRaise, wouldComeDown: live && (wouldRaise.some((f) => needsLawyer(f.severity)) || openLawyer), neverChecked,
    });
  }
  return {
    articles,
    comeDown: articles.filter((x) => x.wouldComeDown),
    neverChecked: articles.filter((x) => x.neverChecked),
    rulesHash: rulesHash(),
    gate_applied_at: applied,
    checked_as_of: gateApplied,
  };
}

/**
 * The owner action "Apply the legal gate to existing articles" (A1, DECISIONS 8): sets gate_applied_at (once;
 * it never moves forward), syncs every article in one transaction and stores the rules hash.
 * Returns { ok, applied_at, checked, takenDown: [ids], raised } or { ok: false, forbidden: true, problems }.
 */
export function applyGateToExisting(actor, { now: at } = {}) {
  const when = clock(at);
  return tx(() => {
    const user = actorUser(actor);
    if (!isOwner(user)) return { ok: false, forbidden: true, problems: ['Only an owner can apply the legal gate to existing articles.'] };
    backfillAutoFlagKeys({ now: when });
    let applied = gateAppliedAt();
    if (!applied) {
      applied = when.toISOString();
      setSetting(GATE_APPLIED_SETTING, applied);
    }
    const ids = q.all('SELECT id FROM articles ORDER BY id').map((r) => r.id);
    const takenDown = [];
    let raised = 0;
    for (const id of ids) {
      const r = syncAutoFlags(id, { now: when, actor: user.name });
      raised += r.inserted.length;
      if (r.takenDown) takenDown.push(id);
    }
    setSetting(RULES_HASH_SETTING, rulesHash());
    return { ok: true, applied_at: applied, checked: ids.length, takenDown, raised };
  });
}

/* workflow */

/**
 * Before the first publication, the address follows the final headline (A28, DECISIONS 9), but only when the
 * new address passes NAME_IN_DRAFT (and every other block, lawyer or redact rule on that field). It is reset
 * when it is still a draft-xxxxxx placeholder, or when the current address itself is held. An address the
 * editor chose that is not held is kept.
 */
function planSlug(a, at) {
  if (!String(a.title ?? '').trim()) return { ok: true, slug: null }; // no headline yet: checkTransition refuses the move
  const placeholder = isPlaceholderSlug(a.slug);
  const held = placeholder ? [] : slugFindings(a, a.slug, at);
  if (!placeholder && !held.length) return { ok: true, slug: null };
  const want = uniqueSlug(slugify(a.title), a.id);
  const wantHeld = want === a.slug ? held : slugFindings(a, want, at);
  if (want !== a.slug && !wantHeld.length) return { ok: true, slug: want };
  const why = wantHeld.length ? wantHeld.join(' ') : held.join(' ');
  return { ok: false, problems: [`The web address made from the headline cannot be used. ${why} Change the headline first.`] };
}

/**
 * Write the address planSlug chose (review F18). The new address is the headline the lawyer read, made into an
 * address, and the legal gate has passed it, so a lawyer's clearance given on exactly the public text as it
 * stood is carried over to the new address instead of being asked again. Returns an undo for a move that then
 * fails, so a refused move leaves the address and the clearances as they were.
 */
function writeSlug(a, slug) {
  const before = surfaceState(articleSurface(a));
  q.run('UPDATE articles SET slug = ? WHERE id = ?', slug, a.id);
  const after = surfaceState(articleSurface(getArticle(a.id)));
  const carried = [];
  for (const f of getFlags(a.id)) {
    if (!f.resolved || !needsLawyer(f.severity)) continue;
    if (storedSurfaceHash(f.resolved_surface_hash).h !== before.h) continue;
    carried.push([f.id, f.resolved_surface_hash]);
    q.run('UPDATE flags SET resolved_surface_hash = ? WHERE id = ?', JSON.stringify({ h: after.h, f: after.f }), f.id);
  }
  return () => {
    q.run('UPDATE articles SET slug = ? WHERE id = ?', a.slug, a.id);
    for (const [id, stored] of carried) q.run('UPDATE flags SET resolved_surface_hash = ? WHERE id = ?', stored, id);
  };
}

export function transitionArticle(id, to, input = {}, actor, { now: at } = {}) {
  return tx(() => {
    let a = getArticle(id);
    if (!a) return { ok: false, problems: ['Article not found.'] };
    const forward = to === 'scheduled' || to === 'published';
    let slug = null;
    if (forward) {
      const ed = editionProblem(a, config.siteEdition);
      if (ed) return { ok: false, problems: [ed] };
      if (!a.published_at) {
        const s = planSlug(a, at);
        if (!s.ok) return s;
        slug = s.slug;
      }
    }
    const takenDownBy = (sync) => {
      const why = [...new Set(sync.inserted.filter((f) => needsLawyer(f.severity)).map((f) => f.message))].join(' ');
      return { ok: false, takenDown: true, article: getArticle(id), problems: [`Taken down by the legal gate: ${why || 'a check that needs a lawyer is open.'}`] };
    };
    const check = (row) => checkTransition(row, getSources(id), getFlags(id), to, { ...input, siteEdition: config.siteEdition, now: input.now ?? (at ? clock(at) : undefined) });
    // The gate and the move are checked on the address as it is; the new address is written only when they pass.
    const sync = syncAutoFlags(id, { now: at, actor });
    a = getArticle(id);
    if (sync.takenDown) return takenDownBy(sync);
    let res = check(a);
    if (!res.ok) return res;
    if (slug) {
      const undo = writeSlug(a, slug);
      // The gate reads the whole public text again with the new address; if anything is raised, the move fails
      // and the address goes back to what it was (a takedown stays).
      const again = syncAutoFlags(id, { now: at, actor });
      a = getArticle(id);
      res = again.takenDown ? takenDownBy(again) : check(a);
      if (!res.ok) {
        undo();
        return { ...res, article: getArticle(id) };
      }
      logHistory(id, actor, 'address set', `The web address was set from the headline: /${slug}`);
    }
    const t = now();
    const name = actorName(actor);
    const note = String(input.note || '').trim();
    if (to === 'draft') {
      q.run(
        `UPDATE articles SET status = 'draft', scheduled_for = NULL, source_checked_by = NULL, source_checked_at = NULL,
         reviewed_by = NULL, reviewed_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?`,
        id,
      );
      unreviewSocial(id);
    } else if (to === 'source_checked') {
      q.run(`UPDATE articles SET status = 'source_checked', source_checked_by = ?, source_checked_at = ? WHERE id = ?`, name, t, id);
    } else if (to === 'reviewed' && a.status === 'source_checked') {
      q.run(`UPDATE articles SET status = 'reviewed', reviewed_by = ?, reviewed_at = ? WHERE id = ?`, name, t, id);
    } else if (to === 'reviewed') {
      // Unpublish or unschedule. Approval is withdrawn; the review record stays.
      q.run(`UPDATE articles SET status = 'reviewed', scheduled_for = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?`, id);
      unreviewSocial(id);
    } else if (to === 'scheduled') {
      q.run(`UPDATE articles SET status = 'scheduled', scheduled_for = ?, approved_by = ?, approved_at = ? WHERE id = ?`, new Date(input.scheduledFor).toISOString(), name, t, id);
    } else if (to === 'published') {
      const approver = a.status === 'reviewed' ? name : a.approved_by;
      const approvedAt = a.status === 'reviewed' ? t : a.approved_at;
      q.run(
        `UPDATE articles SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ?, scheduled_for = NULL, approved_by = ?, approved_at = ? WHERE id = ?`,
        t, t, approver, approvedAt, id,
      );
    }
    const sameAuthor = to === 'reviewed' && a.status === 'source_checked' && a.source_checked_by === name;
    logHistory(id, name, `moved to ${to.replace('_', ' ')}`, note + (sameAuthor ? ' [Source check and review were done by the same person.]' : ''));
    return { ok: true, article: getArticle(id) };
  });
}

/**
 * Publish scheduled articles of this site's edition whose time has come. Approval was given by a named
 * person when they were scheduled. Each article is re-gated in its own transaction first (A16): one the gate
 * takes down, or that has any open check, is moved once to reviewed (approval and schedule cleared) and
 * counted in skipped, so it is never published on an approval given before the finding.
 * Returns { published, skipped }.
 */
export function publishDue(at = new Date(), { actor = 'scheduler' } = {}) {
  const when = clock(at);
  const ids = q
    .all(`SELECT id FROM articles WHERE status = 'scheduled' AND scheduled_for <= ? AND approved_by IS NOT NULL AND edition = ? ORDER BY scheduled_for, id`, when.toISOString(), String(config.siteEdition ?? ''))
    .map((r) => r.id);
  let published = 0;
  let skipped = 0;
  for (const id of ids) {
    try {
      const outcome = tx(() => {
        const before = getArticle(id);
        if (!before || before.status !== 'scheduled' || !before.approved_by) return 'gone';
        const sync = syncAutoFlags(id, { now: when, actor: GATE_ACTOR });
        if (sync.takenDown) return 'skipped';
        const a = getArticle(id);
        const ed = editionProblem(a, config.siteEdition);
        const open = getFlags(id).filter((f) => !f.resolved);
        if (ed || open.length) {
          const what = ed || open.map((f) => FLAG_TYPES[f.flag_type] || f.flag_type).join(', ');
          q.run(`UPDATE articles SET status = 'reviewed', scheduled_for = NULL, approved_by = NULL, approved_at = NULL WHERE id = ? AND status = 'scheduled'`, id);
          logHistory(id, actor, 'moved to reviewed', `Not published at the scheduled time: ${what}`);
          unreviewSocial(id);
          return 'skipped';
        }
        const t = now();
        q.run(`UPDATE articles SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ?, scheduled_for = NULL WHERE id = ?`, t, t, id);
        logHistory(id, actor, 'moved to published', `Published at the scheduled time. Approved by ${a.approved_by} on ${a.approved_at}.`);
        return 'published';
      });
      if (outcome === 'published') published++;
      else if (outcome === 'skipped') skipped++;
    } catch (err) {
      skipped++;
      console.error(`publishDue: article ${id} was not published: ${err && err.message ? err.message : err}`);
    }
  }
  return { published, skipped };
}

/**
 * Give an article that was taken down a new address (A28, DECISIONS 9). Lawyer only. The old address goes to
 * slug_gone and answers 410 for good. The new address comes from options.slug or the headline, and must pass
 * NAME_IN_DRAFT. Returns { ok, article, slug, gone } or { ok: false, problems } (forbidden: true for a non-lawyer).
 */
export function reslugArticle(id, actor, { slug, now: at } = {}) {
  return tx(() => {
    const user = actorUser(actor);
    if (!isLawyer(user)) return { ok: false, forbidden: true, problems: ['Only a lawyer can give a taken-down article a new address.'] };
    const a = getArticle(id);
    if (!a) return { ok: false, problems: ['Article not found.'] };
    if (!a.published_at || LIVE.includes(a.status)) return { ok: false, problems: ['Only an article that was published and then taken down can be given a new address.'] };
    const next = uniqueSlug(slugify(String(slug ?? '').trim() || a.title), id);
    if (next === a.slug) return { ok: false, problems: ['The new address is the same as the old one.'] };
    const held = slugFindings(a, next, at);
    if (held.length) return { ok: false, problems: [`The new address cannot be used. ${held.join(' ')} Choose another.`] };
    q.run('INSERT OR IGNORE INTO slug_gone(slug, article_id, gone_at) VALUES(?,?,?)', a.slug, id, iso(at));
    q.run('UPDATE articles SET slug = ? WHERE id = ?', next, id);
    logHistory(id, user.name, 'address changed', `The old address /${a.slug} now says the page has been removed. The new address is /${next}.`);
    syncAutoFlags(id, { now: at, actor: user.name });
    return { ok: true, article: getArticle(id), slug: next, gone: a.slug };
  });
}

/* public queries: this site's edition only (A39) */

const SITE = () => String(config.siteEdition ?? '');
/** Each use adds one placeholder, bound to SITE(). */
const visible = (t = '') => `${t}status = 'published' AND ${t}published_at IS NOT NULL AND ${t}edition = ? ${config.demoMode ? '' : `AND ${t}is_demo = 0`}`;

/**
 * "Can they do that?" series number: the explainer's place in publication order among visible explainers.
 * It does not change when later explainers are published. Binds one SITE() parameter, which comes first.
 */
const SERIES_NO = () => `CASE WHEN a.kind = 'explainer' THEN (SELECT COUNT(*) FROM articles b WHERE b.kind = 'explainer' AND ${visible('b.')}
  AND (b.published_at < a.published_at OR (b.published_at = a.published_at AND b.id <= a.id))) END AS series_no`;

export function publicArticles({ kind, topic, limit = 20, offset = 0, exceptId = 0 } = {}) {
  const where = [visible('a.')];
  const p = [];
  if (kind) { where.push('a.kind = ?'); p.push(kind); }
  if (topic) { where.push('a.topic = ?'); p.push(topic); }
  if (exceptId) { where.push('a.id != ?'); p.push(exceptId); }
  return q.all(
    `SELECT a.*, ${SERIES_NO()} FROM articles a WHERE ${where.join(' AND ')} ORDER BY a.published_at DESC, a.id DESC LIMIT ? OFFSET ?`,
    SITE(), SITE(), ...p, limit, offset,
  );
}
/** True when a /media/ path is the photograph of an article readers can see on this site now (review F20). */
export function mediaIsPublic(mediaPath) {
  const p = String(mediaPath ?? '');
  if (!p.startsWith('/media/')) return false;
  return Boolean(q.get(`SELECT 1 AS x FROM articles WHERE ${visible()} AND image_path = ? LIMIT 1`, SITE(), p));
}

export function publicArticleBySlug(kind, slug) {
  return q.get(`SELECT a.*, ${SERIES_NO()} FROM articles a WHERE ${visible('a.')} AND a.kind = ? AND a.slug = ?`, SITE(), SITE(), kind, slug);
}
export function populatedTopics() {
  const found = new Set(q.all(`SELECT DISTINCT topic FROM articles WHERE ${visible()} AND topic != ''`, SITE()).map((r) => r.topic));
  return TOPICS.map((t) => t.slug).filter((slug) => found.has(slug));
}
export function publicRevisions({ limit = 50 } = {}) {
  return q.all(
    `SELECT r.*, a.title, a.slug, a.kind FROM revisions r JOIN articles a ON a.id = r.article_id
     WHERE ${visible('a.')} ORDER BY r.id DESC LIMIT ?`,
    SITE(), limit,
  );
}

/** Edition number: how many distinct days have carried at least one published article (Malaysia time). */
export function editionNumber() {
  const rows = q.all(`SELECT published_at FROM articles WHERE ${visible()}`, SITE());
  const days = new Set(rows.map((r) => new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(new Date(r.published_at))));
  return days.size;
}

export function topicCounts() {
  return Object.fromEntries(q.all(`SELECT topic, COUNT(*) AS n FROM articles WHERE ${visible()} AND topic != '' GROUP BY topic`, SITE()).map((r) => [r.topic, r.n]));
}

export function adminArticles() {
  return q.all(
    `SELECT a.*, (SELECT COUNT(*) FROM flags f WHERE f.article_id = a.id AND f.resolved = 0) AS open_flags,
            (SELECT COUNT(*) FROM sources s WHERE s.article_id = a.id) AS source_count
     FROM articles a ORDER BY a.updated_at DESC`,
  );
}

/* ---------- social drafts ---------- */

export const getSocialDrafts = (articleId) => q.all('SELECT * FROM social_drafts WHERE article_id = ? ORDER BY lang, format', articleId);
export const getSocialDraft = (articleId, lang, format) => q.get('SELECT * FROM social_drafts WHERE article_id = ? AND lang = ? AND format = ?', articleId, lang, format);

export function upsertSocialDraft(articleId, lang, format, content, { origin, translated = true }) {
  q.run(
    `INSERT INTO social_drafts(article_id, lang, format, content, origin, translated, review_status, updated_at)
     VALUES(?,?,?,?,?,?, 'unreviewed', ?)
     ON CONFLICT(article_id, lang, format) DO UPDATE SET content = excluded.content, origin = excluded.origin,
       translated = excluded.translated, review_status = 'unreviewed', reviewed_by = NULL, reviewed_at = NULL, updated_at = excluded.updated_at`,
    articleId, lang, format, content, origin, translated ? 1 : 0, now(),
  );
}

/** A human edit. Any change to the text clears the review mark. */
export function editSocialDraft(articleId, lang, format, content, { markReviewed, markTranslated }, actor) {
  const d = getSocialDraft(articleId, lang, format);
  if (!d) return { ok: false, problems: ['Draft not found. Generate drafts first.'] };
  const text = String(content || '').replace(/\r\n/g, '\n').trim();
  const changed = text !== d.content;
  const translated = d.translated || markTranslated ? 1 : 0;
  if (markReviewed && !translated) return { ok: false, problems: ['This draft still contains untranslated text. Translate it, tick "translation complete", then mark it reviewed.'] };
  if (markReviewed && !text) return { ok: false, problems: ['An empty draft cannot be marked reviewed.'] };
  const status = markReviewed ? 'reviewed' : changed ? 'unreviewed' : d.review_status;
  q.run(
    `UPDATE social_drafts SET content = ?, translated = ?, origin = ?, review_status = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`,
    text, translated, changed ? 'edited' : d.origin, status,
    status === 'reviewed' ? (markReviewed ? actor : d.reviewed_by) : null,
    status === 'reviewed' ? (markReviewed ? now() : d.reviewed_at) : null,
    now(), d.id,
  );
  return { ok: true };
}

/* ---------- subscribers ---------- */

export const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;
export function normaliseEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : '';
}
const cleanAudience = (v) => (AUDIENCES[v] ? v : '');
function cleanTopics(list) {
  const arr = Array.isArray(list) ? list : list ? [list] : [];
  return [...new Set(arr.filter((t) => TOPIC_BY_SLUG[t]))].join(',');
}

/**
 * Save a subscription request.
 * Returns { ok, created, subscriber, state } where state is 'pending' (needs email confirmation) or 'subscribed'.
 * An address that is already subscribed is left untouched, so nobody can alter another person's preferences.
 */
export function saveSubscriber({ email, topics, audience = '', sourcePath, consentText, doubleOptIn }) {
  const addr = normaliseEmail(email);
  if (!addr) return { ok: false, problems: ['Enter a valid email address.'] };
  const t = now();
  const existing = q.get('SELECT * FROM subscribers WHERE email = ?', addr);
  const status = doubleOptIn ? 'pending' : 'subscribed';
  if (existing && existing.status === 'subscribed') return { ok: true, created: false, subscriber: existing, state: 'already' };
  if (existing) {
    q.run(
      `UPDATE subscribers SET status = ?, topics = ?, audience = ?, source_path = ?, consent_text = ?, consent_at = ?, confirmed_at = ?, unsubscribed_at = NULL WHERE id = ?`,
      status, cleanTopics(topics), cleanAudience(audience), String(sourcePath || '').slice(0, 200), consentText, t, doubleOptIn ? null : t, existing.id,
    );
  } else {
    q.run(
      `INSERT INTO subscribers(email, status, token, topics, audience, source_path, consent_text, consent_at, confirmed_at, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,
      addr, status, token(), cleanTopics(topics), cleanAudience(audience), String(sourcePath || '').slice(0, 200), consentText, t, doubleOptIn ? null : t, t,
    );
  }
  const subscriber = q.get('SELECT * FROM subscribers WHERE email = ?', addr);
  return { ok: true, created: true, subscriber, state: status };
}

export const subscriberByToken = (tok) => (tok ? q.get('SELECT * FROM subscribers WHERE token = ?', String(tok)) : undefined);
export function confirmSubscriber(tok) {
  const s = subscriberByToken(tok);
  if (!s) return null;
  if (s.status === 'pending') q.run(`UPDATE subscribers SET status = 'subscribed', confirmed_at = ? WHERE id = ?`, now(), s.id);
  return subscriberByToken(tok);
}
/** Update a subscriber's own preferences: topics, and (when given) who they are reading as. */
export function updateSubscriberTopics(tok, topics, audience) {
  const s = subscriberByToken(tok);
  if (!s) return null;
  q.run('UPDATE subscribers SET topics = ?, audience = ? WHERE id = ?', cleanTopics(topics), audience === undefined ? s.audience : cleanAudience(audience), s.id);
  return subscriberByToken(tok);
}
export function unsubscribe(tok) {
  const s = subscriberByToken(tok);
  if (!s) return null;
  q.run(`UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = ? WHERE id = ?`, now(), s.id);
  return subscriberByToken(tok);
}
export function deleteSubscriber(id) {
  q.run('DELETE FROM subscribers WHERE id = ?', id);
}
export const listSubscribers = () => q.all('SELECT * FROM subscribers ORDER BY id DESC');

/* ---------- workshops ---------- */

const WORKSHOP_FIELDS = ['title', 'summary', 'description', 'presenter', 'presenter_bio', 'scope', 'starts_at', 'delivery', 'delivery_details', 'payment_url', 'payment_instructions'];

function cleanWorkshop(input) {
  const out = {};
  for (const f of WORKSHOP_FIELDS) if (input[f] !== undefined) out[f] = String(input[f]).replace(/\r\n/g, '\n').trim();
  const int = (v) => (v === '' || v === undefined || v === null || Number.isNaN(Number(v)) ? null : Math.round(Number(v)));
  if (input.duration_minutes !== undefined) out.duration_minutes = int(input.duration_minutes);
  if (input.capacity !== undefined) out.capacity = int(input.capacity);
  if (input.price_myr !== undefined) out.price_cents = input.price_myr === '' ? null : Math.round(Number(input.price_myr) * 100);
  if (Number.isNaN(out.price_cents)) out.price_cents = null;
  if (out.starts_at) {
    const d = new Date(out.starts_at);
    out.starts_at = Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }
  return out;
}

export function saveWorkshop(id, input, { isDemo = false } = {}) {
  const data = cleanWorkshop(input);
  if (!data.title && !id) return { ok: false, problems: ['Title is required.'] };
  if (id) {
    const before = getWorkshop(id);
    if (!before) return { ok: false, problems: ['Workshop not found.'] };
    const keys = Object.keys(data);
    if (keys.length) q.run(`UPDATE workshops SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => data[k]), id);
    const after = getWorkshop(id);
    // A confirmed workshop must stay complete. If an edit breaks that, it falls back to a concept.
    if (after.status === 'confirmed' && !checkWorkshopConfirm(after).ok) {
      q.run(`UPDATE workshops SET status = 'concept', confirmed_by = NULL, confirmed_at = NULL WHERE id = ?`, id);
      return { ok: true, workshop: getWorkshop(id), demoted: true };
    }
    return { ok: true, workshop: after };
  }
  let slug = slugify(data.title);
  let n = 2;
  while (q.get('SELECT id FROM workshops WHERE slug = ?', slug)) slug = `${slugify(data.title)}-${n++}`;
  const keys = Object.keys(data);
  const res = q.run(
    `INSERT INTO workshops(slug, created_at, is_demo, ${keys.join(',')}) VALUES(?,?,?,${keys.map(() => '?').join(',')})`,
    slug, now(), isDemo ? 1 : 0, ...keys.map((k) => data[k]),
  );
  return { ok: true, workshop: getWorkshop(Number(res.lastInsertRowid)) };
}

export const getWorkshop = (id) => q.get('SELECT * FROM workshops WHERE id = ?', id);
export const listWorkshops = () => q.all('SELECT * FROM workshops ORDER BY id DESC');
export function publicWorkshops() {
  return q.all(`SELECT * FROM workshops WHERE status IN ('concept','confirmed') ${config.demoMode ? '' : 'AND is_demo = 0'} ORDER BY status = 'confirmed' DESC, id DESC`);
}
export function publicWorkshopBySlug(slug) {
  return q.get(`SELECT * FROM workshops WHERE slug = ? AND status IN ('concept','confirmed') ${config.demoMode ? '' : 'AND is_demo = 0'}`, slug);
}

export function setWorkshopStatus(id, status, actor) {
  const w = getWorkshop(id);
  if (!w) return { ok: false, problems: ['Workshop not found.'] };
  if (status === 'confirmed') {
    const res = checkWorkshopConfirm(w);
    if (!res.ok) return res;
    q.run(`UPDATE workshops SET status = 'confirmed', confirmed_by = ?, confirmed_at = ? WHERE id = ?`, actor, now(), id);
  } else if (['concept', 'closed', 'hidden'].includes(status)) {
    q.run(`UPDATE workshops SET status = ?, confirmed_by = NULL, confirmed_at = NULL WHERE id = ?`, status, id);
  } else {
    return { ok: false, problems: ['Unknown status.'] };
  }
  return { ok: true, workshop: getWorkshop(id) };
}

export function saveInterest({ workshopId, email, name, question, priceBand, formatPref }) {
  const addr = normaliseEmail(email);
  if (!addr) return { ok: false, problems: ['Enter a valid email address.'] };
  const t = now();
  q.run(
    `INSERT INTO workshop_interest(workshop_id, email, name, question, price_band, format_pref, consent_at, created_at) VALUES(?,?,?,?,?,?,?,?)`,
    workshopId || null, addr, String(name || '').trim().slice(0, 120), String(question || '').trim().slice(0, 1000), String(priceBand || ''), String(formatPref || ''), t, t,
  );
  return { ok: true };
}
export const listInterest = () => q.all(`SELECT i.*, w.title AS workshop_title FROM workshop_interest i LEFT JOIN workshops w ON w.id = i.workshop_id ORDER BY i.id DESC`);

export function seatsTaken(workshopId) {
  return q.get(`SELECT COUNT(*) AS n FROM bookings WHERE workshop_id = ? AND status IN ('requested','confirmed')`, workshopId).n;
}
export function requestBooking(workshop, { name, email }) {
  const addr = normaliseEmail(email);
  const nm = String(name || '').trim().slice(0, 120);
  const problems = [];
  if (!nm) problems.push('Enter your name.');
  if (!addr) problems.push('Enter a valid email address.');
  if (workshop.status !== 'confirmed' || !checkWorkshopConfirm(workshop).ok) problems.push('This workshop is not open for booking.');
  else if (seatsTaken(workshop.id) >= workshop.capacity) problems.push('This workshop is full.');
  if (problems.length) return { ok: false, problems };
  q.run(`INSERT INTO bookings(workshop_id, name, email, status, created_at) VALUES(?,?,?, 'requested', ?)`, workshop.id, nm, addr, now());
  return { ok: true };
}
export const listBookings = () => q.all(`SELECT b.*, w.title AS workshop_title, w.price_cents FROM bookings b JOIN workshops w ON w.id = b.workshop_id ORDER BY b.id DESC`);
export function updateBooking(id, { status, amountMyr, paymentRef, notes }) {
  const b = q.get('SELECT * FROM bookings WHERE id = ?', id);
  if (!b) return { ok: false, problems: ['Booking not found.'] };
  if (!['requested', 'confirmed', 'cancelled', 'refunded'].includes(status)) return { ok: false, problems: ['Unknown status.'] };
  const amount = Math.round(Number(amountMyr || 0) * 100);
  if (Number.isNaN(amount) || amount < 0) return { ok: false, problems: ['Amount must be a number.'] };
  const ref = String(paymentRef || '').trim();
  if (status === 'confirmed' && amount > 0 && !ref) return { ok: false, problems: ['Record a payment reference before confirming a paid booking.'] };
  q.run(
    `UPDATE bookings SET status = ?, amount_cents = ?, payment_ref = ?, notes = ?, paid_at = ? WHERE id = ?`,
    status, amount, ref, String(notes || '').trim(), status === 'confirmed' ? b.paid_at || now() : b.paid_at, id,
  );
  return { ok: true };
}

/* ---------- legal help enquiries ---------- */

export function saveEnquiry({ name, email, phone, topic, message, consentContact, consentShare, recipient, connection = '' }) {
  const problems = [];
  const addr = normaliseEmail(email);
  const nm = String(name || '').trim().slice(0, 120);
  const msg = String(message || '').trim();
  if (!nm) problems.push('Enter your name.');
  if (!addr) problems.push('Enter a valid email address.');
  if (msg.length < 20) problems.push('Tell us a little more about what you need help with (at least 20 characters).');
  if (msg.length > 3000) problems.push('Please keep your message under 3,000 characters.');
  if (!consentContact) problems.push('We need your consent to store this enquiry and contact you about it.');
  if (problems.length) return { ok: false, problems };
  const t = now();
  q.run(
    `INSERT INTO enquiries(name, email, phone, topic, message, consent_contact_at, consent_share_at, recipient_snapshot, connection_snapshot, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,
    nm, addr, String(phone || '').trim().slice(0, 40), TOPIC_BY_SLUG[topic] ? topic : '', msg, t, consentShare ? t : null, recipient, connection, t,
  );
  return { ok: true };
}
export const listEnquiries = () => q.all('SELECT * FROM enquiries ORDER BY id DESC');
export function setEnquiryStatus(id, status) {
  if (['new', 'in_progress', 'closed'].includes(status)) q.run('UPDATE enquiries SET status = ? WHERE id = ?', status, id);
}
export function deleteEnquiry(id) {
  q.run('DELETE FROM enquiries WHERE id = ?', id);
}
