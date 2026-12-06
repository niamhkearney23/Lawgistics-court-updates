import { q, tx, now, inTx } from './db.js';
import { config } from './config.js';
import { EDITIONS, COMPLAINT_KINDS } from './constants.js';
import {
  getArticle, addFlag, takeDownInTx, logHistory, regateLive, regateAllLive, articleGateFindings, getSetting, GATE_APPLIED_SETTING,
} from './repo.js';
import { getUser, isLawyer } from './users.js';
import { regateLibrary } from './library.js';
import { regateSocialDrafts, unreviewSocialDrafts } from './social.js';
import { clip } from './gate/normalise.js';

/*
 * The restrictions register and the complaints log.
 *
 * The register holds suppression and non-publication orders and notices, entered by hand from court media lists,
 * court registers or a lawyer. An entry in force that matches a candidate, an article, a social draft or a library
 * entry is a REGISTER finding of the legal gate (block for a citation, a file number or a whole term; lawyer when
 * one word of a term matches).
 *  - Any signed-in user can add an entry. The form shows first which live articles it would take down
 *    (previewRestriction), and the entry is saved only after a confirmation tick, and a second tick when a term is
 *    one short word (A1 point 4).
 *  - Adding an entry re-gates the live articles of its edition at once, once the gate has been applied to existing
 *    articles (gate_applied_at, DECISIONS 8). It also gates the social drafts again and the library entries.
 *  - Only a lawyer sets or changes an expiry date, and only a lawyer removes an entry. An entry an editor adds has
 *    no expiry (A26).
 *  - A release of a held judgment records "What may not be published" as an entry linked to the candidate, with
 *    the citation as its case reference (A30, DECISIONS 5): createReleaseRestriction.
 *
 * The complaints log holds lawyers' letters, court orders, takedown and correction requests (A37).
 *  - court_order, suppression_or_nonpublication and lawyer_letter take the article down at once, raise a
 *    lawyer-level complaint check, and return a restrictions entry filled in from the complaint for a person to
 *    complete and save.
 *  - correction_request raises a warn check. takedown_request and other raise a lawyer-level complaint check, so
 *    a live article comes down with them too (a live article never carries an open check that needs a lawyer).
 *  - Against a draft, reviewed or scheduled article the same check is raised, and a scheduled article comes off
 *    the schedule. Every social draft of the article goes back to unreviewed.
 */

const LIVE = ['published', 'scheduled'];
const MAX = { court: 200, case_ref: 300, order_text: 2000, source: 300, term: 120, terms: 50, note: 1000, summary: 2000, from: 200 };
const DAY = 24 * 3600 * 1000;

