import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, mailConfigured } from '../config.js';
import { q } from '../db.js';
import { HttpError, rateLimit, sameOrigin, cookie, parseForm } from '../http.js';
import { SESSION_COOKIE, login, logout, csrfOk, userCount } from '../auth.js';
import * as repo from '../repo.js';
import * as users from '../users.js';
import * as registers from '../registers.js';
import * as social from '../social.js';
import * as engine from '../engine/index.js';
import * as view from '../views/admin.js';
import * as ev from '../views/admin-engine.js';
import { lawyerOnlySeverity, editionName } from '../views/admin-parts.js';
import { articlePage, articleUrl } from '../views/public.js';
import { PROMISE, SITE_NAME } from '../views/layout.js';
import { checkTransition, checkWorkshopConfirm, helpOpen } from '../workflow.js';
import { STATUSES, SOCIAL_FORMATS, LANGS, AUDIENCES, EDITIONS, COMPLAINT_KINDS, CANDIDATE_STATUSES, manualSeverityChoices } from '../constants.js';
import { generateAiDrafts } from '../ai.js';
import { dashboard } from '../analytics.js';
import { fromLocalInput } from '../format.js';
import { courtEdit, libraryDropped, libraryStats } from '../library.js';
import { RULES, rulesHash, STAGE_LABELS } from '../gate/index.js';

const uploadDir = () => path.join(config.dataDir, 'uploads');

/** Form bodies that carry a pasted judgment may be large (the intake accepts up to 10 MB of text). */
const JUDGMENT_FORM_LIMIT = 16 * 1024 * 1024;

/** True while the account is on a temporary password an owner gave it (review F21). Missing counts as true. */
const mustChangePassword = (session) => Number(session?.user?.must_change_password) !== 0;

/**
 * Require a signed-in editor. For POSTs also require a same-origin request and a valid CSRF token.
 * limit: a larger body limit, for the forms that carry a pasted judgment.
 * An account on a temporary password reaches nothing but the password page and sign out (review F21): every other
 * page, GET or POST, sends it to /admin/password before the handler runs. temp: true marks those two routes.
 */
function guard(handler, { post = false, limit = 0, temp = false } = {}) {
  return async (ctx) => {
    if (!ctx.session) return { redirect: '/admin/login' };
    if (!temp && mustChangePassword(ctx.session)) return { redirect: '/admin/password' };
    ctx.user = ctx.session.user;
    ctx.csrf = ctx.session.csrf;
    if (post) {
      if (!sameOrigin(ctx.req)) throw new HttpError(403, 'That request did not come from this site.');
      ctx.body = limit ? parseForm(await ctx.raw(limit)) : await ctx.form();
      if (!csrfOk(ctx.session, ctx.body._csrf)) throw new HttpError(403, 'Your session has expired. Go back, reload the page and try again.');
    }
    return handler(ctx);
  };
}

/*
 * Roles (A2, DECISIONS 4). The account is read again from the database for every check, so a change of role,
 * lawyer status or a deactivation counts at once. Lawyer only: is_lawyer = 1 and active = 1. Owner only: role
 * owner and active = 1. The library functions check again themselves; a refusal from either is a 403.
 */
const freshUser = (ctx) => users.getUser(ctx.user?.id);
const lawyerNow = (ctx) => users.isLawyer(freshUser(ctx));
const ownerNow = (ctx) => users.isOwner(freshUser(ctx));
const LAWYER_ONLY = 'Only an account recorded as a lawyer can do this.';
const OWNER_ONLY = 'Only an owner can do this.';

function forbidden(ctx, message, { active = '', back = '' } = {}) {
  return { status: 403, body: view.forbiddenPage({ user: ctx.user, csrf: ctx.csrf, message, active, back }) };
}
/** Wrap a handler so only an active owner reaches it. Used inside guard(), so the CSRF check comes first. */
const ownerOnly = (handler, active = '') => (ctx) => (ownerNow(ctx) ? handler(ctx) : forbidden(ctx, OWNER_ONLY, { active }));

const errText = (err) => String(err && err.message ? err.message : err).replace(/\s+/g, ' ').slice(0, 300);
const intId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
/** One value of a form field. A field sent twice counts as its first value. */
const one = (v) => (Array.isArray(v) ? v[0] : v);
/** Keep only the named fields of a form, as strings, to pass on or to show again after a problem. */
const pick = (body, keys) => Object.fromEntries(keys.map((k) => [k, one(body[k]) === undefined || one(body[k]) === null ? '' : String(one(body[k]))]));
const ticked = (v) => one(v) === '1';

function loadArticle(ctx) {
  const a = repo.getArticle(Number(ctx.params.id));
  if (!a) throw new HttpError(404, 'Article not found.');
  return a;
}

/* ---------- a new photograph for a live article waits for a correction or update note (A28) ---------- */

const pendingKey = (id) => `image_pending_${id}`;
const pendingRx = (id) => new RegExp(`^/media/${id}-[0-9a-f]{12}\\.(?:jpg|png|webp)$`);
/** The uploaded photograph waiting to be applied to an article, or ''. Only a path this code wrote is accepted. */
function pendingImage(a) {
  const p = String(repo.getSetting(pendingKey(a.id), '') || '');
  if (!pendingRx(a.id).test(p)) return '';
  return fs.existsSync(path.join(uploadDir(), path.basename(p))) ? p : '';
}
function dropPending(a) {
  const p = pendingImage(a);
  if (p) fs.rmSync(path.join(uploadDir(), path.basename(p)), { force: true });
  repo.setSetting(pendingKey(a.id), '');
}

/** The judgment sources a person may enter text from for an edition. [] when the registry cannot be read (nothing can be entered). */
function judgmentSources(edition) {
  try {
    return engine.intakeSources(String(edition ?? ''));
  } catch (err) {
    console.error('judgment sources could not be read:', errText(err));
    return [];
  }
}

function editor(ctx, a, extra = {}) {
  const sources = repo.getSources(a.id);
  const flags = repo.getFlags(a.id);
  const next = a.status === 'draft' ? 'source_checked' : a.status === 'source_checked' ? 'reviewed' : null;
  const blockers = next ? checkTransition(a, sources, flags, next, { note: 'x', siteEdition: config.siteEdition }).problems : [];
  const complaints = registers.listComplaints({ articleId: a.id, limit: 20 })
    .map((c) => ({ ...c, kind_label: COMPLAINT_KINDS[c.kind] ? COMPLAINT_KINDS[c.kind].label : c.kind }));
  return view.articleEditor({
    user: ctx.user, csrf: ctx.csrf, article: a, sources, flags, blockers,
    history: repo.getHistory(a.id), revisions: repo.getRevisions(a.id),
    canLawyer: lawyerNow(ctx), siteEdition: config.siteEdition, judgmentSources: judgmentSources(a.edition),
    pendingImage: pendingImage(a), complaints, ...extra,
  });
}
/** The editor again, read fresh, with a status code: for a refusal (403) or a problem (422). */
const editorAt = (ctx, a, status, extra = {}) => ({ status, body: editor(ctx, repo.getArticle(a.id) || a, extra) });

const gateApplied = () => Boolean(repo.getSetting(repo.GATE_APPLIED_SETTING, ''));

