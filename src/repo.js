import crypto from 'node:crypto';
import { q, tx, now } from './db.js';
import { config } from './config.js';
import { TOPICS, TOPIC_BY_SLUG, KINDS, STAGES, SOURCE_TYPES, FLAG_TYPES, NEXT_STEPS, AUDIENCES } from './constants.js';
import { checkTransition, requiredAutoFlags, checkWorkshopConfirm } from './workflow.js';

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

/* ---------- page sign-offs ---------- */

/** The most recent sign-off recorded for a page in one language, or null. Earlier ones are kept as history. */
export function latestSignoff(page, lang) {
  return q.get('SELECT * FROM page_signoffs WHERE page = ? AND lang = ? ORDER BY id DESC LIMIT 1', page, lang) || null;
}
export function recordSignoff({ page, lang, hash, signedBy, signedRole, languageCheckedBy = '', statement }, actor) {
  q.run(
    'INSERT INTO page_signoffs(page, lang, content_hash, signed_by, signed_role, language_checked_by, statement, recorded_by, created_at) VALUES(?,?,?,?,?,?,?,?,?)',
    page, lang, hash, String(signedBy).trim().slice(0, 200), String(signedRole).trim().slice(0, 200), String(languageCheckedBy || '').trim().slice(0, 200), statement, actor, now(),
  );
  return latestSignoff(page, lang);
}
/** Take a page down by withdrawing its current sign-off. The record stays, with who withdrew it and why. */
export function withdrawSignoff(page, lang, note, actor) {
  const current = latestSignoff(page, lang);
  if (!current || current.withdrawn_at) return { ok: false, problems: ['There is no current sign-off to withdraw.'] };
  if (!String(note || '').trim()) return { ok: false, problems: ['Say why the page is being taken down.'] };
  q.run('UPDATE page_signoffs SET withdrawn_at = ?, withdrawn_by = ?, withdrawn_note = ? WHERE id = ?', now(), actor, String(note).trim().slice(0, 600), current.id);
  return { ok: true };
}
export function signoffHistory(page) {
  return q.all('SELECT * FROM page_signoffs WHERE page = ? ORDER BY id DESC LIMIT 40', page);
}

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
  // The search title is what search engines and AI answers show for the story, so it is held to the same standard.
  'seo_title',
];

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

function uniqueSlug(base, exceptId = 0) {
  let slug = base;
  let n = 2;
  while (q.get('SELECT id FROM articles WHERE slug = ? AND id != ?', slug, exceptId)) slug = `${base}-${n++}`;
  return slug;
}

export function logHistory(articleId, actor, action, note = '') {
  q.run('INSERT INTO history(article_id, actor, action, note, created_at) VALUES(?,?,?,?,?)', articleId, actor, action, note, now());
}