function clock(at) {
  if (at instanceof Date && !Number.isNaN(at.getTime())) return at;
  if (at !== undefined && at !== null && at !== '') {
    const d = new Date(at);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

const oneLine = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const lines = (v, max) =>
  String(v ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, max);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ticked = (v) => v === true || v === 1 || v === '1' || v === 'on' || v === 'true' || v === 'yes';
const errorText = (err) => String(err && err.message ? err.message : err);

/**
 * Who is acting. A user object is read again from the database and must be active; a name (the software's own
 * callers) is recorded as given. Neither is ever trusted for a lawyer check: see lawyerActor().
 */
function actorInfo(actor) {
  if (actor && typeof actor === 'object') {
    const user = getUser(actor.id);
    if (!user || Number(user.active) !== 1) return null;
    return { user, name: user.name, id: user.id, ref: user };
  }
  const name = String(actor ?? '').trim();
  return name ? { user: null, name, id: null, ref: name } : null;
}

/** The acting account when it is an active lawyer, read afresh by id; otherwise null. A name never counts. */
function lawyerActor(actor) {
  if (!actor || typeof actor !== 'object') return null;
  const user = getUser(actor.id);
  return isLawyer(user) ? user : null;
}

/* ---------- dates ---------- */

/** A date typed into a form: '' (none), YYYY-MM-DD, or anything Date can read (stored as an ISO time). */
function dateInput(v, what) {
  const s = oneLine(v, 40);
  if (!s) return { value: '' };
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00Z`);
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s) return { value: s };
    return { value: '', problem: `The ${what} is not a real date. Use YYYY-MM-DD.` };
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return { value: '', problem: `The ${what} could not be read. Use YYYY-MM-DD.` };
  return { value: d.toISOString() };
}

/**
 * When an expiry ends, in ms, or NaN when it cannot be read. A date alone lasts to the end of that day: it ends at
 * midnight UTC after it, as listActiveRestrictions reads it.
 */
function expiryEnd(v) {
  const s = String(v ?? '').trim();
  if (!s) return NaN;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) + DAY : Date.parse(s);
}

/* ---------- terms ---------- */

/** True for a term that is one word of fewer than 5 letters or digits ("Tan", "Ali"): it can match very widely. */
export function isShortTerm(term) {
  const t = String(term ?? '').trim();
  if (!t || /\s/.test(t)) return false;
  return [...t.replace(/[^\p{L}\p{N}]/gu, '')].length < 5;
}

/**
 * The names or words of an entry: one per line (a list is accepted too). Spaces are tidied and repeats dropped,
 * ignoring case. Returns { terms, problems }.
 */
export function parseTerms(input) {
  const raw = Array.isArray(input) ? input.map((x) => String(x ?? '')) : String(input ?? '').replace(/\r\n?/g, '\n').split('\n');
  const terms = [];
  const problems = [];
  const seen = new Set();
  for (const r of raw) {
    const t = r.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (!/[\p{L}\p{N}]/u.test(t)) {
      problems.push(`This line has no letters or numbers, so it cannot be matched: "${clip(t, 40)}".`);
      continue;
    }
    if (t.length > MAX.term) {
      problems.push(`This line is too long: "${clip(t, 40)}". Put one name or word on each line, under ${MAX.term} characters.`);
      continue;
    }
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    terms.push(t);
  }
  if (terms.length > MAX.terms) problems.push(`There are ${terms.length} names or words. Keep an entry to ${MAX.terms} or fewer.`);
  return { terms, problems };
}

/* ---------- reading the register ---------- */

/** 'removed', 'expired' or 'active' at the given time. An expiry that cannot be read keeps the entry active. */
export function restrictionState(r, at) {
  if (!r) return 'removed';
  if (r.removed_at) return 'removed';
  const end = expiryEnd(r.expires_at);
  if (!Number.isNaN(end) && end <= clock(at).getTime()) return 'expired';
  return 'active';
}

const withState = (r, at) => (r ? { ...r, terms_list: parseTerms(r.terms).terms, state: restrictionState(r, at), release: r.candidate_id !== null && r.candidate_id !== undefined } : r);

export const getRestriction = (id, { now: at } = {}) => withState(q.get('SELECT * FROM restrictions WHERE id = ?', Number(id)), at);

/**
 * The register, newest first. options: edition ('MY', 'AU' or '*'; an edition also lists the entries for every
 * edition), state ('active', 'expired', 'removed' or 'all', the default), now.
 */
export function listRestrictions({ edition, state = 'all', now: at } = {}) {
  const ed = String(edition ?? '').toUpperCase();
  const rows = ed && ed !== '*'
    ? q.all(`SELECT * FROM restrictions WHERE edition IN (?, '*') ORDER BY id DESC`, ed)
    : q.all('SELECT * FROM restrictions ORDER BY id DESC');
  return rows.map((r) => withState(r, at)).filter((r) => state === 'all' || r.state === state);
}

/* ---------- adding an entry ---------- */

/** Tidy and check the form. Returns { entry, expires, shortTerms, problems }. */
function cleanRestriction(input = {}, at) {
  const problems = [];
  const edition = oneLine(input.edition || config.siteEdition, 4).toUpperCase();
  if (!EDITIONS[edition] && edition !== '*') problems.push('Choose the edition the entry is for: MY, AU, or every edition.');
  const court = oneLine(input.court, MAX.court);
  const caseRef = lines(input.case_ref, MAX.case_ref);
  const { terms, problems: termProblems } = parseTerms(input.terms);
  problems.push(...termProblems);
  const orderText = lines(input.order_text, MAX.order_text);
  const source = oneLine(input.source, MAX.source);
  const received = dateInput(input.received_at, 'date it was received');
  if (received.problem) problems.push(received.problem);
  const expires = dateInput(input.expires_at, 'expiry date');
  if (!terms.length && !/\d/.test(caseRef)) {
    problems.push('Give the case reference (a citation or file number) or at least one name or word to match. Without one, the entry matches nothing.');
  }
  let complaintId = null;
  if (input.complaint_id !== undefined && input.complaint_id !== null && input.complaint_id !== '') {
    complaintId = Number(input.complaint_id);
    if (!Number.isInteger(complaintId) || !q.get('SELECT id FROM complaints WHERE id = ?', complaintId)) {
      problems.push('The complaint this entry was made from was not found.');
      complaintId = null;
    }
  }
  const entry = {
    edition, court, case_ref: caseRef, terms, order_text: orderText, source,
    received_at: received.value || clock(at).toISOString().slice(0, 10), complaint_id: complaintId,
  };
  return { entry, expires, shortTerms: terms.filter(isShortTerm), problems };
}

const liveArticles = (edition) =>
  edition === '*'
    ? q.all(`SELECT id, title, slug, status, edition FROM articles WHERE status IN ('published', 'scheduled') ORDER BY id`)
    : q.all(`SELECT id, title, slug, status, edition FROM articles WHERE status IN ('published', 'scheduled') AND edition = ? ORDER BY id`, edition);

const quoteTitles = (list) => list.map((a) => `"${clip(a.title || a.slug || `Article ${a.id}`, 80)}"`).join('; ');

function previewMessage(regateNow, articles) {
  const n = articles.length;
  if (regateNow) return n ? `This takes down ${plural(n, 'live article')}: ${quoteTitles(articles)}.` : 'This takes down no live articles.';
  const head = 'The legal gate has not been applied to existing articles yet, so this takes nothing down now.';
  return n ? `${head} It matches ${plural(n, 'live article')}, which come down when the gate is applied: ${quoteTitles(articles)}.` : `${head} It matches no live articles.`;
}

const shortMessage = (terms) =>
  terms.length
    ? `${terms.length === 1 ? 'This name or word is' : 'These names or words are'} one short word, which can match many articles: ${terms.join(', ')}. Tick the second box to confirm.`
    : '';

/**
 * What a new entry would do, before it is saved (A1 point 4). Nothing is written. Returns
 * { ok, problems, entry, regateNow, count, articles: [{ id, title, slug, status, edition, findings }], message,
 *   shortTerms, needsShortConfirm, shortMessage }.
 *  - articles are the published and scheduled articles of the entry's edition that the entry matches. When
 *    regateNow is true (the gate has been applied) they come down as soon as the entry is saved.
 *  - shortTerms are terms of one word under 5 characters; saving them needs the second confirmation.
 */
export function previewRestriction(input = {}, { now: at } = {}) {
  const when = clock(at);
  const { entry, shortTerms, problems } = cleanRestriction(input, when);
  const base = { entry, shortTerms, needsShortConfirm: shortTerms.length > 0, shortMessage: shortMessage(shortTerms) };
  if (problems.length) return { ok: false, problems, ...base, regateNow: false, count: 0, articles: [], message: '' };
  const hypothetical = { ...entry, id: 'new', terms: entry.terms.join('\n'), expires_at: null, candidate_id: null, removed_at: null };
  const articles = [];
  for (const a of liveArticles(entry.edition)) {
    let findings;
    try {
      findings = (articleGateFindings(a.id, { restrictions: [hypothetical], now: when })?.findings || []).filter((f) => f.rule_id === 'REGISTER');
    } catch (err) {
      // If the gate cannot run on an article, assume the entry matches it (fail closed).
      findings = [{ rule_id: 'REGISTER', severity: 'block', message: `The legal gate could not check this article: ${clip(errorText(err), 160)}`, evidence: '' }];
    }
    if (findings.length) articles.push({ ...a, findings: findings.map((f) => ({ severity: f.severity, message: f.message, evidence: f.evidence })) });
  }
  const regateNow = Boolean(getSetting(GATE_APPLIED_SETTING, ''));
  return { ok: true, problems: [], ...base, regateNow, count: articles.length, articles, message: previewMessage(regateNow, articles) };
}

/**
 * After the register changes: re-gate the live articles of the edition (only once the gate has been applied, and
 * only when an entry was added or varied), the social drafts of that edition, and the library entries.
 *  - matched: ids of live articles the change was previewed to match. If the gate could not check one of them
 *    again, it is taken down anyway (fail closed), and a lawyer looks at it.
 *  - Social drafts are gated again even before the gate is applied to existing articles: that only takes the
 *    review mark off a draft, and takes nothing down (fail closed).
 * Call it after the change is committed. Each article is re-gated in its own transaction, so one that fails does
 * not stop the others; called inside a transaction, a failure rolls back the change itself.
 */
function afterRegisterChange(edition, actorRef, when, { articles = true, matched = [] } = {}) {
  const out = { takenDown: [], regate: null, social: null, library: null, errors: [] };
  if (articles) {
    try {
      out.regate = edition === '*' ? regateAllLive({ now: when, actor: actorRef }) : regateLive(edition, { now: when, actor: actorRef });
      out.takenDown = [...(out.regate.takenDown || [])];
      for (const e of out.regate.errors || []) {
        out.errors.push(`Article ${e.id}: ${e.message}`);
        if (!matched.includes(e.id)) continue;
        try {
          if (takeDownInTx(e.id, actorRef, 'Taken down: a new register entry matches this article, and the legal gate could not check it again.')) out.takenDown.push(e.id);
        } catch (err) {
          out.errors.push(`Article ${e.id} could not be taken down: ${errorText(err)}`);
        }
      }
    } catch (err) {
      out.errors.push(`The live articles could not be checked again: ${errorText(err)}`);
    }
  }
  try {
    out.social = regateSocialDrafts({ edition, now: when });
    for (const e of out.social.errors) out.errors.push(`Social drafts of article ${e.article_id}: ${e.message}`);
  } catch (err) {
    out.errors.push(`The social drafts could not be checked again: ${errorText(err)}`);
  }
  try {
    out.library = regateLibrary({ now: when });
    if (out.library.error) out.errors.push(`The library entries are held: ${out.library.error}`);
  } catch (err) {
    out.errors.push(`The library entries could not be checked again: ${errorText(err)}`);
  }
  return out;
}

/**
 * Re-gate what a register change affects, for a caller that changed the register inside its own transaction
 * (createReleaseRestriction returns regatePending: true then). Call it after that transaction commits.
 * Returns { takenDown, regate, social, library, errors }.
 */
export function applyRegisterChange(edition, actor, { now: at } = {}) {
  const ed = String(edition ?? '').toUpperCase();
  return afterRegisterChange(ed === '*' || EDITIONS[ed] ? ed : String(config.siteEdition), actor, clock(at), { articles: true });
}

/**
 * Add an entry to the register. Any signed-in user may. options:
 *  - confirmed: the confirmation tick, always needed;
 *  - confirmedShort: the second tick, needed when a term is one word under 5 characters;
 *  - now: the clock.
 * input: { edition, court, case_ref, terms (one per line), order_text, source, received_at, expires_at (a lawyer
 * only), complaint_id }.
 * Returns { ok, restriction, preview, takenDown: [article ids], regate, social, library, errors } or
 * { ok: false, problems, needsConfirm?, needsShortConfirm?, preview?, forbidden? }.
 */
export function addRestriction(input = {}, actor, { confirmed = false, confirmedShort = false, now: at } = {}) {
  const who = actorInfo(actor);
  if (!who) return { ok: false, forbidden: true, problems: ['Sign in with an active account to add to the register.'] };
  const when = clock(at);
  const { entry, expires, shortTerms, problems } = cleanRestriction(input, when);
  let expiresSetBy = null;
  if (expires.value || expires.problem) {
    const lawyer = lawyerActor(actor);
    if (!lawyer) return { ok: false, forbidden: true, problems: ['Only a lawyer can set an expiry date. Leave it empty: a lawyer can add one later.'] };
    if (expires.problem) problems.push(expires.problem);
    else if (!(expiryEnd(expires.value) > when.getTime())) problems.push('The expiry date has already passed. To lift an entry, a lawyer removes it with a note.');
    expiresSetBy = lawyer.name;
  }
  if (problems.length) return { ok: false, problems };

  const preview = previewRestriction(input, { now: when });
  if (!preview.ok) return { ok: false, problems: preview.problems, preview };
  if (!ticked(confirmed)) {
    return { ok: false, needsConfirm: true, needsShortConfirm: preview.needsShortConfirm, preview, problems: [`${preview.message} Tick the box to confirm.`] };
  }
  if (shortTerms.length && !ticked(confirmedShort)) {
    return { ok: false, needsShortConfirm: true, preview, problems: [preview.shortMessage] };
  }

  const id = tx(() => {
    const t = now();
    const res = q.run(
      `INSERT INTO restrictions(edition, court, case_ref, terms, order_text, source, received_at, expires_at, expires_set_by,
        complaint_id, added_by, added_by_user_id, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      entry.edition, entry.court, entry.case_ref, entry.terms.join('\n'), entry.order_text, entry.source, entry.received_at,
      expires.value || null, expiresSetBy, entry.complaint_id, who.name, who.id, t, t,
    );
    const newId = Number(res.lastInsertRowid);
    if (entry.complaint_id) q.run('UPDATE complaints SET restriction_id = ? WHERE id = ?', newId, entry.complaint_id);
    return newId;
  });
  const after = afterRegisterChange(entry.edition, who.ref, when, { articles: true, matched: preview.articles.map((x) => x.id) });
  return { ok: true, restriction: getRestriction(id, { now: when }), preview, ...after };
}

