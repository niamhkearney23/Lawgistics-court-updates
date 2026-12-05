import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, mailConfigured } from '../config.js';
import { q } from '../db.js';
import { HttpError, rateLimit, sameOrigin, cookie, forwardedFor } from '../http.js';
import { SESSION_COOKIE, login, logout, csrfOk, userCount } from '../auth.js';
import * as repo from '../repo.js';
import * as view from '../views/admin.js';
import { articlePage, articleUrl } from '../views/public.js';
import { PROMISE, SITE_NAME } from '../views/layout.js';
import { checkTransition, checkWorkshopConfirm, helpOpen, checkSignoff, proxyCheck, hostCheck } from '../workflow.js';
import { STATUSES, SOCIAL_FORMATS, LANGS, AUDIENCES } from '../constants.js';
import { generateTemplateDrafts } from '../social.js';
import { generateAiDrafts } from '../ai.js';
import { dashboard, scamHelpCounts } from '../analytics.js';
import * as scamHelp from '../scamhelp.js';
import { scamHelpPage, scamAboutPage, scamHelpAdminPage, signoffStatement } from '../views/scamhelp.js';
import { fromLocalInput } from '../format.js';
import { courtEdit } from '../library.js';

const uploadDir = () => path.join(config.dataDir, 'uploads');

/** Require a signed-in editor. For POSTs also require a same-origin request and a valid CSRF token. */
function guard(handler, { post = false } = {}) {
  return async (ctx) => {
    if (!ctx.session) return { redirect: '/admin/login' };
    ctx.user = ctx.session.user;
    ctx.csrf = ctx.session.csrf;
    if (post) {
      if (!sameOrigin(ctx.req)) throw new HttpError(403, 'That request did not come from this site.');
      ctx.body = await ctx.form();
      if (!csrfOk(ctx.session, ctx.body._csrf)) throw new HttpError(403, 'Your session has expired. Go back, reload the page and try again.');
    }
    return handler(ctx);
  };
}

function loadArticle(ctx) {
  const a = repo.getArticle(Number(ctx.params.id));
  if (!a) throw new HttpError(404, 'Article not found.');
  return a;
}

function editor(ctx, a, extra = {}) {
  const sources = repo.getSources(a.id);
  const flags = repo.getFlags(a.id);
  const next = a.status === 'draft' ? 'source_checked' : a.status === 'source_checked' ? 'reviewed' : null;
  const blockers = next ? checkTransition(a, sources, flags, next, { note: 'x' }).problems : [];
  return view.articleEditor({
    user: ctx.user, csrf: ctx.csrf, article: a, sources, flags, blockers,
    history: repo.getHistory(a.id), revisions: repo.getRevisions(a.id), ...extra,
  });
}