function readiness() {
  const s = repo.allSettings();
  const live = q.get(`SELECT COUNT(*) AS n FROM articles WHERE status = 'published' AND is_demo = 0 AND edition = ?`, String(config.siteEdition)).n;
  let notRecorded = null;
  try {
    notRecorded = engine.listSources().filter((x) => x.permission === 'not_recorded');
  } catch (err) {
    console.error('source registry could not be read:', errText(err));
  }
  return [
    { ok: users.lawyerExists(), label: 'A lawyer account exists', how: 'An owner records a lawyer on Users, with a note of what shows they are a lawyer. It counts once that person has signed in and chosen their own password. Until then, stories held for a lawyer cannot move on.' },
    { ok: gateApplied(), label: 'The legal gate applied to existing articles', how: 'An owner reads the dry run on Engine, then applies it. Until then the engine does not run and the register takes nothing down.' },
    {
      ok: Array.isArray(notRecorded) && notRecorded.length === 0,
      label: 'Source permissions recorded',
      how: notRecorded === null
        ? 'The list of judgment sources could not be read.'
        : `Not recorded yet: ${notRecorded.map((x) => x.name).join('; ')}. An owner records them on Engine, Sources.`,
    },
    { ok: config.engine.enabled, optional: true, label: 'Engine enabled', how: 'Optional. Set ENGINE_ENABLED=1 on the server once a lawyer account exists and the legal gate has been applied.' },
    { ok: live > 0, label: 'At least one article approved and published', how: 'Take a draft through source check, review and approval.' },
    { ok: Boolean(s.org_name), label: 'Publisher legal name set', how: 'Settings. Shown on the About and Privacy pages.' },
    { ok: Boolean(s.contact_email), label: 'Public contact email set', how: 'Settings. Used for corrections and personal data requests.' },
    { ok: mailConfigured(), label: 'Email sending configured (confirmation emails, double opt-in)', how: 'Set MAIL_PROVIDER, RESEND_API_KEY and MAIL_FROM on the server, and verify the sending domain.' },
    { ok: config.siteUrl.startsWith('https://'), label: 'Site address uses https', how: 'Set SITE_URL to the public https:// address.' },
    { ok: !config.demoMode, label: 'Preview mode off', how: 'Unset DEMO_MODE on the production server.' },
    { ok: Boolean(s.independence_statement), optional: true, label: 'Independence statement written', how: 'Optional. Shown on About and For lawyers once written in Settings. Until then those pages make no promise about independence.' },
    { ok: helpOpen(s), optional: true, label: 'Legal help enquiries open, with the recipient and their connection to Lawgistics named', how: 'Optional. Until then the page lists public bodies only.' },
    { ok: config.ai.enabled, optional: true, label: 'AI drafting and Bahasa Malaysia translation', how: 'Optional. Set ANTHROPIC_API_KEY. Drafts still need human review.' },
  ];
}

/* ---------- the engine page ---------- */

function engineReadiness() {
  return readiness().slice(0, 4).concat([
    { ok: config.ai.enabled, optional: true, label: 'AI configured', how: 'Optional. Without ANTHROPIC_API_KEY the engine still collects and gates, and scores by its own rules. Its drafts are skeletons for a person to write.' },
  ]);
}

/**
 * A key for what the dry run showed: the rules version and the live articles it says would come down. Applying
 * the gate needs the key the page was shown with, so the confirmation never covers a list the owner did not see.
 */
function gateKey(report) {
  const data = JSON.stringify({ rules: report.rulesHash, down: report.comeDown.map((x) => x.id), applied: report.gate_applied_at || '' });
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 32);
}

/** A candidate's stored findings. A gate column that cannot be read is shown as a finding that holds it (fail closed). */
function candidateFindings(c) {
  const raw = String(c?.gate ?? '');
  if (!raw) return [];
  try {
    if (Array.isArray(JSON.parse(raw))) return engine.storedFindings(c);
  } catch {
    /* fall through */
  }
  return [{ rule_id: '', flag_type: 'other', severity: 'block', message: 'The stored findings could not be read. Treat this candidate as held until the legal gate runs on it again.', evidence: '' }];
}

function engineView(ctx, extra = {}) {
  const wantedEdition = ctx.query.get('edition');
  const edition = wantedEdition && EDITIONS[wantedEdition] ? wantedEdition : '';
  const counts = Object.fromEntries(
    (edition
      ? q.all('SELECT status, COUNT(*) AS n FROM candidates WHERE edition = ? GROUP BY status', edition)
      : q.all('SELECT status, COUNT(*) AS n FROM candidates GROUP BY status')
    ).map((r) => [r.status, r.n]),
  );
  const wanted = ctx.query.get('status');
  const tab = wanted && CANDIDATE_STATUSES[wanted] ? wanted : 'blocked';
  const candidates = engine.listCandidates({ edition: edition || undefined, status: tab, limit: 100 })
    .map((c) => ({ ...c, findings: candidateFindings(c), scores: engine.storedScores(c) }));
  let gate;
  try {
    gate = { report: repo.gateReport() };
  } catch (err) {
    gate = { error: errText(err) };
  }
  let sources = [];
  try {
    sources = engine.listSources();
  } catch (err) {
    console.error('source registry could not be read:', errText(err));
  }
  const runEditions = config.engine.editions.filter((ed) => EDITIONS[ed]);
  return ev.enginePage({
    user: ctx.user, csrf: ctx.csrf, msg: ctx.query.get('msg'),
    noLawyer: !users.lawyerExists(), readiness: engineReadiness(), gate, gateKey: gate.report ? gateKey(gate.report) : '',
    canOwner: ownerNow(ctx), canLawyer: lawyerNow(ctx),
    runs: q.all('SELECT * FROM engine_runs ORDER BY id DESC LIMIT 20'),
    runEditions, locks: Object.fromEntries(runEditions.map((ed) => [ed, engine.lockHeld(ed)])), gateApplied: gateApplied(),
    tab, edition, counts, candidates, sourcesByKey: Object.fromEntries(sources.map((s) => [s.key, s])),
    dropped: libraryDropped(), libraryStats: libraryStats(),
    judgmentSourcesByEdition: Object.fromEntries(Object.keys(EDITIONS).map((ed) => [ed, judgmentSources(ed)])),
    ...extra,
  });
}

function loadCandidate(ctx) {
  const id = intId(ctx.params.id);
  const c = id ? engine.getCandidateMeta(id) : null;
  if (!c) throw new HttpError(404, 'Candidate not found.');
  return c;
}

function candidateView(ctx, c, extra = {}) {
  const fresh = engine.getCandidateMeta(c.id) || c;
  let source = null;
  try {
    source = engine.getSource(fresh.source_key);
  } catch (err) {
    console.error('source could not be read:', errText(err));
  }
  const findings = candidateFindings(fresh);
  return ev.candidatePage({
    user: ctx.user, csrf: ctx.csrf, msg: ctx.query.get('msg'), c: fresh, source,
    findings, scores: engine.storedScores(fresh),
    // The release form posts the keys of the block findings this page shows (F11), so a release covers only those.
    seenKeys: findings.filter((f) => f.severity === 'block').map(engine.findingKey),
    article: fresh.article_id ? repo.getArticle(fresh.article_id) : null, canLawyer: lawyerNow(ctx), noLawyer: !users.lawyerExists(),
    ...extra,
  });
}

/** Sources a person may enter a judgment from, for any edition. [] when the registry cannot be read. */
function intakeSourceList() {
  try {
    return engine.listSources().filter((s) => ['auto_allowed', 'person_only'].includes(s.permission));
  } catch (err) {
    console.error('source registry could not be read:', errText(err));
    return [];
  }
}

const INTAKE_FIELDS = ['edition', 'source_key', 'url', 'citation', 'case_name', 'court', 'decision_date', 'restriction_notice', 'file_numbers', 'parties', 'text'];
const JUDGMENT_FIELDS = ['source_key', 'url', 'citation', 'restriction_notice', 'file_numbers', 'parties'];

/** Log what a drafting started in the background ends with; it never throws into the request. */
function watchBackground(promise, label) {
  if (!promise || typeof promise.then !== 'function') return;
  promise
    .then((r) => {
      if (r && r.ok === false) console.error(`engine: ${label}: ${errText(r.error || (r.problems || []).join(' ') || 'not drafted')}`);
    })
    .catch((err) => console.error(`engine: ${label} failed: ${errText(err)}`));
}

/* ---------- the register ---------- */

const REGISTER_FIELDS = ['edition', 'court', 'case_ref', 'terms', 'order_text', 'source', 'received_at', 'expires_at', 'complaint_id'];
const registerState = (v) => (['active', 'expired', 'removed', 'all'].includes(v) ? v : 'active');

/**
 * A key for what a preview showed: the cleaned entry, the expiry and the articles it would take down. The entry is
 * saved only when the key sent back with the confirmation tick matches a fresh preview (A1 point 4), so a tick
 * never covers an entry, or a list of articles, the person did not see.
 */
function previewKey(p, expires = '') {
  const data = JSON.stringify({ entry: p.entry, expires: String(expires ?? ''), ids: p.articles.map((a) => a.id), regateNow: p.regateNow, short: p.shortTerms });
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 32);
}

function restrictionsView(ctx, extra = {}) {
  const state = registerState(ctx.query.get('state'));
  return ev.restrictionsPage({
    user: ctx.user, csrf: ctx.csrf, msg: ctx.query.get('msg'), list: registers.listRestrictions({ state }), state,
    canLawyer: lawyerNow(ctx), siteEdition: config.siteEdition, ...extra,
  });
}

const dateOnly = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? '')) ? String(v).slice(0, 10) : '');