/**
 * Set, change or clear the expiry of an entry. Lawyer only (A26). An empty value means no expiry. A date that
 * has passed is refused: a lawyer removes the entry instead. A changed expiry is a new condition for the gate,
 * so the live articles of the edition are checked again.
 */
export function setRestrictionExpiry(id, expiresAt, actor, { now: at } = {}) {
  const lawyer = lawyerActor(actor);
  if (!lawyer) return { ok: false, forbidden: true, problems: ['Only a lawyer can set or change an expiry date.'] };
  const when = clock(at);
  const r = q.get('SELECT * FROM restrictions WHERE id = ?', Number(id));
  if (!r) return { ok: false, problems: ['Entry not found.'] };
  if (r.removed_at) return { ok: false, problems: ['This entry has been removed.'] };
  const expires = dateInput(expiresAt, 'expiry date');
  if (expires.problem) return { ok: false, problems: [expires.problem] };
  if (expires.value && !(expiryEnd(expires.value) > when.getTime())) {
    return { ok: false, problems: ['The expiry date has already passed. To lift an entry, remove it with a note.'] };
  }
  if ((expires.value || null) === (r.expires_at || null)) return { ok: true, restriction: getRestriction(r.id, { now: when }), changed: false, takenDown: [], errors: [] };
  q.run('UPDATE restrictions SET expires_at = ?, expires_set_by = ?, updated_at = ? WHERE id = ?', expires.value || null, lawyer.name, now(), r.id);
  const after = afterRegisterChange(r.edition, lawyer, when, { articles: true });
  return { ok: true, restriction: getRestriction(r.id, { now: when }), changed: true, ...after };
}