function readiness(req) {
  const s = repo.allSettings();
  const live = q.get(`SELECT COUNT(*) AS n FROM articles WHERE status = 'published' AND is_demo = 0`).n;
  return [
    { ok: live > 0, label: 'At least one article approved and published', how: 'Take a draft through source check, review and approval.' },
    { ok: Boolean(s.org_name), label: 'Publisher legal name set', how: 'Settings. Shown on the About and Privacy pages.' },
    { ok: Boolean(s.contact_email), label: 'Public contact email set', how: 'Settings. Used for corrections and personal data requests.' },
    { ok: mailConfigured(), label: 'Email sending configured (confirmation emails, double opt-in)', how: 'Set MAIL_PROVIDER, RESEND_API_KEY and MAIL_FROM on the server, and verify the sending domain.' },
    { ok: config.siteUrl.startsWith('https://'), label: 'Site address uses https', how: 'Set SITE_URL to the public https:// address.' },
    { ok: !config.demoMode, label: 'Preview mode off', how: 'Unset DEMO_MODE on the production server.' },
    proxyCheck(forwardedFor(req).length, config.trustProxy),
    ...(config.scamHelpUrl ? [hostCheck(req.headers.host, config.siteHost, config.scamHelpHost)] : []),
    { ok: Boolean(s.independence_statement), optional: true, label: 'Independence statement written', how: 'Optional. Shown on About and For lawyers once written in Settings. Until then those pages make no promise about independence.' },
    { ok: helpOpen(s), optional: true, label: 'Legal help enquiries open, with the recipient and their connection to Lawgistics named', how: 'Optional. Until then the page lists public bodies only.' },
    // Not yet signed off is a choice. Public but overdue for its recheck, or down because the text changed, is work to do.
    ...scamHelp.LANGS.map((l) => scamHelp.status(l)).map((st) => ({
      ok: st.state === 'live', optional: st.state !== 'recheck_due' && st.state !== 'changed',
      label: `Scam first aid page signed off by a lawyer (${scamHelp.LANG_NAME[st.lang]})`,
      how: st.state === 'recheck_due' ? 'Public, but last checked more than 90 days ago. Check it again under Scam help.' : st.state === 'changed' ? 'The text changed after sign-off, so the page is down. Sign off the new text under Scam help.' : 'Optional. The page is not public until a named lawyer signs off its exact text under Scam help.',
    })),
    { ok: config.ai.enabled, optional: true, label: 'AI drafting and Bahasa Malaysia translation', how: 'Optional. Set ANTHROPIC_API_KEY. Drafts still need human review.' },
  ];
}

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
  }, { post: true }));

  /* dashboard */

  router.get('/admin', guard((ctx) => {
    const counts = Object.fromEntries(q.all('SELECT status, COUNT(*) AS n FROM articles GROUP BY status').map((r) => [r.status, r.n]));
    return { status: 200, body: view.dashboardPage({ user: ctx.user, csrf: ctx.csrf, d: dashboard(30, { apart: scamHelp.LANGS.map((l) => scamHelp.PAGES[l].path) }), counts, readiness: readiness(ctx.req), msg: ctx.query.get('msg') }) };
  }));

  /* articles */

  router.get('/admin/articles', guard((ctx) => {
    const filter = STATUSES.includes(ctx.query.get('status')) ? ctx.query.get('status') : '';
    return { status: 200, body: view.articlesPage({ user: ctx.user, csrf: ctx.csrf, articles: repo.adminArticles(), filter, msg: ctx.query.get('msg') }) };
  }));

  router.post('/admin/articles', guard((ctx) => {
    const a = repo.createArticle({ kind: ctx.body.kind, author: ctx.user.name, slug: `draft-${crypto.randomBytes(3).toString('hex')}` }, ctx.user.name);
    return { redirect: `/admin/articles/${a.id}?msg=created` };
  }, { post: true }));

  router.get('/admin/articles/:id', guard((ctx) => ({ status: 200, body: editor(ctx, loadArticle(ctx), { msg: ctx.query.get('msg') }) })));

  router.post('/admin/articles/:id', guard((ctx) => {
    const a = loadArticle(ctx);
    const input = { ...ctx.body };
    // A draft that still has its placeholder address takes its address from the search title, or else the headline.
    if (a.status === 'draft' && !a.published_at && (!input.slug || /^draft-[0-9a-f]{6}$/.test(input.slug)) && (input.seo_title || input.title)) input.slug = input.seo_title || input.title;
    const res = repo.updateArticle(a.id, input, ctx.user.name, { revisionKind: ctx.body.revision_kind, revisionNote: ctx.body.revision_note });
    if (!res.ok) return { status: 422, body: editor(ctx, a, { values: { ...a, ...ctx.body }, problems: res.problems }) };
    return { redirect: `/admin/articles/${a.id}?msg=${res.sentBack ? 'sentback' : 'saved'}` };
  }, { post: true }));

  router.post('/admin/articles/:id/transition', guard((ctx) => {
    const a = loadArticle(ctx);
    const to = String(ctx.body.to || '');
    const res = repo.transitionArticle(a.id, to, { note: ctx.body.note, approve: ctx.body.approve === '1', scheduledFor: fromLocalInput(ctx.body.scheduled_for) }, ctx.user.name);
    if (!res.ok) return { status: 422, body: editor(ctx, repo.getArticle(a.id), { problems: res.problems }) };
    return { redirect: `/admin/articles/${a.id}?msg=moved` };
  }, { post: true }));

  router.post('/admin/articles/:id/sources', guard((ctx) => {
    const a = loadArticle(ctx);
    const res = repo.addSource(a.id, ctx.body, ctx.user.name);
    if (!res.ok) return { status: 422, body: editor(ctx, a, { problems: res.problems }) };
    return { redirect: `/admin/articles/${a.id}?msg=source#sources` };
  }, { post: true }));
  router.post('/admin/articles/:id/sources/:sid/check', guard((ctx) => {
    const a = loadArticle(ctx);
    repo.setSourceChecked(a.id, Number(ctx.params.sid), ctx.body.checked === '1', ctx.user.name);
    return { redirect: `/admin/articles/${a.id}?msg=source#sources` };
  }, { post: true }));
  router.post('/admin/articles/:id/sources/:sid/delete', guard((ctx) => {
    const a = loadArticle(ctx);
    repo.deleteSource(a.id, Number(ctx.params.sid), ctx.user.name);
    return { redirect: `/admin/articles/${a.id}?msg=source#sources` };
  }, { post: true }));

  router.post('/admin/articles/:id/flags', guard((ctx) => {
    const a = loadArticle(ctx);
    const res = repo.addFlag(a.id, ctx.body.flag_type, ctx.body.note, ctx.user.name);
    if (!res.ok) return { status: 422, body: editor(ctx, a, { problems: res.problems }) };
    return { redirect: `/admin/articles/${a.id}?msg=flag#checks` };
  }, { post: true }));
  router.post('/admin/articles/:id/flags/:fid/resolve', guard((ctx) => {
    const a = loadArticle(ctx);
    const res = repo.resolveFlag(a.id, Number(ctx.params.fid), ctx.body.note, ctx.user.name);
    if (!res.ok) return { status: 422, body: editor(ctx, a, { problems: res.problems }) };
    return { redirect: `/admin/articles/${a.id}?msg=flag#checks` };
  }, { post: true }));

  // Image upload: raw image bytes in the body, CSRF token in a header (sent by admin.js).
  router.post('/admin/articles/:id/image', async (ctx) => {
    if (!ctx.session) throw new HttpError(401, 'Sign in again.');
    if (!sameOrigin(ctx.req) || !csrfOk(ctx.session, ctx.req.headers['x-csrf'])) throw new HttpError(403, 'Your session has expired. Reload the page.');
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
    repo.setArticleImage(a.id, `/media/${name}`, ctx.session.user.name);
    return { status: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true }) };
  });
  router.post('/admin/articles/:id/image/remove', guard((ctx) => {
    const a = loadArticle(ctx);
    repo.setArticleImage(a.id, '', ctx.user.name);
    return { redirect: `/admin/articles/${a.id}?msg=saved` };
  }, { post: true }));

  router.post('/admin/articles/:id/delete', guard((ctx) => {
    const a = loadArticle(ctx);
    const res = repo.deleteArticle(a.id);
    if (!res.ok) return { status: 422, body: editor(ctx, a, { problems: res.problems }) };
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

  router.post('/admin/articles/:id/social/generate', guard(async (ctx) => {
    const a = loadArticle(ctx);
    const lang = socialLang(ctx.body.lang);
    if (!socialAllowed(a)) return { status: 422, body: editor(ctx, a, { problems: ['Social drafts can be generated once the article has been reviewed.'] }) };
    const url = `${config.siteUrl}${articleUrl(a)}?utm_source=newsletter&utm_medium=email`;
    let drafts;
    let origin = 'template';
    if (ctx.body.engine === 'ai') {
      const res = await generateAiDrafts(a, lang, url);
      if (!res.ok) return { status: 502, body: socialView(ctx, a, lang, { problems: [res.error] }) };
      drafts = res.drafts;
      origin = 'ai';
    } else {
      drafts = generateTemplateDrafts(a, lang, url);
    }
    for (const format of Object.keys(SOCIAL_FORMATS)) {
      repo.upsertSocialDraft(a.id, lang, format, drafts[format], { origin, translated: lang === 'en' || origin === 'ai' });
    }
    repo.logHistory(a.id, ctx.user.name, 'social drafts generated', `${LANGS[lang]}, ${origin === 'ai' ? 'AI draft' : 'template'}`);
    return { redirect: `/admin/articles/${a.id}/social?lang=${lang}&msg=generated` };
  }, { post: true }));

  router.post('/admin/articles/:id/social/save', guard((ctx) => {
    const a = loadArticle(ctx);
    const lang = socialLang(ctx.body.lang);
    const format = SOCIAL_FORMATS[ctx.body.format] ? ctx.body.format : '';
    const res = format
      ? repo.editSocialDraft(a.id, lang, format, ctx.body.content, { markReviewed: ctx.body.mark_reviewed === '1', markTranslated: ctx.body.mark_translated === '1' }, ctx.user.name)
      : { ok: false, problems: ['Unknown format.'] };
    if (!res.ok) return { status: 422, body: socialView(ctx, a, lang, { problems: res.problems }) };
    if (ctx.body.mark_reviewed === '1') repo.logHistory(a.id, ctx.user.name, 'social draft reviewed', `${LANGS[lang]} ${SOCIAL_FORMATS[format]}`);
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
    const articles = q.all(`SELECT * FROM articles WHERE status = 'published' ${config.demoMode ? '' : 'AND is_demo = 0'} ORDER BY published_at DESC LIMIT 40`);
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
        if (d && d.review_status === 'reviewed') return d.content;
        warnings.push(`"${a.title}" has no reviewed newsletter paragraph. The summary is used instead; review it before sending.`);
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

  /* scam first aid */

  const scamLang = (ctx) => {
    if (!scamHelp.LANGS.includes(ctx.params.lang)) throw new HttpError(404, 'Page not found.');
    return ctx.params.lang;
  };
  const scamAdmin = (ctx, extra = {}) => scamHelpAdminPage({
    user: ctx.user, csrf: ctx.csrf, statuses: scamHelp.LANGS.map((l) => scamHelp.status(l)), history: repo.signoffHistory(scamHelp.PAGE),
    counts: scamHelpCounts(scamHelp.LANGS.map((l) => scamHelp.PAGES[l].path)), partners: scamHelp.partners(), msg: ctx.query.get('msg'), ...extra,
  });
  router.get('/admin/scam-help', guard((ctx) => ({ status: 200, body: scamAdmin(ctx) })));

  // The exact text a sign-off covers, as readers will see it: the page, and its own about-and-privacy page.
  // Links between the two, and to the other language, stay inside the preview.
  const scamPreview = (render) => guard((ctx) => {
    const lang = scamLang(ctx);
    const st = scamHelp.status(lang);
    return {
      status: 200,
      body: render({
        lang, signoff: st.live ? st.signoff : null, langs: scamHelp.LANGS, settings: repo.allSettings(),
        preview: `Workspace preview, ${scamHelp.LANG_NAME[lang]}, text version ${st.hash}. ${st.live ? 'This text is signed off and public.' : 'Not signed off. Not visible to the public.'}`,
      }),
    };
  });
  router.get('/admin/scam-help/preview/:lang', scamPreview(scamHelpPage));
  router.get('/admin/scam-help/preview/:lang/about', scamPreview(scamAboutPage));

  // The share picture, so that whoever signs the page off sees it. The public address answers only while the page is public.
  router.get('/admin/scam-help/card/:lang', guard((ctx) => {
    const png = scamHelp.shareCard(scamLang(ctx));
    return png ? { status: 200, headers: { 'Content-Type': 'image/png' }, body: png } : null;
  }));

  // Names for partner links. Only a name on this list is ever stored from a link's tag.
  router.post('/admin/scam-help/partners', guard((ctx) => {
    const res = scamHelp.parsePartners(ctx.body.partners);
    const problems = [];
    if (res.rejected.length) problems.push(`These cannot be used as partner names: ${res.rejected.slice(0, 8).join(', ')}. Use lower-case letters and hyphens only, for example legal-aid-kl. No numbers, so that a name can never be a phone or IC number.`);
    if (res.tooMany) problems.push(`List at most ${scamHelp.MAX_PARTNERS} partner names.`);
    if (problems.length) return { status: 422, body: scamAdmin(ctx, { problems, values: { partners: String(ctx.body.partners || '').slice(0, 2000) } }) };
    repo.setSetting(scamHelp.PARTNERS_KEY, res.names.join(','));
    return { redirect: '/admin/scam-help?msg=partners' };
  }, { post: true }));

  router.post('/admin/scam-help/:lang/signoff', guard((ctx) => {
    const lang = scamLang(ctx);
    const b = ctx.body;
    const input = { signedBy: b.signed_by, signedRole: b.signed_role, languageCheckedBy: b.language_checked_by, hash: b.hash, points: b.points === '1', confirm: b.confirm === '1' };
    const res = checkSignoff(input, scamHelp.contentHash(lang), { needsLanguageCheck: lang === 'ms' });
    if (!res.ok) return { status: 422, body: scamAdmin(ctx, { problems: res.problems, values: { lang, signed_by: b.signed_by, signed_role: b.signed_role, language_checked_by: b.language_checked_by } }) };
    const names = { signedBy: String(b.signed_by).trim(), languageCheckedBy: String(b.language_checked_by || '').trim() };
    repo.recordSignoff({ page: scamHelp.PAGE, lang, hash: scamHelp.contentHash(lang), signedBy: b.signed_by, signedRole: b.signed_role, languageCheckedBy: lang === 'ms' ? b.language_checked_by : '', statement: signoffStatement(lang, names) }, ctx.user.name);
    return { redirect: '/admin/scam-help?msg=signedoff' };
  }, { post: true }));

  router.post('/admin/scam-help/:lang/withdraw', guard((ctx) => {
    const lang = scamLang(ctx);
    const res = repo.withdrawSignoff(scamHelp.PAGE, lang, ctx.body.note, ctx.user.name);
    if (!res.ok) return { status: 422, body: scamAdmin(ctx, { problems: res.problems }) };
    return { redirect: '/admin/scam-help?msg=withdrawn' };
  }, { post: true }));

  /* settings */

  router.get('/admin/settings', guard((ctx) => ({ status: 200, body: view.settingsPage({ user: ctx.user, csrf: ctx.csrf, settings: repo.allSettings(), msg: ctx.query.get('msg') }) })));
  router.post('/admin/settings', guard((ctx) => {
    const b = ctx.body;
    const text = (k, max = 600) => String(b[k] || '').trim().slice(0, max);
    const next = {
      org_name: text('org_name', 200),
      independence_statement: text('independence_statement', 800),
      contact_email: b.contact_email ? repo.normaliseEmail(b.contact_email) : '',
      help_enabled: b.help_enabled === '1' ? '1' : '0',
      help_recipient: text('help_recipient'),
      help_connection: text('help_connection'),
      help_process: text('help_process'),
      help_notify_email: b.help_notify_email ? repo.normaliseEmail(b.help_notify_email) : '',
      introductions_enabled: b.introductions_enabled === '1' ? '1' : '0',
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
    if (problems.length) return { status: 422, body: view.settingsPage({ user: ctx.user, csrf: ctx.csrf, settings: { ...repo.allSettings(), ...next }, problems }) };
    for (const [k, v] of Object.entries(next)) repo.setSetting(k, v);
    return { redirect: '/admin/settings?msg=saved' };
  }, { post: true }));
}