export function createArticle(input, actor, { isDemo = false } = {}) {
  const data = cleanArticleInput(input);
  const t = now();
  const slug = uniqueSlug(slugify(input.slug || data.title || 'untitled'));
  const cols = ['slug', 'created_at', 'updated_at', 'is_demo', ...Object.keys(data)];
  const vals = [slug, t, t, isDemo ? 1 : 0, ...Object.values(data)];
  const res = q.run(`INSERT INTO articles(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, ...vals);
  const id = Number(res.lastInsertRowid);
  logHistory(id, actor, 'created');
  syncAutoFlags(id);
  return getArticle(id);
}

export const getArticle = (id) => q.get('SELECT * FROM articles WHERE id = ?', id);
export const getSources = (id) => q.all('SELECT * FROM sources WHERE article_id = ? ORDER BY id', id);
export const getFlags = (id) => q.all('SELECT * FROM flags WHERE article_id = ? ORDER BY resolved, id', id);
export const getHistory = (id) => q.all('SELECT * FROM history WHERE article_id = ? ORDER BY id DESC', id);
export const getRevisions = (id) => q.all('SELECT * FROM revisions WHERE article_id = ? ORDER BY id DESC', id);

/**
 * Save edits. Rules:
 *  - Published: a substantive edit needs a public correction or update note.
 *  - Reviewed or scheduled: a substantive edit sends the article back to draft, because the review no longer covers it.
 */
export function updateArticle(id, input, actor, { revisionKind = '', revisionNote = '' } = {}) {
  return tx(() => {
    const before = getArticle(id);
    if (!before) return { ok: false, problems: ['Article not found.'] };
    const data = cleanArticleInput(input);
    const changed = Object.keys(data).filter((f) => data[f] !== before[f]);
    const substantive = changed.some((f) => SUBSTANTIVE.includes(f));
    const note = String(revisionNote || '').trim();

    if (before.status === 'published' && substantive) {
      if (!['correction', 'update'].includes(revisionKind) || !note) {
        return { ok: false, problems: ['This article is published. Describe the change as a correction or an update; the note is shown to readers.'] };
      }
    }
    if (input.slug !== undefined && before.status === 'draft' && !before.published_at) {
      const wanted = slugify(input.slug);
      if (wanted && wanted !== before.slug) {
        data.slug = uniqueSlug(wanted, id);
        changed.push('slug');
      }
    }
    if (!changed.length) return { ok: true, article: before, changed: [] };

    const sets = Object.keys(data).filter((f) => changed.includes(f));
    const t = now();
    q.run(`UPDATE articles SET ${sets.map((f) => `${f} = ?`).join(', ')}, updated_at = ?${substantive ? ', content_updated_at = ?' : ''} WHERE id = ?`, ...sets.map((f) => data[f]), t, ...(substantive ? [t] : []), id);

    let sentBack = false;
    if (substantive && ['source_checked', 'reviewed', 'scheduled'].includes(before.status)) {
      q.run(
        `UPDATE articles SET status = 'draft', scheduled_for = NULL, source_checked_by = NULL, source_checked_at = NULL,
         reviewed_by = NULL, reviewed_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?`,
        id,
      );
      logHistory(id, actor, 'returned to draft', `Edited after ${before.status.replace('_', ' ')}: ${changed.join(', ')}. Checks must be repeated.`);
      sentBack = true;
    } else {
      logHistory(id, actor, 'edited', changed.join(', '));
    }
    if (before.status === 'published' && substantive) {
      q.run('INSERT INTO revisions(article_id, kind, note, created_by, created_at) VALUES(?,?,?,?,?)', id, revisionKind, note, actor, t);
      logHistory(id, actor, revisionKind, note);
    }
    syncAutoFlags(id);
    return { ok: true, article: getArticle(id), changed, sentBack };
  });
}

export function setArticleImage(id, imagePath, actor) {
  q.run('UPDATE articles SET image_path = ?, updated_at = ? WHERE id = ?', imagePath, now(), id);
  logHistory(id, actor, imagePath ? 'image added' : 'image removed');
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
  if (['source_checked', 'reviewed', 'scheduled'].includes(a.status)) {
    q.run(
      `UPDATE articles SET status = 'draft', scheduled_for = NULL, source_checked_by = NULL, source_checked_at = NULL,
       reviewed_by = NULL, reviewed_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?`,
      articleId,
    );
    logHistory(articleId, actor, 'returned to draft', why);
  }
}

export function addSource(articleId, input, actor) {
  const title = String(input.title || '').trim();
  const url = String(input.url || '').trim();
  const type = String(input.source_type || '');
  const problems = [];
  if (!title) problems.push('Give the source a title.');
  if (!SOURCE_TYPES[type]) problems.push('Choose a source type.');
  if (url && !/^https?:\/\/\S+$/.test(url)) problems.push('The source URL must start with http:// or https://');
  if (problems.length) return { ok: false, problems };
  tx(() => {
    q.run('INSERT INTO sources(article_id, url, title, source_type, note, created_at) VALUES(?,?,?,?,?,?)', articleId, url, title, type, String(input.note || '').trim(), now());
    logHistory(articleId, actor, 'source added', `${SOURCE_TYPES[type].label}: ${title}`);
    unreviewIfNeeded(articleId, actor, 'A source was added after checks were completed.');
    syncAutoFlags(articleId);
  });
  return { ok: true };
}

export function setSourceChecked(articleId, sourceId, checked, actor) {
  const s = q.get('SELECT * FROM sources WHERE id = ? AND article_id = ?', sourceId, articleId);
  if (!s) return;
  q.run('UPDATE sources SET checked = ?, checked_by = ?, checked_at = ? WHERE id = ?', checked ? 1 : 0, checked ? actor : null, checked ? now() : null, sourceId);
  logHistory(articleId, actor, checked ? 'source checked' : 'source check withdrawn', s.title);
}

export function deleteSource(articleId, sourceId, actor) {
  const s = q.get('SELECT * FROM sources WHERE id = ? AND article_id = ?', sourceId, articleId);
  if (!s) return;
  tx(() => {
    q.run('DELETE FROM sources WHERE id = ?', sourceId);
    logHistory(articleId, actor, 'source removed', s.title);
    unreviewIfNeeded(articleId, actor, 'A source was removed after checks were completed.');
    syncAutoFlags(articleId);
  });
}

/* flags */

export function syncAutoFlags(articleId) {
  const a = getArticle(articleId);
  if (!a) return;
  const wanted = requiredAutoFlags(a, getSources(articleId));
  const existing = q.all('SELECT * FROM flags WHERE article_id = ? AND auto = 1', articleId);
  for (const w of wanted) {
    if (!existing.some((e) => e.flag_type === w.flag_type)) {
      q.run('INSERT INTO flags(article_id, flag_type, note, auto, created_at) VALUES(?,?,?,1,?)', articleId, w.flag_type, w.note, now());
    }
  }
  for (const e of existing) {
    // Remove an automatic flag only when the condition has gone away. A resolved flag is kept as a record.
    if (!e.resolved && !wanted.some((w) => w.flag_type === e.flag_type)) q.run('DELETE FROM flags WHERE id = ?', e.id);
  }
}

export function addFlag(articleId, type, note, actor) {
  if (!FLAG_TYPES[type]) return { ok: false, problems: ['Choose a type of check.'] };
  tx(() => {
    q.run('INSERT INTO flags(article_id, flag_type, note, auto, created_at) VALUES(?,?,?,0,?)', articleId, type, String(note || '').trim(), now());
    logHistory(articleId, actor, 'check raised', FLAG_TYPES[type]);
    const a = getArticle(articleId);
    if (['reviewed', 'scheduled'].includes(a.status)) {
      q.run(`UPDATE articles SET status = 'source_checked', scheduled_for = NULL, reviewed_by = NULL, reviewed_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?`, articleId);
      logHistory(articleId, actor, 'returned to source checked', 'A new check was raised after review.');
    }
  });
  return { ok: true };
}

export function resolveFlag(articleId, flagId, note, actor) {
  const text = String(note || '').trim();
  if (!text) return { ok: false, problems: ['Say how this check was resolved.'] };
  const f = q.get('SELECT * FROM flags WHERE id = ? AND article_id = ?', flagId, articleId);
  if (!f) return { ok: false, problems: ['Check not found.'] };
  q.run('UPDATE flags SET resolved = 1, resolution_note = ?, resolved_by = ?, resolved_at = ? WHERE id = ?', text, actor, now(), flagId);
  logHistory(articleId, actor, 'check resolved', `${FLAG_TYPES[f.flag_type] || f.flag_type}: ${text}`);
  return { ok: true };
}

/* workflow */

export function transitionArticle(id, to, input, actor) {
  return tx(() => {
    const a = getArticle(id);
    if (!a) return { ok: false, problems: ['Article not found.'] };
    syncAutoFlags(id);
    const res = checkTransition(a, getSources(id), getFlags(id), to, input);
    if (!res.ok) return res;
    const t = now();
    const note = String(input.note || '').trim();
    if (to === 'draft') {
      q.run(
        `UPDATE articles SET status = 'draft', scheduled_for = NULL, source_checked_by = NULL, source_checked_at = NULL,
         reviewed_by = NULL, reviewed_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?`,
        id,
      );
    } else if (to === 'source_checked') {
      q.run(`UPDATE articles SET status = 'source_checked', source_checked_by = ?, source_checked_at = ? WHERE id = ?`, actor, t, id);
    } else if (to === 'reviewed' && a.status === 'source_checked') {
      q.run(`UPDATE articles SET status = 'reviewed', reviewed_by = ?, reviewed_at = ? WHERE id = ?`, actor, t, id);
    } else if (to === 'reviewed') {
      // Unpublish or unschedule. Approval is withdrawn; the review record stays.
      q.run(`UPDATE articles SET status = 'reviewed', scheduled_for = NULL, approved_by = NULL, approved_at = NULL WHERE id = ?`, id);
    } else if (to === 'scheduled') {
      q.run(`UPDATE articles SET status = 'scheduled', scheduled_for = ?, approved_by = ?, approved_at = ? WHERE id = ?`, new Date(input.scheduledFor).toISOString(), actor, t, id);
    } else if (to === 'published') {
      const approver = a.status === 'reviewed' ? actor : a.approved_by;
      const approvedAt = a.status === 'reviewed' ? t : a.approved_at;
      q.run(
        `UPDATE articles SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ?, scheduled_for = NULL, approved_by = ?, approved_at = ? WHERE id = ?`,
        t, t, approver, approvedAt, id,
      );
    }
    const sameAuthor = to === 'reviewed' && a.status === 'source_checked' && a.source_checked_by === actor;
    logHistory(id, actor, `moved to ${to.replace('_', ' ')}`, note + (sameAuthor ? ' [Source check and review were done by the same person.]' : ''));
    return { ok: true, article: getArticle(id) };
  });
}

/** Publish scheduled articles whose time has come. Approval was given by a named person when they were scheduled. */
export function publishDue(at = new Date()) {
  const due = q.all(`SELECT * FROM articles WHERE status = 'scheduled' AND scheduled_for <= ? AND approved_by IS NOT NULL`, at.toISOString());
  for (const a of due) {
    if (getFlags(a.id).some((f) => !f.resolved)) continue;
    const t = now();
    q.run(`UPDATE articles SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ?, scheduled_for = NULL WHERE id = ?`, t, t, a.id);
    logHistory(a.id, 'scheduler', 'moved to published', `Published at the scheduled time. Approved by ${a.approved_by} on ${a.approved_at}.`);
  }
  return due.length;
}

/* public queries */

const visible = (t = '') => `${t}status = 'published' AND ${t}published_at IS NOT NULL ${config.demoMode ? '' : `AND ${t}is_demo = 0`}`;

/**
 * "Can they do that?" series number: the explainer's place in publication order among visible explainers.
 * It does not change when later explainers are published.
 */
const SERIES_NO = () => `CASE WHEN a.kind = 'explainer' THEN (SELECT COUNT(*) FROM articles b WHERE b.kind = 'explainer' AND ${visible('b.')}
  AND (b.published_at < a.published_at OR (b.published_at = a.published_at AND b.id <= a.id))) END AS series_no`;

export function publicArticles({ kind, topic, limit = 20, offset = 0, exceptId = 0 } = {}) {
  const where = [visible('a.')];
  const p = [];
  if (kind) { where.push('a.kind = ?'); p.push(kind); }
  if (topic) { where.push('a.topic = ?'); p.push(topic); }
  if (exceptId) { where.push('a.id != ?'); p.push(exceptId); }
  return q.all(`SELECT a.*, ${SERIES_NO()}, ${REVISED_AT} FROM articles a WHERE ${where.join(' AND ')} ORDER BY a.published_at DESC, a.id DESC LIMIT ? OFFSET ?`, ...p, limit, offset);
}
export function publicArticleBySlug(kind, slug) {
  return q.get(`SELECT a.*, ${SERIES_NO()}, ${REVISED_AT} FROM articles a WHERE ${visible('a.')} AND a.kind = ? AND a.slug = ?`, kind, slug);
}

const REVISED_AT = '(SELECT MAX(r.created_at) FROM revisions r WHERE r.article_id = a.id) AS revised_at';

/**
 * When a published story last changed for readers: its publication, a correction or update note, or a substantive edit
 * made while it was taken down. Edits readers never see (an image credit, a typo in the search description) do not count.
 */
export function publicModified(a) {
  if (!a?.published_at) return a?.updated_at || '';
  return [a.published_at, a.content_updated_at, a.revised_at].filter((d) => d && d >= a.published_at).sort().pop();
}
export function populatedTopics() {
  const found = new Set(q.all(`SELECT DISTINCT topic FROM articles WHERE ${visible()} AND topic != ''`).map((r) => r.topic));
  return TOPICS.map((t) => t.slug).filter((slug) => found.has(slug));
}
export function publicRevisions({ limit = 50 } = {}) {
  return q.all(
    `SELECT r.*, a.title, a.slug, a.kind FROM revisions r JOIN articles a ON a.id = r.article_id
     WHERE a.status = 'published' ${config.demoMode ? '' : 'AND a.is_demo = 0'} ORDER BY r.id DESC LIMIT ?`,
    limit,
  );
}

/** Edition number: how many distinct days have carried at least one published article (Malaysia time). */
export function editionNumber() {
  const rows = q.all(`SELECT published_at FROM articles WHERE ${visible()}`);
  const days = new Set(rows.map((r) => new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(new Date(r.published_at))));
  return days.size;
}

export function topicCounts() {
  return Object.fromEntries(q.all(`SELECT topic, COUNT(*) AS n FROM articles WHERE ${visible()} AND topic != '' GROUP BY topic`).map((r) => [r.topic, r.n]));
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