/**
 * Remove an entry, with a note saying why. Lawyer only. The checks it raised stay on the articles (a lawyer
 * resolves them); the library and the social drafts are checked again so what it held can come back.
 */
export function removeRestriction(id, note, actor, { now: at } = {}) {
  const lawyer = lawyerActor(actor);
  if (!lawyer) return { ok: false, forbidden: true, problems: ['Only a lawyer can remove an entry from the register.'] };
  const why = lines(note, MAX.note);
  if (!why) return { ok: false, problems: ['Say why this entry is being removed.'] };
  const when = clock(at);
  const r = q.get('SELECT * FROM restrictions WHERE id = ?', Number(id));
  if (!r) return { ok: false, problems: ['Entry not found.'] };
  if (r.removed_at) return { ok: false, problems: ['This entry has already been removed.'] };
  q.run(
    'UPDATE restrictions SET removed_by = ?, removed_by_user_id = ?, removed_at = ?, removed_note = ?, updated_at = ? WHERE id = ? AND removed_at IS NULL',
    lawyer.name, lawyer.id, when.toISOString(), why, now(), r.id,
  );
  const after = afterRegisterChange(r.edition, lawyer, when, { articles: false });
  return { ok: true, restriction: getRestriction(r.id, { now: when }), ...after };
}