/** The register entry a complaint opens (A37): filled in from the complaint and its article, for a person to complete. */
function prefillFromComplaint(id) {
  const c = intId(id) ? registers.getComplaint(id) : null;
  const spec = c ? COMPLAINT_KINDS[c.kind] : null;
  if (!c || !spec || !spec.prefillRestriction) return {};
  const a = c.article_id ? repo.getArticle(c.article_id) : null;
  let caseRef = a ? String(a.case_ref ?? '') : '';
  if (a && a.candidate_id !== null && a.candidate_id !== undefined) {
    const cand = engine.getCandidateMeta(a.candidate_id);
    if (cand && cand.citation) caseRef = cand.citation;
  }
  return {
    edition: a ? a.edition : config.siteEdition, court: a ? String(a.court ?? '') : '', case_ref: caseRef, terms: '',
    order_text: c.summary, source: `${spec.label}${c.from_name ? ` from ${c.from_name}` : ''}, received ${c.received_at}`,
    received_at: dateOnly(c.received_at), complaint_id: String(c.id),
  };
}

/* ---------- complaints ---------- */

const complaintStatus = (v) => (['open', 'closed', 'all'].includes(v) ? v : 'open');
const COMPLAINT_FIELDS = ['kind', 'article_id', 'take_down_now', 'summary', 'from_name', 'received_at'];
function complaintsView(ctx, extra = {}) {
  const status = complaintStatus(ctx.query.get('status'));
  const articleId = intId(ctx.query.get('article')) || '';
  return ev.complaintsPage({
    user: ctx.user, csrf: ctx.csrf, msg: ctx.query.get('msg'), status, articleId,
    list: registers.listComplaints({ status: status === 'all' ? undefined : status, articleId: articleId || undefined }),
    articles: repo.adminArticles().map((a) => ({ id: a.id, title: a.title, status: a.status })), ...extra,
  });
}

/* ---------- users ---------- */

const usersView = (ctx, extra = {}) =>
  ev.usersPage({ user: ctx.user, csrf: ctx.csrf, msg: ctx.query.get('msg'), list: users.listUsers(), minPassword: users.MIN_PASSWORD_LENGTH, ...extra });

/** The answer to a users.js change: 403 when refused for the role, 422 with the problems, or back to the list. */
function userResult(ctx, res, anchor = '') {
  if (res.forbidden) return forbidden(ctx, (res.problems && res.problems[0]) || OWNER_ONLY, { active: 'users' });
  if (!res.ok) return { status: 422, body: usersView(ctx, { problems: res.problems }) };
  return { redirect: `/admin/users?msg=user_saved${anchor}` };
}

/* ---------- settings ---------- */

const settingsView = (ctx, extra = {}) =>
  view.settingsPage({ user: ctx.user, csrf: ctx.csrf, settings: repo.allSettings(), msg: ctx.query.get('msg'), canOwner: ownerNow(ctx), engine: config.engine, ...extra });