/**
 * The entry a release records (A30, DECISIONS 5): "What may not be published" about a held candidate, linked to it,
 * with its citation as the case reference. The gate checks it against what is written from the judgment (the
 * article, its social drafts), not against the judgment itself. Lawyer only; pass the session user.
 * candidate: a candidates row or its id. what.terms: the names or words, one per line (required);
 * what.order_text: the lawyer's own description (optional).
 * Runs inside the caller's transaction when there is one; then it returns regatePending: true, and the caller calls
 * applyRegisterChange(edition, actor) after its transaction commits. Outside a transaction it re-gates at once.
 * Returns { ok, restriction, regatePending, takenDown?, regate?, social?, library?, errors? } or { ok: false, problems }.
 */
export function createReleaseRestriction(candidate, { terms, order_text: orderText = '' } = {}, actor, { now: at } = {}) {
  const lawyer = lawyerActor(actor);
  if (!lawyer) return { ok: false, forbidden: true, problems: ['Only a lawyer can release a held judgment.'] };
  const id = Number(candidate && typeof candidate === 'object' ? candidate.id : candidate);
  const c = Number.isInteger(id) ? q.get('SELECT id, edition, citation, court FROM candidates WHERE id = ?', id) : null;
  if (!c) return { ok: false, problems: ['Judgment not found.'] };
  const parsed = parseTerms(terms);
  if (parsed.problems.length) return { ok: false, problems: parsed.problems };
  if (!parsed.terms.length) return { ok: false, problems: ['Write what may not be published: the names or words to keep out, one on each line.'] };
  const when = clock(at);
  const citation = oneLine(c.citation, MAX.case_ref);
  const described = lines(orderText, MAX.order_text);
  const text = described || clip(`What may not be published about ${citation || 'this case'}, recorded by a lawyer at release: ${parsed.terms.join('; ')}`, MAX.order_text);
  const nested = inTx();
  const edition = String(c.edition || config.siteEdition);
  const restriction = tx(() => {
    const t = now();
    const res = q.run(
      `INSERT INTO restrictions(edition, court, case_ref, terms, order_text, source, received_at, candidate_id, added_by, added_by_user_id, created_at, updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      edition, oneLine(c.court, MAX.court), citation, parsed.terms.join('\n'), text,
      'Recorded when a lawyer released the judgment', when.toISOString().slice(0, 10), c.id, lawyer.name, lawyer.id, t, t,
    );
    return getRestriction(Number(res.lastInsertRowid), { now: when });
  });
  // The entry also holds anything else that names what it covers: other articles, drafts and library entries.
  if (nested) return { ok: true, restriction, regatePending: true };
  return { ok: true, restriction, regatePending: false, ...afterRegisterChange(edition, lawyer, when, { articles: true }) };
}

/* ---------- complaints ---------- */

export const getComplaint = (id) => q.get('SELECT * FROM complaints WHERE id = ?', Number(id));

/** The log, newest first, with each article's title, address and status. options: status ('open' or 'closed'), articleId, limit. */
export function listComplaints({ status, articleId, limit = 200 } = {}) {
  const where = [];
  const p = [];
  if (status === 'open' || status === 'closed') {
    where.push('c.status = ?');
    p.push(status);
  }
  if (articleId !== undefined && articleId !== null && articleId !== '') {
    where.push('c.article_id = ?');
    p.push(Number(articleId));
  }
  return q.all(
    `SELECT c.*, a.title AS article_title, a.slug AS article_slug, a.status AS article_status, a.edition AS article_edition
     FROM complaints c LEFT JOIN articles a ON a.id = c.article_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY c.id DESC LIMIT ?`,
    ...p, Math.max(1, Math.min(1000, Number(limit) || 200)),
  );
}

/** A restrictions entry filled in from a complaint, for a person to complete and save (A37). Never saved by itself. */
function restrictionDraftFrom(complaint, article, spec) {
  let caseRef = article ? String(article.case_ref ?? '') : '';
  if (article && article.candidate_id !== null && article.candidate_id !== undefined) {
    const c = q.get('SELECT citation FROM candidates WHERE id = ?', article.candidate_id);
    if (c && c.citation) caseRef = c.citation;
  }
  return {
    edition: article ? article.edition : config.siteEdition,
    court: article ? String(article.court ?? '') : '',
    case_ref: caseRef,
    terms: '',
    order_text: complaint.summary,
    source: `${spec.label}${complaint.from_name ? ` from ${complaint.from_name}` : ''}, received ${complaint.received_at}`,
    received_at: complaint.received_at,
    complaint_id: complaint.id,
  };
}

/**
 * Log a complaint (A37). Any signed-in user may.
 * input: { kind, summary, from_name, received_at, article_id, take_down_now }.
 * Returns { ok, complaint, flag_id, takenDown, unscheduled, restrictionDraft } or { ok: false, problems }.
 *  - takenDown: the article was published and is not any more. unscheduled: it was scheduled and is not any more.
 *  - restrictionDraft: for a court order, a suppression or non-publication order or a lawyer's letter, the
 *    restrictions entry to open next (null for the other kinds).
 */
export function logComplaint(input = {}, actor, { now: at } = {}) {
  const who = actorInfo(actor);
  if (!who) return { ok: false, forbidden: true, problems: ['Sign in with an active account to log a complaint.'] };
  const when = clock(at);
  const problems = [];
  const kind = String(input.kind ?? '');
  const spec = COMPLAINT_KINDS[kind];
  if (!spec) problems.push('Choose what kind of complaint this is.');
  const summary = lines(input.summary, MAX.summary);
  if (!summary) problems.push('Summarise what the complaint says.');
  const from = oneLine(input.from_name, MAX.from);
  const received = dateInput(input.received_at, 'date it was received');
  if (received.problem) problems.push(received.problem);
  let articleId = null;
  if (input.article_id !== undefined && input.article_id !== null && input.article_id !== '') {
    articleId = Number(input.article_id);
    if (!Number.isInteger(articleId) || !getArticle(articleId)) problems.push('Article not found.');
  }
  if (problems.length) return { ok: false, problems };
  const receivedAt = received.value || when.toISOString().slice(0, 10);

  return tx(() => {
    const res = q.run(
      `INSERT INTO complaints(article_id, received_at, from_name, kind, summary, status, logged_by, logged_by_user_id, created_at)
       VALUES(?,?,?,?,?, 'open', ?,?,?)`,
      articleId, receivedAt, from, kind, summary, who.name, who.id, now(),
    );
    const complaintId = Number(res.lastInsertRowid);
    let flagId = null;
    let takenDown = false;
    let unscheduled = false;
    const article = articleId ? getArticle(articleId) : null;
    if (article) {
      const reason = `${spec.label}${from ? ` from ${from}` : ''}, received ${receivedAt}: ${clip(summary, 300)}`;
      logHistory(article.id, who.ref, 'complaint logged', reason);
      if (LIVE.includes(article.status) && (spec.autoTakedown || ticked(input.take_down_now))) {
        takeDownInTx(article.id, who.ref, `Taken down after a complaint was logged. ${reason}`);
      }
      const flag = addFlag(article.id, spec.flagType, `Complaint logged. ${reason}`, who.ref, { severity: spec.severity, evidence: summary, now: when });
      if (!flag.ok) throw new Error(`The complaint check could not be raised: ${(flag.problems || []).join(' ')}`);
      flagId = flag.flag_id;
      const after = getArticle(article.id);
      takenDown = article.status === 'published' && after.status !== 'published';
      unscheduled = article.status === 'scheduled' && after.status !== 'scheduled';
      unreviewSocialDrafts(article.id);
      if (takenDown || unscheduled) q.run('UPDATE complaints SET took_down = 1 WHERE id = ?', complaintId);
    }
    const complaint = getComplaint(complaintId);
    const restrictionDraft = spec.prefillRestriction ? restrictionDraftFrom(complaint, article, spec) : null;
    return { ok: true, complaint, flag_id: flagId, takenDown, unscheduled, restrictionDraft };
  });
}

/**
 * Close a complaint with a note of what was done. Any signed-in user may: closing it does not resolve the check
 * it raised on the article, which a lawyer resolves.
 */
export function closeComplaint(id, action, actor, { now: at } = {}) {
  const who = actorInfo(actor);
  if (!who) return { ok: false, forbidden: true, problems: ['Sign in with an active account to close a complaint.'] };
  const note = lines(action, MAX.note);
  if (!note) return { ok: false, problems: ['Say what was done about this complaint.'] };
  const when = clock(at);
  return tx(() => {
    const c = getComplaint(id);
    if (!c) return { ok: false, problems: ['Complaint not found.'] };
    if (c.status === 'closed') return { ok: false, problems: ['This complaint is already closed.'] };
    q.run(`UPDATE complaints SET status = 'closed', action = ?, handled_by = ?, closed_at = ? WHERE id = ? AND status = 'open'`, note, who.name, when.toISOString(), c.id);
    if (c.article_id && getArticle(c.article_id)) logHistory(c.article_id, who.ref, 'complaint closed', note);
    return { ok: true, complaint: getComplaint(c.id) };
  });
}