export function registerAdmin(router) {
  /* session */

  router.get('/admin/login', (ctx) => (ctx.session ? { redirect: '/admin' } : { status: 200, body: view.loginPage({ noUsers: userCount() === 0 }) }));

  router.post('/admin/login', async (ctx) => {
    if (!sameOrigin(ctx.req)) throw new HttpError(403, 'That request did not come from this site.');
    if (!rateLimit(`login:${ctx.ip}`, 6, 10 * 60 * 1000)) return { status: 429, body: view.loginPage({ problem: 'Too many attempts. Wait ten minutes and try again.' }) };
    const form = await ctx.form();
    const res = login(form.email, form.password);
    if (!res) return { status: 401, body: view.loginPage({ problem: 'That email and password do not match an editor account.' }) };
    return { redirect: '/admin', headers: { 'Set-Cookie': cookie(SESSION_COOKIE, res.token, { maxAge: res.maxAge }) } };
  });

  router.post('/admin/logout', guard((ctx) => {
    logout(ctx.cookies[SESSION_COOKIE]);
    return { redirect: '/admin/login', headers: { 'Set-Cookie': cookie(SESSION_COOKIE, '', { maxAge: 0 }) } };
  }, { post: true, temp: true }));

  /*
   * Choose your own password (review F21). An account an owner made, or one that has not chosen its own password
   * since this check was added, is sent here first and reaches nothing else until it has. Anyone signed in may use
   * it later to change their password; every other session of the account is then signed out.
   */
  const passwordView = (ctx, extra = {}) =>
    view.passwordPage({ user: ctx.user, csrf: ctx.csrf, mustChange: mustChangePassword(ctx.session), lawyerOnHold: Number(freshUser(ctx)?.is_lawyer) === 1, ...extra });

  router.get('/admin/password', guard((ctx) => ({ status: 200, body: passwordView(ctx) }), { temp: true }));

  router.post('/admin/password', guard((ctx) => {
    if (!rateLimit(`password:${ctx.user.id}`, 6, 10 * 60 * 1000)) return { status: 429, body: passwordView(ctx, { problems: ['Too many attempts. Wait ten minutes and try again.'] }) };
    const res = users.changeOwnPassword(ctx.user.id, { current: one(ctx.body.current), next: one(ctx.body.next), repeat: one(ctx.body.repeat) }, { keepToken: ctx.cookies[SESSION_COOKIE] });
    if (!res.ok) return { status: 422, body: passwordView(ctx, { problems: res.problems }) };
    return { redirect: '/admin?msg=password' };
  }, { post: true, temp: true }));

  /* dashboard */

  router.get('/admin', guard((ctx) => {
    const counts = Object.fromEntries(q.all('SELECT status, COUNT(*) AS n FROM articles GROUP BY status').map((r) => [r.status, r.n]));
    return {
      status: 200,
      body: view.dashboardPage({ user: ctx.user, csrf: ctx.csrf, d: dashboard(30), counts, readiness: readiness(), msg: ctx.query.get('msg'), noLawyer: !users.lawyerExists() }),
    };
  }));

  /* articles */

  router.get('/admin/articles', guard((ctx) => {
    const filter = STATUSES.includes(ctx.query.get('status')) ? ctx.query.get('status') : '';
    return { status: 200, body: view.articlesPage({ user: ctx.user, csrf: ctx.csrf, articles: repo.adminArticles(), filter, msg: ctx.query.get('msg') }) };
  }));

  router.post('/admin/articles', guard((ctx) => {
    const a = repo.createArticle({ kind: one(ctx.body.kind), author: ctx.user.name, slug: repo.placeholderSlug() }, ctx.user);
    return { redirect: `/admin/articles/${a.id}?msg=created` };
  }, { post: true }));

  router.get('/admin/articles/:id', guard((ctx) => ({ status: 200, body: editor(ctx, loadArticle(ctx), { msg: ctx.query.get('msg') }) })));

  router.post('/admin/articles/:id', guard((ctx) => {
    const a = loadArticle(ctx);
    const input = { ...ctx.body };
    // A draft that still has its placeholder address takes its address from the headline.
    if (a.status === 'draft' && !a.published_at && (!input.slug || repo.isPlaceholderSlug(input.slug)) && input.title) input.slug = input.title;
    const res = repo.updateArticle(a.id, input, ctx.user, { revisionKind: one(ctx.body.revision_kind), revisionNote: one(ctx.body.revision_note) });
    if (!res.ok) return { status: 422, body: editor(ctx, a, { values: { ...a, ...ctx.body }, problems: res.problems }) };
    return { redirect: `/admin/articles/${a.id}?msg=${res.takenDown ? 'takendown' : res.sentBack ? 'sentback' : 'saved'}` };
  }, { post: true }));

  router.post('/admin/articles/:id/transition', guard((ctx) => {
    const a = loadArticle(ctx);
    const to = String(one(ctx.body.to) || '');
    const res = repo.transitionArticle(a.id, to, { note: one(ctx.body.note), approve: ticked(ctx.body.approve), scheduledFor: fromLocalInput(one(ctx.body.scheduled_for)) }, ctx.user);
    if (!res.ok) return editorAt(ctx, a, 422, { problems: res.problems });
    return { redirect: `/admin/articles/${a.id}?msg=moved` };
  }, { post: true }));

  router.post('/admin/articles/:id/sources', guard((ctx) => {
    const a = loadArticle(ctx);
    const res = repo.addSource(a.id, ctx.body, ctx.user);
    if (!res.ok) return { status: 422, body: editor(ctx, a, { problems: res.problems }) };
    return { redirect: `/admin/articles/${a.id}?msg=source#sources` };
  }, { post: true }));
  router.post('/admin/articles/:id/sources/:sid/check', guard((ctx) => {
    const a = loadArticle(ctx);
    repo.setSourceChecked(a.id, Number(ctx.params.sid), ticked(ctx.body.checked), ctx.user);
    return { redirect: `/admin/articles/${a.id}?msg=source#sources` };
  }, { post: true }));
  router.post('/admin/articles/:id/sources/:sid/delete', guard((ctx) => {
    const a = loadArticle(ctx);
    repo.deleteSource(a.id, Number(ctx.params.sid), ctx.user);
    return { redirect: `/admin/articles/${a.id}?msg=source#sources` };
  }, { post: true }));

  /*
   * Raise a check by hand. The form offers "type:severity" choices at or above the floor for the type (A37); a
   * choice that is not offered for the type is raised as lawyer (fail closed), and repo.addFlag applies the floor
   * again.
   */
  router.post('/admin/articles/:id/flags', guard((ctx) => {
    const a = loadArticle(ctx);
    const m = /^([a-z_]+):([a-z]+)$/.exec(String(one(ctx.body.flag_choice) ?? ''));
    const type = m ? m[1] : String(one(ctx.body.flag_type) ?? '');
    const wanted = m ? m[2] : 'lawyer';
    const severity = manualSeverityChoices(type).includes(wanted) ? wanted : 'lawyer';
    const res = repo.addFlag(a.id, type, one(ctx.body.note), ctx.user, { severity, evidence: String(one(ctx.body.evidence) ?? '') });
    if (!res.ok) return editorAt(ctx, a, 422, { problems: res.problems });
    return { redirect: `/admin/articles/${a.id}?msg=${res.takenDown ? 'takendown' : 'flag'}#checks` };
  }, { post: true }));

  /** Resolve a check. A block, lawyer or redact check (or one of unknown severity) needs a lawyer: 403 for anyone else. */
  router.post('/admin/articles/:id/flags/:fid/resolve', guard((ctx) => {
    const a = loadArticle(ctx);
    const fid = Number(ctx.params.fid);
    const f = repo.getFlags(a.id).find((x) => x.id === fid);
    if (!f) throw new HttpError(404, 'Check not found.');
    if (lawyerOnlySeverity(f.severity) && !lawyerNow(ctx)) return editorAt(ctx, a, 403, { problems: ['Only a lawyer can resolve this check.'] });
    const res = repo.resolveFlag(a.id, fid, one(ctx.body.note), ctx.user);
    if (res.forbidden) return editorAt(ctx, a, 403, { problems: res.problems });
    if (!res.ok) return editorAt(ctx, a, 422, { problems: res.problems });
    return { redirect: `/admin/articles/${a.id}?msg=flag#checks` };
  }, { post: true }));

  /** Take a live article down. Anyone signed in may; a reason is required and becomes a check. */
  router.post('/admin/articles/:id/takedown', guard((ctx) => {
    const a = loadArticle(ctx);
    const res = repo.takeDown(a.id, ctx.user, one(ctx.body.reason));
    if (!res.ok) return editorAt(ctx, a, 422, { problems: res.problems });
    return { redirect: `/admin/articles/${a.id}?msg=takendown#checks` };
  }, { post: true }));

  /** "Run the legal gate on the judgment" for an article written by hand (DECISIONS 3, A25). */
  router.post('/admin/articles/:id/judgment', guard((ctx) => {
    const a = loadArticle(ctx);
    const fields = pick(ctx.body, JUDGMENT_FIELDS);
    const text = String(one(ctx.body.text) ?? '');
    const res = engine.runGateOnJudgment(a.id, text, fields, ctx.user);
    if (!res.ok) return editorAt(ctx, a, 422, { problems: res.problems, judgmentValues: { ...fields, text } });
    return { redirect: `/admin/articles/${a.id}?msg=${res.takenDown ? 'judgment_down' : 'judgment'}#checks` };
  }, { post: true, limit: JUDGMENT_FORM_LIMIT }));

  /** A new address for an article that was published and taken down (A28). Lawyer only. */
  router.post('/admin/articles/:id/reslug', guard((ctx) => {
    const a = loadArticle(ctx);
    if (!lawyerNow(ctx)) return editorAt(ctx, a, 403, { problems: ['Only a lawyer can give a taken-down article a new address.'] });
    const res = repo.reslugArticle(a.id, ctx.user, { slug: one(ctx.body.slug) });
    if (res.forbidden) return editorAt(ctx, a, 403, { problems: res.problems });
    if (!res.ok) return editorAt(ctx, a, 422, { problems: res.problems });
    return { redirect: `/admin/articles/${a.id}?msg=reslugged#address` };
  }, { post: true }));

  /*
   * Image upload: raw image bytes in the body, CSRF token in a header (sent by admin.js). On a published article
   * the photograph is kept aside until someone applies it with a correction or update note (A28), because the
   * upload itself cannot carry the note.
   */
  router.post('/admin/articles/:id/image', async (ctx) => {
    if (!ctx.session) throw new HttpError(401, 'Sign in again.');
    if (!sameOrigin(ctx.req) || !csrfOk(ctx.session, ctx.req.headers['x-csrf'])) throw new HttpError(403, 'Your session has expired. Reload the page.');
    if (mustChangePassword(ctx.session)) throw new HttpError(403, 'Choose your own password first, at /admin/password.');
    ctx.user = ctx.session.user;
    const a = loadArticle(ctx);
    const buf = await ctx.raw(5 * 1024 * 1024);
    const ext =
      buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'jpg'
      : buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'png'
      : buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp'
      : '';
    if (!ext) throw new HttpError(415, 'Upload a JPEG, PNG or WebP image.');
    fs.mkdirSync(uploadDir(), { recursive: true });
    const name = `${a.id}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(uploadDir(), name), buf);
    const json = (status, data) => ({ status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    if (a.status === 'published') {
      dropPending(a);
      repo.setSetting(pendingKey(a.id), `/media/${name}`);
      repo.logHistory(a.id, ctx.user, 'image uploaded', 'Not shown yet: it is applied with a correction or update note.');
      return json(200, { ok: true, pending: true });
    }
    const res = repo.setArticleImage(a.id, `/media/${name}`, ctx.user);
    if (!res.ok) {
      fs.rmSync(path.join(uploadDir(), name), { force: true });
      return json(422, { ok: false, problems: res.problems });
    }
    return json(200, { ok: true });
  });
  router.post('/admin/articles/:id/image/apply', guard((ctx) => {
    const a = loadArticle(ctx);
    const p = pendingImage(a);
    if (!p) return editorAt(ctx, a, 422, { problems: ['There is no new photograph waiting. Upload it again.'] });
    const res = repo.setArticleImage(a.id, p, ctx.user, { revisionKind: one(ctx.body.revision_kind), revisionNote: one(ctx.body.revision_note) });
    if (!res.ok) return editorAt(ctx, a, 422, { problems: res.problems });
    repo.setSetting(pendingKey(a.id), '');
    const msg = res.takenDown ? 'image_down' : a.status === 'published' ? 'image_applied' : res.sentBack ? 'sentback' : 'saved';
    return { redirect: `/admin/articles/${a.id}?msg=${msg}` };
  }, { post: true }));
  router.post('/admin/articles/:id/image/discard', guard((ctx) => {
    const a = loadArticle(ctx);
    dropPending(a);
    return { redirect: `/admin/articles/${a.id}?msg=image_discarded` };
  }, { post: true }));
  router.post('/admin/articles/:id/image/remove', guard((ctx) => {
    const a = loadArticle(ctx);
    const res = repo.setArticleImage(a.id, '', ctx.user);
    if (!res.ok) return editorAt(ctx, a, 422, { problems: res.problems });
    return { redirect: `/admin/articles/${a.id}?msg=${res.sentBack ? 'sentback' : 'saved'}` };
  }, { post: true }));

  router.post('/admin/articles/:id/delete', guard((ctx) => {
    const a = loadArticle(ctx);
    const res = repo.deleteArticle(a.id);
    if (!res.ok) return { status: 422, body: editor(ctx, a, { problems: res.problems }) };
    dropPending(a);
    return { redirect: '/admin/articles?msg=deleted' };
  }, { post: true }));

  router.get('/admin/articles/:id/preview', guard((ctx) => {
    const a = loadArticle(ctx);
    const body = articlePage({
      article: a, sources: repo.getSources(a.id), revisions: repo.getRevisions(a.id), related: [], topics: repo.populatedTopics(),
      preview: `Editorial preview. Status: ${a.status.replace('_', ' ')}. ${a.status === 'published' ? '' : 'Not visible to the public.'}`,
    });
    return { status: 200, body };
  }));

  /* social drafts */

  const socialLang = (v) => (LANGS[v] ? v : 'en');
  const socialAllowed = (a) => ['reviewed', 'scheduled', 'published'].includes(a.status);
  const socialView = (ctx, a, lang, extra = {}) =>
    view.socialPage({ user: ctx.user, csrf: ctx.csrf, article: a, drafts: repo.getSocialDrafts(a.id), lang, aiEnabled: config.ai.enabled, ...extra });

  router.get('/admin/articles/:id/social', guard((ctx) => {
    const a = loadArticle(ctx);
    if (!socialAllowed(a)) return { redirect: `/admin/articles/${a.id}` };
    return { status: 200, body: socialView(ctx, a, socialLang(ctx.query.get('lang')), { msg: ctx.query.get('msg') }) };
  }));

  /** Generate drafts: saved unreviewed and gated at once (A29). A draft the gate holds cannot be marked reviewed. */
  router.post('/admin/articles/:id/social/generate', guard(async (ctx) => {
    const a = loadArticle(ctx);
    const lang = socialLang(one(ctx.body.lang));
    if (!socialAllowed(a)) return { status: 422, body: editor(ctx, a, { problems: ['Social drafts can be generated once the article has been reviewed.'] }) };
    const url = `${config.siteUrl}${articleUrl(a)}?utm_source=newsletter&utm_medium=email`;
    let drafts;
    let origin = 'template';
    if (one(ctx.body.engine) === 'ai') {
      // generateAiDrafts brings the checks up to date and refuses (422) while one is open or the source does not allow AI.
      const res = await generateAiDrafts(a, lang, url);
      if (!res.ok) {
        const current = repo.getArticle(a.id) || a;
        return { status: res.refused ? 422 : 502, body: socialView(ctx, current, lang, { problems: res.problems || [res.error] }) };
      }
      drafts = res.drafts;
      origin = 'ai';
    } else {
      drafts = social.generateTemplateDrafts(a, lang, url);
    }
    const saved = social.saveSocialDrafts(a.id, lang, drafts, { origin, translated: lang === 'en' || origin === 'ai' });
    if (!saved.ok) return { status: 422, body: socialView(ctx, a, lang, { problems: saved.problems }) };
    repo.logHistory(a.id, ctx.user, 'social drafts generated', `${LANGS[lang]}, ${origin === 'ai' ? 'AI draft' : 'template'}${saved.held.length ? `. The legal gate holds ${saved.held.length}.` : ''}`);
    return { redirect: `/admin/articles/${a.id}/social?lang=${lang}&msg=${saved.held.length ? 'generated_held' : 'generated'}` };
  }, { post: true }));

  router.post('/admin/articles/:id/social/save', guard((ctx) => {
    const a = loadArticle(ctx);
    const lang = socialLang(one(ctx.body.lang));
    const wantedFormat = String(one(ctx.body.format) ?? '');
    const format = SOCIAL_FORMATS[wantedFormat] ? wantedFormat : '';
    const markReviewed = ticked(ctx.body.mark_reviewed);
    const res = format
      ? social.editSocialDraft(a.id, lang, format, one(ctx.body.content), { markReviewed, markTranslated: ticked(ctx.body.mark_translated) }, ctx.user)
      : { ok: false, problems: ['Unknown format.'] };
    if (!res.ok) return { status: 422, body: socialView(ctx, a, lang, { problems: res.problems }) };
    if (markReviewed) repo.logHistory(a.id, ctx.user, 'social draft reviewed', `${LANGS[lang]} ${SOCIAL_FORMATS[format]}`);
    return { redirect: `/admin/articles/${a.id}/social?lang=${lang}&msg=saved#${format}` };
  }, { post: true }));

  router.get('/admin/articles/:id/social/carousel', guard((ctx) => {
    const a = loadArticle(ctx);
    const lang = socialLang(ctx.query.get('lang'));
    const draft = repo.getSocialDraft(a.id, lang, 'carousel');
    if (!draft) return { redirect: `/admin/articles/${a.id}/social?lang=${lang}` };
    return { status: 200, body: view.carouselPreview({ article: a, draft, lang }) };
  }));

  /* newsletter */

  router.get('/admin/newsletter', guard((ctx) => {
    const articles = q.all(
      `SELECT * FROM articles WHERE status = 'published' AND edition = ? ${config.demoMode ? '' : 'AND is_demo = 0'} ORDER BY published_at DESC LIMIT 40`,
      String(config.siteEdition),
    );
    const selected = ctx.query.getAll('a').map(Number).filter((id) => articles.some((a) => a.id === id));
    // The practitioner edition: the latest additions to the case library, for subscribers who said they are lawyers.
    const withEdit = ctx.query.get('edit') === '1';
    const edit = withEdit ? courtEdit(5) : [];
    let composed = null;
    if (withEdit && !edit.length && !selected.length) {
      composed = { warnings: ['The case library index could not be read, so The Court Edit cannot be composed right now. Try again later.'], subject: '', text: '' };
    } else if (selected.length || edit.length) {
      const warnings = [];
      const parts = articles.filter((a) => selected.includes(a.id)).map((a) => {
        const d = repo.getSocialDraft(a.id, 'en', 'newsletter');
        const url = `${config.siteUrl}${articleUrl(a)}?utm_source=newsletter&utm_medium=email`;
        // Only a reviewed paragraph the legal gate passes is used (A29).
        if (social.usableSocialDraft(d)) return d.content;
        if (d && d.review_status === 'reviewed') warnings.push(`"${a.title}" has a reviewed newsletter paragraph, but the legal gate holds it. The summary is used instead; review it before sending.`);
        else warnings.push(`"${a.title}" has no reviewed newsletter paragraph. The summary is used instead; review it before sending.`);
        return `${a.title}. ${a.dek} Read the full update: ${url}`;
      });
      if (withEdit && !edit.length) warnings.push('The case library index could not be read, so The Court Edit is not included.');
      const editLines = edit.length
        ? ['THE COURT EDIT', 'Recent decisions added to the Lawgistics case library.', '', ...edit.flatMap((d) => [`${d.headline || d.title}`, `${d.title}. ${d.court}${d.decided ? `, decided ${d.decided}` : ''}.${d.outcome ? ` ${d.outcome}.` : ''}`, d.url, '']), `Search the library: ${config.libraryUrl}`, '']
        : [];
      const first = articles.find((a) => selected.includes(a.id));
      composed = {
        warnings,
        subject: first ? (selected.length > 1 ? `${first.title} (and ${selected.length - 1} more)` : first.title) : `The Court Edit: ${edit.length} recent decisions`,
        text: [
          SITE_NAME, PROMISE, '', ...parts.flatMap((p) => [p, '']), ...editLines,
          'This is general information, not legal advice. One court decision on its own facts does not decide your situation.',
          '', `You are receiving this because you subscribed at ${config.siteUrl}.`, 'Unsubscribe: [insert your email provider\'s unsubscribe link]',
        ].join('\n'),
      };
    }
    return { status: 200, body: view.newsletterAdminPage({ user: ctx.user, csrf: ctx.csrf, subscribers: repo.listSubscribers(), articles, selected, withEdit, composed, msg: ctx.query.get('msg') }) };
  }));

  router.get('/admin/subscribers.csv', guard((ctx) => {
    const cell = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
      return `"${s.replace(/"/g, '""')}"`;
    };
    // ?audience=lawyer exports one reader type; ?audience=none exports those who did not say.
    const want = ctx.query.get('audience');
    if (want && want !== 'none' && !AUDIENCES[want]) throw new HttpError(400, 'Unknown reader type for the export.');
    const rows = repo.listSubscribers().filter((s) => s.status === 'subscribed' && (!want || (want === 'none' ? !s.audience : s.audience === want)));
    const csv = [
      ['email', 'topics', 'reading_as', 'subscribed_at', 'unsubscribe_url', 'preferences_url'].join(','),
      ...rows.map((s) => [s.email, s.topics, AUDIENCES[s.audience] || '', s.confirmed_at || s.created_at, `${config.siteUrl}/newsletter/unsubscribe?token=${s.token}`, `${config.siteUrl}/newsletter/preferences?token=${s.token}`].map(cell).join(',')),
    ].join('\r\n');
    return { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="lawgistics-subscribers.csv"' }, body: csv };
  }));

  router.post('/admin/subscribers/:id/delete', guard((ctx) => {
    repo.deleteSubscriber(Number(ctx.params.id));
    return { redirect: '/admin/newsletter?msg=deleted' };
  }, { post: true }));

  /* the engine (DESIGN.md "Admin pages") */

  router.get('/admin/engine', guard((ctx) => ({ status: 200, body: engineView(ctx) })));

  /**
   * Run the engine for an edition. A dry run works at any time and changes nothing. A real run needs the legal gate
   * applied to existing articles, an edition the server runs (ENGINE_EDITIONS) and a free lock; it runs in the
   * background and the page says so at once.
   */
  router.post('/admin/engine/run', guard(async (ctx) => {
    const edition = String(one(ctx.body.edition) ?? '').toUpperCase();
    const refuse = (problem) => ({ status: 422, body: engineView(ctx, { problems: [problem] }) });
    if (!EDITIONS[edition]) return refuse('Choose an edition.');
    if (ticked(ctx.body.dry_run)) {
      const res = await engine.runEngine({ edition, dryRun: true });
      if (!res.ok) return refuse(res.error || 'The dry run could not be made.');
      return { status: 200, body: engineView(ctx, { dryRun: res.report }) };
    }
    if (!config.engine.editions.includes(edition)) return refuse(`The engine is not set to run the ${editionName(edition)} edition. ENGINE_EDITIONS on the server lists the editions it runs.`);
    if (!gateApplied()) return refuse('The legal gate has not been applied to existing articles yet. An owner reads the dry run and applies it first.');
    if (engine.lockHeld(edition)) return refuse(`A run for the ${editionName(edition)} edition is already in progress.`);
    engine.runEngine({ edition, trigger: 'manual', startedBy: ctx.user.name })
      .then((r) => {
        if (!r.ok) console.error(`engine: the ${edition} run started from the workspace ended: ${errText(r.error || r.status || 'not finished')}`);
      })
      .catch((err) => console.error(`engine: the ${edition} run started from the workspace failed: ${errText(err)}`));
    return { redirect: '/admin/engine?msg=run_started#run' };
  }, { post: true }));

  /**
   * "Apply the legal gate to existing articles" (A1, DECISIONS 8). Owner only. The tick and the key of the dry run
   * the owner was shown are both required; when the list has changed since, the page shows it again.
   */
  router.post('/admin/engine/apply-gate', guard(ownerOnly((ctx) => {
    let report;
    try {
      report = repo.gateReport();
    } catch (err) {
      return { status: 422, body: engineView(ctx, { problems: [`The dry run could not be made, so the legal gate was not applied: ${errText(err)}`] }) };
    }
    if (String(one(ctx.body.seen) ?? '') !== gateKey(report)) {
      return { status: 422, body: engineView(ctx, { problems: ['What the legal gate would take down has changed since the page was loaded. Read the list again, then confirm.'] }) };
    }
    if (!ticked(ctx.body.confirm)) return { status: 422, body: engineView(ctx, { problems: ['Tick the box to confirm you have read the list.'] }) };
    const res = repo.applyGateToExisting(ctx.user);
    if (res.forbidden) return forbidden(ctx, res.problems[0], { active: 'engine' });
    if (!res.ok) return { status: 422, body: engineView(ctx, { problems: res.problems }) };
    return { redirect: '/admin/engine?msg=gate_applied#gate' };
  }, 'engine'), { post: true }));

  /* candidates */

  router.get('/admin/engine/candidates/:id', guard((ctx) => ({ status: 200, body: candidateView(ctx, loadCandidate(ctx)) })));

  router.post('/admin/engine/candidates/:id/draft', guard((ctx) => {
    const c = loadCandidate(ctx);
    const res = engine.startDraft(c.id, ctx.user);
    if (!res.ok) return { status: 422, body: candidateView(ctx, c, { problems: res.problems }) };
    watchBackground(res.background, `drafting candidate ${c.id}`);
    return { redirect: `/admin/engine/candidates/${c.id}?msg=drafting` };
  }, { post: true }));

  router.post('/admin/engine/candidates/:id/dismiss', guard((ctx) => {
    const c = loadCandidate(ctx);
    const res = engine.dismissCandidate(c.id, one(ctx.body.reason), ctx.user);
    if (!res.ok) return { status: 422, body: candidateView(ctx, c, { problems: res.problems }) };
    return { redirect: `/admin/engine/candidates/${c.id}?msg=dismissed` };
  }, { post: true }));

  /**
   * Release a held candidate (A9, A30). Lawyer only. "What may not be published" is required and goes on the
   * register; the live articles, social drafts and library entries are then checked against it.
   */
  router.post('/admin/engine/candidates/:id/release', guard((ctx) => {
    const c = loadCandidate(ctx);
    const releaseValues = pick(ctx.body, ['note', 'may_not_publish', 'instruction']);
    if (!lawyerNow(ctx)) return forbidden(ctx, 'Only a lawyer can release a candidate the legal gate holds.', { active: 'engine', back: `/admin/engine/candidates/${c.id}` });
    // The finding keys the page displayed, when the form posts them (seen_key); otherwise the findings stored on the
    // candidate, which its page shows. A block finding outside them refuses the release (F11).
    const seen = ctx.body.seen_key === undefined ? {} : { seen_keys: [ctx.body.seen_key].flat() };
    const res = engine.releaseCandidate(c.id, { ...releaseValues, ...seen }, ctx.user);
    if (res.forbidden) return forbidden(ctx, res.problems[0], { active: 'engine', back: `/admin/engine/candidates/${c.id}` });
    if (!res.ok) return { status: 422, body: candidateView(ctx, c, { problems: res.problems, releaseValues }) };
    try {
      const after = registers.applyRegisterChange(c.edition, ctx.user);
      for (const e of after.errors || []) console.error(`register: after releasing candidate ${c.id}: ${e}`);
    } catch (err) {
      console.error(`register: after releasing candidate ${c.id}, the checks could not run: ${errText(err)}`);
    }
    return { redirect: `/admin/engine/candidates/${c.id}?msg=released` };
  }, { post: true }));

  /* manual intake (A11, A25): it answers at once; drafting runs in the background */

  router.get('/admin/engine/intake', guard((ctx) => ({
    status: 200,
    body: ev.intakePage({ user: ctx.user, csrf: ctx.csrf, msg: ctx.query.get('msg'), sources: intakeSourceList(), siteEdition: config.siteEdition }),
  })));

  router.post('/admin/engine/intake', guard((ctx) => {
    const values = pick(ctx.body, INTAKE_FIELDS);
    const res = engine.intakeManual(values, ctx.user);
    if (!res.ok) {
      return { status: 422, body: ev.intakePage({ user: ctx.user, csrf: ctx.csrf, values, problems: res.problems, sources: intakeSourceList(), siteEdition: config.siteEdition }) };
    }
    watchBackground(res.background, `drafting candidate ${res.candidate.id}`);
    const msg = res.duplicate ? 'duplicate' : res.blocked ? 'held' : res.drafting ? 'drafting' : 'entered';
    return { redirect: `/admin/engine/candidates/${res.candidate.id}?msg=${msg}` };
  }, { post: true, limit: JUDGMENT_FORM_LIMIT }));

  /* sources: owners record what may be done with each */

  const sourcesView = (ctx, extra = {}) =>
    ev.sourcesPage({ user: ctx.user, csrf: ctx.csrf, msg: ctx.query.get('msg'), sources: engine.listSources(), canOwner: ownerNow(ctx), ...extra });

  router.get('/admin/engine/sources', guard((ctx) => ({ status: 200, body: sourcesView(ctx) })));

  router.post('/admin/engine/sources/:key', guard(ownerOnly((ctx) => {
    const src = engine.getSource(ctx.params.key);
    if (!src) throw new HttpError(404, 'That source is not in the registry.');
    const b = ctx.body;
    const input = { permission: String(one(b.permission) ?? ''), ai_allowed: ticked(b.ai_allowed), note: String(one(b.note) ?? '') };
    // A feed's switch, address and hosts are on the form only for a feed; an unticked switch then means off.
    if (ticked(b.has_enabled)) {
      input.enabled = ticked(b.enabled);
      input.feed_url = String(one(b.feed_url) ?? '');
      input.allowed_hosts = String(one(b.allowed_hosts) ?? '');
    }
    const res = engine.recordPermission(src.key, input, ctx.user);
    if (res.forbidden) return forbidden(ctx, res.problems[0], { active: 'engine' });
    if (!res.ok) {
      const values = { [src.key]: pick(b, ['permission', 'ai_allowed', 'enabled', 'feed_url', 'allowed_hosts', 'note']) };
      return { status: 422, body: sourcesView(ctx, { problems: res.problems, values }) };
    }
    return { redirect: `/admin/engine/sources?msg=permission#source-${res.source.key}` };
  }, 'engine'), { post: true }));

  /* rules: read only */

  router.get('/admin/engine/rules', guard((ctx) => ({
    status: 200,
    body: ev.rulesPage({ user: ctx.user, csrf: ctx.csrf, rules: RULES, rulesHash: rulesHash(), stageLabels: STAGE_LABELS }),
  })));

  /* the restrictions register (A1 point 4, A26) */

  router.get('/admin/restrictions', guard((ctx) => {
    const values = ctx.query.get('complaint') ? prefillFromComplaint(ctx.query.get('complaint')) : {};
    return { status: 200, body: restrictionsView(ctx, { values }) };
  }));

  /** Show what an entry would take down. Nothing is saved; the page then offers the tick and the save button. */
  router.post('/admin/restrictions/preview', guard((ctx) => {
    const values = pick(ctx.body, REGISTER_FIELDS);
    if (values.expires_at && !lawyerNow(ctx)) {
      return forbidden(ctx, 'Only a lawyer can set an expiry date. Leave it empty: a lawyer can add one later.', { active: 'restrictions', back: '/admin/restrictions#add' });
    }
    const preview = registers.previewRestriction(values);
    if (!preview.ok) return { status: 422, body: restrictionsView(ctx, { values, problems: preview.problems }) };
    return { status: 200, body: restrictionsView(ctx, { values, preview, previewKey: previewKey(preview, values.expires_at) }) };
  }, { post: true }));

  /** Save an entry: only with the tick, and only when the preview the person saw is still what it would do. */
  router.post('/admin/restrictions', guard((ctx) => {
    const values = pick(ctx.body, REGISTER_FIELDS);
    if (values.expires_at && !lawyerNow(ctx)) {
      return forbidden(ctx, 'Only a lawyer can set an expiry date. Leave it empty: a lawyer can add one later.', { active: 'restrictions', back: '/admin/restrictions#add' });
    }
    const preview = registers.previewRestriction(values);
    if (!preview.ok) return { status: 422, body: restrictionsView(ctx, { values, problems: preview.problems }) };
    const key = previewKey(preview, values.expires_at);
    if (String(one(ctx.body.preview_key) ?? '') !== key) {
      return {
        status: 422,
        body: restrictionsView(ctx, { values, preview, previewKey: key, problems: ['The entry, or what it takes down, is not what the preview showed. Read this preview, then tick the box again.'] }),
      };
    }
    const res = registers.addRestriction(values, ctx.user, { confirmed: ticked(ctx.body.confirm), confirmedShort: ticked(ctx.body.confirm_short) });
    if (res.forbidden) return forbidden(ctx, res.problems[0], { active: 'restrictions', back: '/admin/restrictions#add' });
    if (!res.ok) {
      const shown = res.preview || preview;
      return { status: 422, body: restrictionsView(ctx, { values, preview: shown, previewKey: shown.ok ? previewKey(shown, values.expires_at) : '', problems: res.problems }) };
    }
    for (const e of res.errors || []) console.error(`register: after adding entry ${res.restriction.id}: ${e}`);
    return { redirect: `/admin/restrictions?msg=${(res.takenDown || []).length ? 'restriction' : 'restriction_none'}#entry-${res.restriction.id}` };
  }, { post: true }));

  router.post('/admin/restrictions/:id/expiry', guard((ctx) => {
    if (!lawyerNow(ctx)) return forbidden(ctx, 'Only a lawyer can set or change an expiry date.', { active: 'restrictions', back: '/admin/restrictions' });
    const id = intId(ctx.params.id);
    if (!id) throw new HttpError(404, 'Entry not found.');
    const res = registers.setRestrictionExpiry(id, one(ctx.body.expires_at), ctx.user);
    if (res.forbidden) return forbidden(ctx, res.problems[0], { active: 'restrictions', back: '/admin/restrictions' });
    if (!res.ok) return { status: 422, body: restrictionsView(ctx, { problems: res.problems }) };
    for (const e of res.errors || []) console.error(`register: after changing the expiry of entry ${id}: ${e}`);
    return { redirect: `/admin/restrictions?state=all&msg=expiry#entry-${id}` };
  }, { post: true }));

  router.post('/admin/restrictions/:id/remove', guard((ctx) => {
    if (!lawyerNow(ctx)) return forbidden(ctx, 'Only a lawyer can remove an entry from the register.', { active: 'restrictions', back: '/admin/restrictions' });
    const id = intId(ctx.params.id);
    if (!id) throw new HttpError(404, 'Entry not found.');
    const res = registers.removeRestriction(id, one(ctx.body.note), ctx.user);
    if (res.forbidden) return forbidden(ctx, res.problems[0], { active: 'restrictions', back: '/admin/restrictions' });
    if (!res.ok) return { status: 422, body: restrictionsView(ctx, { problems: res.problems }) };
    for (const e of res.errors || []) console.error(`register: after removing entry ${id}: ${e}`);
    return { redirect: `/admin/restrictions?state=removed&msg=removed#entry-${id}` };
  }, { post: true }));

  /* complaints (A37) */

  router.get('/admin/complaints', guard((ctx) => ({ status: 200, body: complaintsView(ctx) })));

  router.post('/admin/complaints', guard((ctx) => {
    const values = pick(ctx.body, COMPLAINT_FIELDS);
    const res = registers.logComplaint(values, ctx.user);
    if (res.forbidden) return forbidden(ctx, res.problems[0], { active: 'complaints' });
    if (!res.ok) return { status: 422, body: complaintsView(ctx, { values, problems: res.problems }) };
    if (res.restrictionDraft) return { redirect: `/admin/restrictions?complaint=${res.complaint.id}&msg=complaint_prefill#add` };
    return { redirect: `/admin/complaints?msg=complaint#complaint-${res.complaint.id}` };
  }, { post: true }));

  router.post('/admin/complaints/:id/close', guard((ctx) => {
    const id = intId(ctx.params.id);
    if (!id) throw new HttpError(404, 'Complaint not found.');
    const res = registers.closeComplaint(id, one(ctx.body.action), ctx.user);
    if (res.forbidden) return forbidden(ctx, res.problems[0], { active: 'complaints' });
    if (!res.ok) return { status: 422, body: complaintsView(ctx, { problems: res.problems }) };
    return { redirect: `/admin/complaints?status=closed&msg=closed#complaint-${id}` };
  }, { post: true }));

  /* users (A2): owner only */

  router.get('/admin/users', guard(ownerOnly((ctx) => ({ status: 200, body: usersView(ctx) }), 'users')));

  router.post('/admin/users', guard(ownerOnly((ctx) => {
    const res = users.createUser(pick(ctx.body, ['email', 'name', 'password', 'role']), ctx.user);
    if (res.forbidden) return forbidden(ctx, res.problems[0], { active: 'users' });
    if (!res.ok) return { status: 422, body: usersView(ctx, { problems: res.problems, values: pick(ctx.body, ['email', 'name', 'role']) }) };
    return { redirect: `/admin/users?msg=user_added#user-${res.user.id}` };
  }, 'users'), { post: true }));

  router.post('/admin/users/:id/role', guard(ownerOnly((ctx) => userResult(ctx, users.setRole(ctx.params.id, one(ctx.body.role), ctx.user), `#user-${intId(ctx.params.id) || ''}`), 'users'), { post: true }));

  /** Record or remove lawyer status. Recording it needs a note of what shows the person is a lawyer. */
  router.post('/admin/users/:id/lawyer', guard(ownerOnly((ctx) => {
    const res = users.setLawyer(ctx.params.id, ticked(ctx.body.is_lawyer), one(ctx.body.lawyer_note), ctx.user);
    return userResult(ctx, res, `#user-${intId(ctx.params.id) || ''}`);
  }, 'users'), { post: true }));

  router.post('/admin/users/:id/active', guard(ownerOnly((ctx) => userResult(ctx, users.setActive(ctx.params.id, ticked(ctx.body.active), ctx.user), `#user-${intId(ctx.params.id) || ''}`), 'users'), { post: true }));

  /* workshops */

  const workshopsView = (ctx, extra = {}) =>
    view.workshopsAdminPage({ user: ctx.user, csrf: ctx.csrf, workshops: repo.listWorkshops(), interest: repo.listInterest(), bookings: repo.listBookings(), ...extra });
  const workshopInput = (body) => ({ ...body, starts_at: fromLocalInput(body.starts_at_local) });

  router.get('/admin/workshops', guard((ctx) => ({ status: 200, body: workshopsView(ctx, { msg: ctx.query.get('msg') }) })));
  router.get('/admin/workshops/new', guard((ctx) => ({ status: 200, body: view.workshopEditor({ user: ctx.user, csrf: ctx.csrf, workshop: {}, confirmCheck: { ok: false, problems: [] } }) })));
  router.post('/admin/workshops', guard((ctx) => {
    const res = repo.saveWorkshop(null, workshopInput(ctx.body));
    if (!res.ok) return { status: 422, body: view.workshopEditor({ user: ctx.user, csrf: ctx.csrf, workshop: ctx.body, confirmCheck: { ok: false, problems: [] }, problems: res.problems }) };
    return { redirect: `/admin/workshops/${res.workshop.id}?msg=created` };
  }, { post: true }));
  router.get('/admin/workshops/:id', guard((ctx) => {
    const w = repo.getWorkshop(Number(ctx.params.id));
    if (!w) throw new HttpError(404, 'Workshop not found.');
    return { status: 200, body: view.workshopEditor({ user: ctx.user, csrf: ctx.csrf, workshop: w, confirmCheck: checkWorkshopConfirm(w), msg: ctx.query.get('msg') }) };
  }));
  router.post('/admin/workshops/:id', guard((ctx) => {
    const id = Number(ctx.params.id);
    const res = repo.saveWorkshop(id, workshopInput(ctx.body));
    if (!res.ok) throw new HttpError(404, res.problems[0]);
    return { redirect: `/admin/workshops/${id}?msg=${res.demoted ? 'demoted' : 'saved'}` };
  }, { post: true }));
  router.post('/admin/workshops/:id/status', guard((ctx) => {
    const id = Number(ctx.params.id);
    const w = repo.getWorkshop(id);
    if (!w) throw new HttpError(404, 'Workshop not found.');
    const wanted = String(ctx.body.status || '');
    const res = wanted === 'confirmed' && ctx.body.confirm !== '1'
      ? { ok: false, problems: ['Tick the box to confirm the details are real.'] }
      : repo.setWorkshopStatus(id, wanted, ctx.user.name);
    if (!res.ok) return { status: 422, body: view.workshopEditor({ user: ctx.user, csrf: ctx.csrf, workshop: w, confirmCheck: checkWorkshopConfirm(w), problems: res.problems }) };
    return { redirect: `/admin/workshops/${id}?msg=moved` };
  }, { post: true }));

  router.post('/admin/bookings/:id', guard((ctx) => {
    const res = repo.updateBooking(Number(ctx.params.id), { status: ctx.body.status, amountMyr: ctx.body.amount_myr, paymentRef: ctx.body.payment_ref, notes: '' });
    if (!res.ok) return { status: 422, body: workshopsView(ctx, { problems: res.problems }) };
    return { redirect: '/admin/workshops?msg=saved' };
  }, { post: true }));

  /* enquiries */

  router.get('/admin/enquiries', guard((ctx) => ({
    status: 200,
    body: view.enquiriesPage({ user: ctx.user, csrf: ctx.csrf, enquiries: repo.listEnquiries(), settings: repo.allSettings(), msg: ctx.query.get('msg') }),
  })));
  router.post('/admin/enquiries/:id', guard((ctx) => {
    repo.setEnquiryStatus(Number(ctx.params.id), ctx.body.status);
    return { redirect: '/admin/enquiries?msg=saved' };
  }, { post: true }));
  router.post('/admin/enquiries/:id/delete', guard((ctx) => {
    repo.deleteEnquiry(Number(ctx.params.id));
    return { redirect: '/admin/enquiries?msg=deleted' };
  }, { post: true }));

  /* settings: anyone signed in reads them; only an owner changes them */

  router.get('/admin/settings', guard((ctx) => ({ status: 200, body: settingsView(ctx) })));
  router.post('/admin/settings', guard(ownerOnly((ctx) => {
    const b = ctx.body;
    const text = (k, max = 600) => String(one(b[k]) || '').trim().slice(0, max);
    const next = {
      org_name: text('org_name', 200),
      independence_statement: text('independence_statement', 800),
      contact_email: b.contact_email ? repo.normaliseEmail(one(b.contact_email)) : '',
      help_enabled: ticked(b.help_enabled) ? '1' : '0',
      help_recipient: text('help_recipient'),
      help_connection: text('help_connection'),
      help_process: text('help_process'),
      help_notify_email: b.help_notify_email ? repo.normaliseEmail(one(b.help_notify_email)) : '',
      introductions_enabled: ticked(b.introductions_enabled) ? '1' : '0',
      introductions_verified_by: text('introductions_verified_by', 200),
      introductions_verified_note: text('introductions_verified_note'),
    };
    const problems = [];
    if (b.contact_email && !next.contact_email) problems.push('The public contact email is not a valid address.');
    if (b.help_notify_email && !next.help_notify_email) problems.push('The notification email is not a valid address.');
    if (next.help_enabled === '1' && !next.help_recipient) problems.push('To accept enquiries, say who receives them. Readers are shown this before they write.');
    if (next.help_enabled === '1' && !next.help_connection) problems.push('To accept enquiries, say how the recipient is connected to Lawgistics, including through its practice platform for lawyers. Readers are shown this before they write.');
    if (next.introductions_enabled === '1') {
      if (next.help_enabled !== '1') problems.push('Introductions need the enquiry form to be open.');
      if (!next.introductions_verified_by || !next.introductions_verified_note) problems.push('To enable introductions, record who verified the arrangement and the applicable professional rules, and what was verified.');
    }
    if (problems.length) return { status: 422, body: settingsView(ctx, { settings: { ...repo.allSettings(), ...next }, msg: '', problems }) };
    for (const [k, v] of Object.entries(next)) repo.setSetting(k, v);
    return { redirect: '/admin/settings?msg=saved' };
  }, 'settings'), { post: true }));

  /**
   * The engine's own settings. Owner only. An empty number stores the default, never '', because a stored ''
   * would read as 0 (draft nothing, or triage everything).
   */
  router.post('/admin/settings/engine', guard(ownerOnly((ctx) => {
    const b = ctx.body;
    const problems = [];
    const brands = String(one(b.known_brands) ?? '').replace(/\r\n/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean);
    if (brands.length > 200) problems.push('Keep the known names to 200 lines.');
    if (brands.some((x) => x.length > 120)) problems.push('Keep each known name under 120 characters.');
    // A36: names the legal gate counts as organisations, not private people. Missing or empty means none, which
    // holds more, never less.
    const bodies = String(one(b.known_bodies) ?? '').replace(/\r\n/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean);
    if (bodies.length > 200) problems.push('Keep the known bodies to 200 lines.');
    if (bodies.some((x) => x.length > 120)) problems.push('Keep each known body under 120 characters.');
    const whole = (field, lo, hi, fallback, label) => {
      const s = String(one(b[field]) ?? '').trim();
      if (!s) return String(fallback);
      const n = Number(s);
      if (!/^\d+$/.test(s) || !Number.isInteger(n) || n < lo || n > hi) {
        problems.push(`${label} must be a whole number from ${lo} to ${hi}.`);
        return null;
      }
      return String(n);
    };
    const limit = whole('engine_daily_limit', 0, 20, engine.DEFAULT_DAILY_LIMIT, 'Articles drafted per run');
    const min = whole('engine_min_score', 0, 40, engine.DEFAULT_MIN_SCORE, 'The minimum triage score');
    if (problems.length) {
      const shown = { ...repo.allSettings(), known_brands: String(one(b.known_brands) ?? ''), known_bodies: String(one(b.known_bodies) ?? ''), engine_daily_limit: String(one(b.engine_daily_limit) ?? ''), engine_min_score: String(one(b.engine_min_score) ?? '') };
      return { status: 422, body: settingsView(ctx, { settings: shown, msg: '', problems }) };
    }
    repo.setSetting('known_brands', brands.join('\n'));
    repo.setSetting('known_bodies', [...new Set(bodies)].join('\n'));
    repo.setSetting('engine_daily_limit', limit);
    repo.setSetting('engine_min_score', min);
    return { redirect: '/admin/settings?msg=engine_settings#engine' };
  }, 'settings'), { post: true }));
}
