import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-test-'));
const libraryFixture = path.join(dir, 'library-index.json');
fs.writeFileSync(libraryFixture, JSON.stringify([
  { t: 'Alpha Sdn Bhd v Beta', h: 'Claim dismissed with costs', c: 'High Court, Shah Alam', d: '1 November 2026', p: '2026-11-20', o: 'Claim dismissed', a: ['Contract'], u: '/court-updates/2026-11-20/alpha-v-beta/' },
  { t: 'Gamma v Delta', h: 'Appeal allowed in part', c: 'Court of Appeal, Putrajaya', d: '2 November 2026', p: '2026-11-23', o: 'Appeal allowed in part', a: ['Tort'], u: '/court-updates/2026-11-23/gamma-v-delta/' },
  { t: 'Planted entry', h: 'Should never appear', c: 'Nowhere', d: '', p: '2026-11-24', o: '', a: [], u: 'https://evil.test/x' },
]));
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', DEMO_MODE: '0', MAIL_PROVIDER: 'none',
  ADMIN_EMAIL: 'editor@site.test', ADMIN_PASSWORD: 'a-long-test-password', ADMIN_NAME: 'Test Editor', ANTHROPIC_API_KEY: '',
  LIBRARY_URL: 'https://library.test/court-updates/', LIBRARY_INDEX_FILE: libraryFixture,
});

const { openDb, q } = await import('../src/db.js');
const { bootstrapAdmin } = await import('../src/auth.js');
const { createApp } = await import('../src/app.js');
const repo = await import('../src/repo.js');
const { refreshLibrary } = await import('../src/library.js');

let server;
let base;
let cookie = '';
let csrf = '';
const UA = 'Mozilla/5.0 (test browser)';

before(async () => {
  openDb(path.join(dir, 'test.db'));
  bootstrapAdmin();
  await refreshLibrary();
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function get(p, headers = {}) {
  const res = await fetch(base + p, { redirect: 'manual', headers: { 'user-agent': UA, cookie, ...headers } });
  return { status: res.status, text: await res.text(), headers: res.headers };
}
async function post(p, data = {}, { admin = false, headers = {} } = {}) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(admin ? { _csrf: csrf, ...data } : data)) for (const x of [].concat(v)) body.append(k, x);
  const res = await fetch(base + p, { method: 'POST', redirect: 'manual', body, headers: { 'user-agent': UA, origin: base, cookie: admin ? cookie : '', ...headers } });
  return { status: res.status, text: await res.text(), headers: res.headers, location: res.headers.get('location') };
}
const adminPost = (p, data) => post(p, data, { admin: true });

test('an empty publication shows an honest empty state and no topic pages', async () => {
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /First edition in preparation/);
  assert.equal((await get('/topics/work')).status, 404);
  assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);
});

test('the editorial workspace is protected', async () => {
  const anon = await fetch(base + '/admin', { redirect: 'manual' });
  assert.equal(anon.status, 303);
  assert.equal(anon.headers.get('location'), '/admin/login');
  assert.equal((await fetch(base + '/admin/articles', { redirect: 'manual' })).status, 303);
  assert.equal((await fetch(base + '/admin/subscribers.csv', { redirect: 'manual' })).status, 303);
  const bad = await post('/admin/login', { email: 'editor@site.test', password: 'wrong' });
  assert.equal(bad.status, 401);
  const crossSite = await post('/admin/login', { email: 'editor@site.test', password: 'a-long-test-password' }, { headers: { origin: 'https://evil.test' } });
  assert.equal(crossSite.status, 403);
});

test('sign in', async () => {
  const res = await post('/admin/login', { email: 'editor@site.test', password: 'a-long-test-password' });
  assert.equal(res.status, 303);
  const set = res.headers.get('set-cookie');
  assert.match(set, /HttpOnly/);
  assert.match(set, /SameSite=Lax/);
  cookie = set.split(';')[0];
  const dash = await get('/admin');
  assert.equal(dash.status, 200);
  csrf = /name="_csrf" value="([^"]+)"/.exec(dash.text)[1];
  assert.match(dash.text, /Launch readiness/);
});

test('admin actions need a CSRF token', async () => {
  const res = await post('/admin/articles', { kind: 'court_update', _csrf: 'wrong' }, { admin: false, headers: { cookie } });
  assert.equal(res.status, 403);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM articles').n, 0);
});

let id;
let slug;

test('draft to published, one checked step at a time', async () => {
  const created = await adminPost('/admin/articles', { kind: 'court_update' });
  id = Number(/\/admin\/articles\/(\d+)/.exec(created.location)[1]);

  const save = await adminPost(`/admin/articles/${id}`, {
    kind: 'court_update', topic: 'work', title: 'Court orders employer to pay <unpaid> wages', dek: 'A test summary of the decision.',
    author: 'Test Reporter', court: 'Industrial Court', jurisdiction: 'Malaysia', case_name: 'A v B Sdn Bhd', case_ref: 'Award 1 of 2026',
    decision_date: '2026-02-03', procedural_stage: 'appeal_pending',
    what_happened: 'An employee said wages were unpaid.', decision: 'The court ordered payment. The employer has appealed.',
    record: 'Allegation: The employee said three months of wages were unpaid.\nOrder: The employer was ordered to pay.\nAppeal: The employer has applied for judicial review.',
    why_it_matters: 'It shows how wage claims are assessed.', limits: 'The appeal has not been heard.', next_step_kind: 'newsletter', next_step_text: '',
  });
  assert.equal(save.status, 303);
  slug = repo.getArticle(id).slug;
  assert.equal(slug, 'court-orders-employer-to-pay-unpaid-wages');
  assert.equal((await get(`/explained/${slug}`)).status, 404, 'a draft is not public');

  // No sources yet: blocked.
  let res = await adminPost(`/admin/articles/${id}/transition`, { to: 'source_checked' });
  assert.equal(res.status, 422);
  assert.match(res.text, /Add at least one source/);

  // A secondary source only: allowed after reading it, but flagged.
  await adminPost(`/admin/articles/${id}/sources`, { source_type: 'secondary_news', title: 'News report', url: 'https://news.test/a' });
  const sid = repo.getSources(id)[0].id;
  res = await adminPost(`/admin/articles/${id}/transition`, { to: 'source_checked' });
  assert.match(res.text, /not been marked as read/);
  await adminPost(`/admin/articles/${id}/sources/${sid}/check`, { checked: '1' });
  res = await adminPost(`/admin/articles/${id}/transition`, { to: 'source_checked' });
  assert.equal(res.status, 303);
  assert.equal(repo.getArticle(id).status, 'source_checked');

  const flags = repo.getFlags(id);
  assert.deepEqual(flags.map((f) => f.flag_type).sort(), ['ongoing_proceedings', 'secondary_only']);

  // Review is blocked until the automatic checks are resolved and a note is given.
  res = await adminPost(`/admin/articles/${id}/transition`, { to: 'reviewed', note: 'Looks fine.' });
  assert.equal(res.status, 422);
  assert.match(res.text, /Unresolved check/);
  for (const f of flags) await adminPost(`/admin/articles/${id}/flags/${f.id}/resolve`, { note: 'Checked and acceptable.' });
  res = await adminPost(`/admin/articles/${id}/transition`, { to: 'reviewed', note: '' });
  assert.equal(res.status, 422);
  res = await adminPost(`/admin/articles/${id}/transition`, { to: 'reviewed', note: 'Read against the report; wording on the appeal checked.' });
  assert.equal(res.status, 303);

  // Publishing without approval is refused.
  res = await adminPost(`/admin/articles/${id}/transition`, { to: 'published' });
  assert.equal(res.status, 422);
  assert.match(res.text, /explicit approval/);
  assert.equal((await get(`/explained/${slug}`)).status, 404);

  res = await adminPost(`/admin/articles/${id}/transition`, { to: 'published', approve: '1' });
  assert.equal(res.status, 303);
  const a = repo.getArticle(id);
  assert.equal(a.status, 'published');
  assert.equal(a.approved_by, 'Test Editor');
});

test('the published article distinguishes allegation, order and appeal, and states its limits', async () => {
  const page = await get(`/explained/${slug}`);
  assert.equal(page.status, 200);
  assert.match(page.text, /Court orders employer to pay &lt;unpaid&gt; wages/, 'headline is escaped');
  assert.doesNotMatch(page.text, /<unpaid>/);
  assert.match(page.text, /record__item--allegation/);
  assert.match(page.text, /record__item--order/);
  assert.match(page.text, /record__item--appeal/);
  assert.match(page.text, /Decided, appeal pending/);
  assert.match(page.text, /It relies on secondary coverage/);
  assert.match(page.text, /What this does not tell you/);
  assert.match(page.text, /"@type":"NewsArticle"/);
  assert.match(page.text, /property="og:title"/);
  assert.match(page.text, /https:\/\/news\.test\/a/);
  const home = await get('/');
  assert.match(home.text, /Court orders employer/);
  assert.equal((await get('/topics/work')).status, 200, 'the topic appears once it has content');
  assert.equal((await get('/topics/family')).status, 404, 'empty topics stay hidden');
  assert.match((await get('/sitemap.xml')).text, new RegExp(slug));
  assert.match((await get('/feed.xml')).text, new RegExp(slug));
});

test('search basics: descriptive titles, unbroken heading order, structured data, one address per page', async () => {
  const levels = (text) => [...text.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
  const graph = (text) => {
    const j = JSON.parse(text.match(/application\/ld\+json">(.*?)<\/script>/s)[1]);
    return j['@graph'] || [j];
  };
  const desk = await get('/topics/work');
  assert.match(desk.text, /<title>Employment law in Malaysia: cases and explainers \| Lawgistics Malaysia<\/title>/);
  assert.match(desk.text, /<h1 class="ph-head__title">Work<\/h1>/, 'the visible heading is unchanged');
  assert.match(desk.text, /<meta name="robots" content="max-image-preview:large, max-snippet:-1">/);
  for (const p of ['/', '/explained', '/topics/work', `/explained/${slug}`]) {
    const h = levels((await get(p)).text);
    assert.equal(h.filter((n) => n === 1).length, 1, `${p} has one h1`);
    h.forEach((n, i) => assert.ok(i === 0 || n <= h[i - 1] + 1, `${p} does not skip a heading level`));
  }
  const home = graph((await get('/')).text);
  assert.deepEqual(home.map((x) => x['@type']), ['WebSite', 'NewsMediaOrganization']);
  assert.equal(home[1].correctionsPolicy, 'http://site.test/about#corrections');
  assert.deepEqual(graph(desk.text).map((x) => x['@type']), ['CollectionPage', 'BreadcrumbList']);
  const story = await get(`/explained/${slug}`);
  const [art] = graph(story.text);
  assert.equal(art['@type'], 'NewsArticle');
  assert.ok(Array.isArray(art.citation) && art.citation.length, 'sources are cited');
  assert.match(story.text, /<title>[^<]*\([A-Za-z ]*Court, \d{4}\)/, 'a court update without a search title names its court');
  assert.doesNotMatch(story.text.match(/<div class="mh__edition"[^>]*>.*?<\/div>/s)[0], /<time/, 'the masthead date is not marked up as a time');
  assert.equal((await get('/about')).text.includes('id="contact"'), true);
  // One address per list page: page 1 and malformed values redirect, pages past the end are 404.
  for (const q of ['?page=1', '?page=abc', '?page=1.5', '?page=0']) {
    const r = await fetch(base + '/explained' + q, { redirect: 'manual' });
    assert.equal(r.status, 301, q);
    assert.equal(r.headers.get('location'), '/explained', q);
  }
  assert.equal((await get('/explained?page=2')).status, 404);
  assert.equal((await get('/assets/img/logo.png')).status, 200);
});

test('responses are compressed for clients that accept it, never for no-store pages', async () => {
  const r = await fetch(base + '/', { headers: { 'Accept-Encoding': 'br' } });
  assert.equal(r.headers.get('content-encoding'), 'br');
  const css = await fetch(base + '/assets/css/site.css', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(css.headers.get('content-encoding'), 'gzip');
  const admin = await fetch(base + '/admin/login', { headers: { 'Accept-Encoding': 'br, gzip' } });
  assert.equal(admin.headers.get('content-encoding'), null);
});

test('a live article can only be changed with a public correction or update note', async () => {
  let res = await adminPost(`/admin/articles/${id}`, { decision: 'The court ordered payment of RM9,000. The employer has appealed.' });
  assert.equal(res.status, 422);
  assert.match(res.text, /correction or an update/);
  res = await adminPost(`/admin/articles/${id}`, { decision: 'The court ordered payment of RM9,000. The employer has appealed.', revision_kind: 'update', revision_note: 'Added the amount ordered.' });
  assert.equal(res.status, 303);
  assert.equal(repo.getArticle(id).status, 'published');
  assert.match((await get(`/explained/${slug}`)).text, /Added the amount ordered\./);
  assert.match((await get('/corrections')).text, /Added the amount ordered\./);
});

test('social drafts: generated from the reviewed article, edited, and reviewed per language', async () => {
  let res = await adminPost(`/admin/articles/${id}/social/generate`, { lang: 'en', engine: 'template' });
  assert.equal(res.status, 303);
  res = await adminPost(`/admin/articles/${id}/social/generate`, { lang: 'ms', engine: 'template' });
  assert.equal(res.status, 303);
  const drafts = repo.getSocialDrafts(id);
  assert.equal(drafts.length, 8);
  assert.ok(drafts.every((d) => d.review_status === 'unreviewed'));

  const page = await get(`/admin/articles/${id}/social?lang=ms`);
  assert.match(page.text, /Translation not complete/);
  assert.match(page.text, /Unreviewed/);

  // An untranslated Bahasa Malaysia draft cannot be marked reviewed.
  const ms = repo.getSocialDraft(id, 'ms', 'caption');
  res = await adminPost(`/admin/articles/${id}/social/save`, { lang: 'ms', format: 'caption', content: ms.content, mark_reviewed: '1' });
  assert.equal(res.status, 422);
  res = await adminPost(`/admin/articles/${id}/social/save`, { lang: 'ms', format: 'caption', content: 'Mahkamah memerintahkan majikan membayar gaji.', mark_translated: '1', mark_reviewed: '1' });
  assert.equal(res.status, 303);
  assert.equal(repo.getSocialDraft(id, 'ms', 'caption').review_status, 'reviewed');
  assert.equal(repo.getSocialDraft(id, 'en', 'caption').review_status, 'unreviewed', 'languages are reviewed separately');

  // Editing a reviewed draft clears the review.
  await adminPost(`/admin/articles/${id}/social/save`, { lang: 'ms', format: 'caption', content: 'Teks baharu.' });
  assert.equal(repo.getSocialDraft(id, 'ms', 'caption').review_status, 'unreviewed');

  assert.equal((await get(`/admin/articles/${id}/social/carousel?lang=en`)).status, 200);
});

test('social drafts are not offered before review', async () => {
  const created = await adminPost('/admin/articles', { kind: 'explainer' });
  const draftId = Number(/\/admin\/articles\/(\d+)/.exec(created.location)[1]);
  const res = await adminPost(`/admin/articles/${draftId}/social/generate`, { lang: 'en', engine: 'template' });
  assert.equal(res.status, 422);
  assert.equal(repo.getSocialDrafts(draftId).length, 0);
});

test('editing after review sends the article back to draft', async () => {
  const a = repo.createArticle({ kind: 'explainer', title: 'Can they?', dek: 'Maybe.', what_happened: 'A scenario.', decision: 'A position.', why_it_matters: 'Why.', limits: 'Limits.', author: 'R', topic: 'consumers' }, 'T');
  repo.addSource(a.id, { title: 'Act', source_type: 'legislation', url: 'https://law.test/act' }, 'T');
  repo.setSourceChecked(a.id, repo.getSources(a.id)[0].id, true, 'T');
  assert.equal(repo.transitionArticle(a.id, 'source_checked', {}, 'T').ok, true);
  assert.equal(repo.transitionArticle(a.id, 'reviewed', { note: 'ok' }, 'T').ok, true);
  const res = repo.updateArticle(a.id, { decision: 'A different position.' }, 'T');
  assert.equal(res.sentBack, true);
  assert.equal(repo.getArticle(a.id).status, 'draft');
});

test('scheduled articles publish at their time, carrying the earlier human approval', async () => {
  const a = repo.createArticle({ kind: 'explainer', title: 'Scheduled one', dek: 'D.', what_happened: 'S.', decision: 'P.', why_it_matters: 'W.', limits: 'L.', author: 'R', topic: 'business' }, 'T');
  repo.addSource(a.id, { title: 'Act', source_type: 'legislation', url: 'https://law.test/act' }, 'T');
  repo.setSourceChecked(a.id, repo.getSources(a.id)[0].id, true, 'T');
  repo.transitionArticle(a.id, 'source_checked', {}, 'T');
  repo.transitionArticle(a.id, 'reviewed', { note: 'ok' }, 'T');
  const when = new Date(Date.now() + 60000).toISOString();
  assert.equal(repo.transitionArticle(a.id, 'scheduled', { approve: true, scheduledFor: when }, 'Approver').ok, true);
  assert.equal(repo.publishDue(new Date()), 0);
  assert.equal(repo.publishDue(new Date(Date.now() + 120000)), 1);
  const after = repo.getArticle(a.id);
  assert.equal(after.status, 'published');
  assert.equal(after.approved_by, 'Approver');
});

test('sample content never shows on the public site outside preview mode', async () => {
  const a = repo.createArticle({ kind: 'explainer', title: 'Sample only', dek: 'D.', topic: 'family' }, 'Seed', { isDemo: true });
  q.run(`UPDATE articles SET status = 'published', published_at = ? WHERE id = ?`, new Date().toISOString(), a.id);
  assert.equal((await get(`/can-they-do-that/${a.slug}`)).status, 404);
  assert.doesNotMatch((await get('/')).text, /Sample only/);
  assert.equal((await get('/topics/family')).status, 404);
});

test('newsletter: consent required, success only after the address is saved', async () => {
  let res = await post('/newsletter/subscribe', { email: 'reader@mail.test', src: '/explained/x' });
  assert.equal(res.status, 422);
  assert.match(res.text, /Tick the box/);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM subscribers').n, 0);

  res = await post('/newsletter/subscribe', { email: 'not-an-email', consent: '1' });
  assert.equal(res.status, 422);
  assert.match(res.text, /valid email/);
  assert.match(res.text, /value="not-an-email"/, 'the form keeps what was typed');

  res = await post('/newsletter/subscribe', { email: 'Reader@Mail.test', consent: '1', topics: ['work', 'scams', 'bogus'], src: `/explained/${slug}` });
  assert.equal(res.status, 200);
  assert.match(res.text, /You are subscribed/);
  const s = q.get('SELECT * FROM subscribers WHERE email = ?', 'reader@mail.test');
  assert.equal(s.status, 'subscribed');
  assert.equal(s.topics, 'work,scams');
  assert.ok(s.consent_at && s.consent_text.includes('I agree'));
  assert.equal(s.source_path, `/explained/${slug}`);
  assert.equal(s.audience, '', 'reader type is optional');

  // Honeypot and cross-site posts are refused and save nothing.
  assert.equal((await post('/newsletter/subscribe', { email: 'bot@mail.test', consent: '1', website: 'http://spam' })).status, 400);
  assert.equal((await post('/newsletter/subscribe', { email: 'x@mail.test', consent: '1' }, { headers: { origin: 'https://evil.test' } })).status, 403);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM subscribers').n, 1);

  // A repeat signup cannot change someone else's preferences.
  res = await post('/newsletter/subscribe', { email: 'reader@mail.test', consent: '1', topics: ['family'] });
  assert.equal(res.status, 200);
  assert.doesNotMatch(res.text, /preferences\?token/);
  assert.equal(q.get('SELECT topics FROM subscribers WHERE id = ?', s.id).topics, 'work,scams');
});

test('newsletter: preferences and unsubscribe work by private link', async () => {
  const s = q.get('SELECT * FROM subscribers WHERE email = ?', 'reader@mail.test');
  assert.equal((await get('/newsletter/preferences?token=nope')).status, 404);
  let res = await post(`/newsletter/preferences?token=${s.token}`, { topics: ['consumers'] });
  assert.equal(res.status, 200);
  assert.match(res.text, /Saved/);
  assert.equal(q.get('SELECT topics FROM subscribers WHERE id = ?', s.id).topics, 'consumers');

  // Opening the unsubscribe link does not unsubscribe (mail scanners follow links); confirming does.
  res = await get(`/newsletter/unsubscribe?token=${s.token}`);
  assert.equal(q.get('SELECT status FROM subscribers WHERE id = ?', s.id).status, 'subscribed');
  res = await post(`/newsletter/unsubscribe?token=${s.token}`, {}, { headers: { origin: '' } });
  assert.equal(res.status, 200);
  assert.equal(q.get('SELECT status FROM subscribers WHERE id = ?', s.id).status, 'unsubscribed');

  const csv = await get('/admin/subscribers.csv');
  assert.equal(csv.status, 200);
  assert.doesNotMatch(csv.text, /reader@mail\.test/, 'unsubscribed addresses are not exported');
});

test('workshops: interest is captured; nothing is bookable until confirmed', async () => {
  const page = await get('/workshops');
  assert.match(page.text, /Tell us what you would come to/);
  assert.doesNotMatch(page.text, /Open for booking/);

  let res = await adminPost('/admin/workshops', { title: 'Know your rights at work', summary: 'A proposed session.' });
  const wid = Number(/\/admin\/workshops\/(\d+)/.exec(res.location)[1]);
  const w = repo.getWorkshop(wid);
  const pub = await get('/workshops');
  assert.match(pub.text, /Proposed\. Not yet scheduled\./);
  assert.doesNotMatch(pub.text, /Request a place/);

  // Confirming with details missing is refused.
  res = await adminPost(`/admin/workshops/${wid}/status`, { status: 'confirmed', confirm: '1' });
  assert.equal(res.status, 422);
  assert.match(res.text, /confirmed presenter is required/);
  assert.equal((await post(`/workshops/${w.slug}/book`, { name: 'R', email: 'r@mail.test', consent: '1' })).status, 422);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM bookings').n, 0);

  res = await post('/workshops/interest', { email: 'keen@mail.test', workshop_id: String(wid), price_band: '30_60', format_pref: 'online_evening', question: 'Notice periods?' });
  assert.equal(res.status, 422, 'consent is required');
  res = await post('/workshops/interest', { email: 'keen@mail.test', workshop_id: String(wid), price_band: '30_60', format_pref: 'online_evening', question: 'Notice periods?', consent: '1' });
  assert.equal(res.status, 200);
  assert.match(res.text, /Your interest is registered/);
  const row = q.get('SELECT * FROM workshop_interest');
  assert.equal(row.email, 'keen@mail.test');
  assert.equal(row.price_band, '30_60');

  // Fill in real details, confirm, and take a booking request. Revenue counts only when payment is recorded.
  await adminPost(`/admin/workshops/${wid}`, {
    title: w.title, summary: w.summary, presenter: 'A. Presenter', scope: 'Pay, dismissal, resignation.', starts_at_local: '2099-01-10T20:00',
    duration_minutes: '90', price_myr: '49', capacity: '1', delivery: 'Live online', delivery_details: 'Zoom', payment_instructions: 'Bank transfer, reference your name.',
  });
  res = await adminPost(`/admin/workshops/${wid}/status`, { status: 'confirmed', confirm: '1' });
  assert.equal(res.status, 303);
  assert.match((await get(`/workshops/${w.slug}`)).text, /RM49/);
  res = await post(`/workshops/${w.slug}/book`, { name: 'Reader One', email: 'r1@mail.test', consent: '1' });
  assert.equal(res.status, 200);
  assert.match(res.text, /Bank transfer, reference your name\./);
  assert.match((await post(`/workshops/${w.slug}/book`, { name: 'Reader Two', email: 'r2@mail.test', consent: '1' })).text, /full/);

  const { dashboard } = await import('../src/analytics.js');
  assert.equal(dashboard(30).revenueCents, 0, 'a request is not revenue');
  const bid = q.get('SELECT id FROM bookings').id;
  res = await adminPost(`/admin/bookings/${bid}`, { status: 'confirmed', amount_myr: '49', payment_ref: '' });
  assert.equal(res.status, 422, 'a paid booking needs a payment reference');
  await adminPost(`/admin/bookings/${bid}`, { status: 'confirmed', amount_myr: '49', payment_ref: 'TXN-1' });
  const d = dashboard(30);
  assert.equal(d.bookings, 1);
  assert.equal(d.revenueCents, 4900);

  // Removing a required detail withdraws the workshop from sale.
  await adminPost(`/admin/workshops/${wid}`, { presenter: '' });
  assert.equal(repo.getWorkshop(wid).status, 'concept');
});

test('legal help: closed until the recipient and their connection to Lawgistics are named; introductions need recorded verification', async () => {
  assert.match((await get('/legal-help')).text, /not taking enquiries/);
  const data = { name: 'Reader', email: 'r@mail.test', message: 'I need help with a tenancy dispute please.', consent_contact: '1' };
  assert.equal((await post('/legal-help', data)).status, 403);

  let res = await adminPost('/admin/settings', { help_enabled: '1', help_recipient: '' });
  assert.equal(res.status, 422);
  res = await adminPost('/admin/settings', { help_enabled: '1', help_recipient: 'The editor of Lawgistics Malaysia. Not a law firm.' });
  assert.equal(res.status, 422);
  assert.match(res.text, /connected to Lawgistics/);
  const connection = 'The editor works for Lawgistics. Enquiries are not passed to lawyers in its network.';
  res = await adminPost('/admin/settings', { help_enabled: '1', help_recipient: 'The editor of Lawgistics Malaysia. Not a law firm.', help_connection: connection, introductions_enabled: '1' });
  assert.equal(res.status, 422);
  assert.match(res.text, /record who verified/);
  res = await adminPost('/admin/settings', { help_enabled: '1', help_recipient: 'The editor of Lawgistics Malaysia. Not a law firm.', help_connection: connection });
  assert.equal(res.status, 303);

  const page = await get('/legal-help');
  assert.match(page.text, /The editor of Lawgistics Malaysia\. Not a law firm\./);
  assert.match(page.text, /Connection to Lawgistics/);
  assert.match(page.text, /Enquiries are not passed to lawyers in its network\./);
  assert.match(page.text, /href="\/about#who"/);
  assert.doesNotMatch(page.text, /not paid for introductions/);
  assert.match(page.text, /not passed to any law firm/);
  assert.doesNotMatch(page.text, /name="consent_share"/);

  res = await post('/legal-help', { ...data, consent_contact: '' });
  assert.equal(res.status, 422);
  res = await post('/legal-help', { ...data, consent_share: '1' });
  assert.equal(res.status, 200);
  assert.match(res.text, /has been received/);
  const e = q.get('SELECT * FROM enquiries');
  assert.equal(e.consent_share_at, null, 'sharing consent is ignored while introductions are disabled');
  assert.equal(e.recipient_snapshot, 'The editor of Lawgistics Malaysia. Not a law firm.');
  assert.equal(e.connection_snapshot, connection, 'the enquiry records the connection the reader was shown');
});

test('analytics: real visits are counted without any personal data', async () => {
  q.run('DELETE FROM events');
  const first = await fetch(`${base}/explained/${slug}?utm_source=instagram&utm_campaign=wages_post`, { headers: { 'user-agent': UA } });
  const visitCookie = first.headers.get('set-cookie');
  assert.match(visitCookie, /^lg_v=\d{4}-\d{2}-\d{2}\.\d{4}-\d{2}-\d{2};/);
  await fetch(`${base}/newsletter`, { headers: { 'user-agent': UA, cookie: visitCookie.split(';')[0], referer: `${base}/explained/${slug}` } });
  await fetch(`${base}/`, { headers: { 'user-agent': 'Googlebot/2.1' } });
  await fetch(`${base}/`, { headers: { 'user-agent': UA, dnt: '1' } });
  await get('/'); // signed-in editor: not counted
  // A browser whose cookie shows an earlier first visit counts as returning.
  await fetch(`${base}/`, { headers: { 'user-agent': UA, cookie: 'lg_v=2020-01-01.2020-01-01' } });
  await post('/newsletter/subscribe', { email: 'second@mail.test', consent: '1', src: `/explained/${slug}` });

  const events = q.all('SELECT * FROM events ORDER BY id');
  assert.equal(events.filter((e) => e.type === 'pageview').length, 3);
  assert.equal(events[0].source, 'instagram');
  assert.equal(events[0].utm_campaign, 'wages_post');
  assert.equal(events[0].article_id, id);
  assert.equal(events[0].new_visit, 1);
  assert.equal(events[1].new_visit, 0);
  assert.equal(events[2].is_returning, 1);
  assert.equal(events.filter((e) => e.type === 'newsletter_signup')[0].path, `/explained/${slug}`);
  const dump = JSON.stringify(events);
  assert.doesNotMatch(dump, /mail\.test|Mozilla|127\.0\.0\.1/, 'no emails, user agents or IP addresses in analytics');
  assert.deepEqual(Object.keys(events[0]).sort(), ['article_id', 'created_at', 'day', 'id', 'is_returning', 'new_visit', 'path', 'ref_host', 'source', 'type', 'utm_campaign']);

  const { dashboard } = await import('../src/analytics.js');
  const d = dashboard(30);
  assert.equal(d.visits, 2);
  assert.equal(d.returningVisits, 1);
  assert.equal(d.articleViews, 1);
  assert.equal(d.topArticles[0].id, id);
  assert.ok(d.sources.some((s) => s.source === 'instagram'));
});

test('earlier addresses redirect to the explained section', async () => {
  const old = await get(`/updates/${slug}?utm_source=instagram`);
  assert.equal(old.status, 301);
  assert.equal(old.headers.get('location'), `/explained/${slug}?utm_source=instagram`);
  assert.equal((await get('/court-updates')).headers.get('location'), '/explained');
  assert.equal((await get(`/court-updates/${slug}`)).headers.get('location'), `/explained/${slug}`);
  assert.equal((await get('/explained')).status, 200);
});

test('the hook line and court city appear on the article and lead the social cover', async () => {
  const a = repo.createArticle({ kind: 'court_update', hook: 'Paid parking. The car was stolen anyway.', title: 'Not responsible for theft?', dek: 'D.', what_happened: 'S.', decision: 'P.', why_it_matters: 'W.', limits: 'L.', record: 'Finding: X.', author: 'R', topic: 'consumers', court: 'Court of Appeal', court_place: 'Putrajaya', procedural_stage: 'appeal_decided', decision_date: '2026-01-02' }, 'T');
  repo.addSource(a.id, { title: 'Judgment', source_type: 'judgment', url: 'https://law.test/j' }, 'T');
  repo.setSourceChecked(a.id, repo.getSources(a.id)[0].id, true, 'T');
  repo.transitionArticle(a.id, 'source_checked', {}, 'T');
  repo.transitionArticle(a.id, 'reviewed', { note: 'ok' }, 'T');
  assert.equal(repo.transitionArticle(a.id, 'published', { approve: true }, 'T').ok, true);
  const page = await get(`/explained/${a.slug}`);
  assert.match(page.text, /Paid parking\. The car was stolen anyway\./);
  assert.match(page.text, /Putrajaya/);
  const { generateTemplateDrafts, parseSlides } = await import('../src/social.js');
  const cover = parseSlides(generateTemplateDrafts(repo.getArticle(a.id), 'en', 'https://site.test/x').carousel)[0];
  assert.equal(cover.heading, 'COURT OF APPEAL · PUTRAJAYA');
  assert.deepEqual(cover.lines.slice(0, 2), ['Paid parking. The car was stolen anyway.', 'Not responsible for theft?']);
  const long = repo.updateArticle(a.id, { hook: 'x'.repeat(100) }, 'T', { revisionKind: 'update', revisionNote: 'n' });
  assert.equal(long.ok, true);
});

test('the Court Edit lists recent library additions by decision date and only links into the library', async () => {
  const pageRes = await get('/court-edit');
  assert.equal(pageRes.status, 200);
  const first = pageRes.text.indexOf('Appeal allowed in part');
  const second = pageRes.text.indexOf('Claim dismissed with costs');
  assert.ok(first > 0 && second > first, 'newest addition first');
  assert.match(pageRes.text, /href="https:\/\/library\.test\/court-updates\/2026-11-23\/gamma-v-delta\/"/);
  assert.doesNotMatch(pageRes.text, /evil\.test|Should never appear/);
  assert.match((await get('/')).text, /The Court Edit/);
});

test('a photograph credit links to its source and licence, and unsafe source links are dropped', async () => {
  const before = repo.updateArticle(id, { image_source: 'javascript:alert(1)' }, 'T', { revisionKind: 'update', revisionNote: 'n' });
  assert.equal(before.ok, true);
  assert.equal(repo.getArticle(id).image_source, '');
  repo.updateArticle(id, {
    image_alt: 'Terrace houses.', image_credit: 'Illustrative, not the house in this case: A Photographer, Wikimedia Commons',
    image_licence: 'CC BY-SA 4.0', image_source: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
  }, 'T', { revisionKind: 'update', revisionNote: 'n' });
  q.run("UPDATE articles SET image_path = '/media/example.jpg' WHERE id = ?", id);
  const page = (await get(`/explained/${slug}`)).text;
  assert.match(page, /Illustrative, not the house in this case: <a href="https:\/\/commons\.wikimedia\.org\/wiki\/File:Example\.jpg">A Photographer, Wikimedia Commons<\/a>/);
  assert.match(page, /<a href="https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\/" rel="license">CC BY-SA 4\.0<\/a>/);
  q.run("UPDATE articles SET image_path = '', image_alt = '', image_credit = '', image_licence = '', image_source = '' WHERE id = ?", id);
});

test('lawyers: a page of their own, reader type on signup, the practitioner edition and the platform kept apart', async () => {
  const page = await get('/for-lawyers');
  assert.equal(page.status, 200);
  assert.match(page.text, /href="https:\/\/library\.test\/court-updates\/2026-11-23\/gamma-v-delta\/"/, 'shows The Court Edit');
  assert.match(page.text, /Also from Lawgistics/);
  assert.match(page.text, /<aside class="apart" aria-labelledby="fl-platform">/);
  assert.doesNotMatch(page.text, /no bearing on what we report/, 'no independence promise until the publisher writes one');
  assert.match(page.text, /<option value="lawyer">A lawyer or legal professional<\/option>/);
  assert.doesNotMatch(page.text, /value="lawyer" (checked|selected)/, 'nothing is chosen for the reader');
  // A mistake on this page's form is shown on this page.
  const bad = await post('/newsletter/subscribe', { email: 'nope', consent: '1', audience: 'lawyer', src: '/for-lawyers' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Subscribe as a lawyer/);
  assert.match(bad.text, /<option value="lawyer" selected>/, 'the choice is kept');
  assert.match((await get('/')).text, /href="\/for-lawyers"/);
  const about = (await get('/about')).text;
  assert.match(about, /refers matters to lawyers in its network/);
  assert.match(about, /practising litigation firm/);
  await adminPost('/admin/settings', { independence_statement: 'We do not accept payment for coverage.' });
  assert.match((await get('/about')).text, /We do not accept payment for coverage\./);
  assert.match((await get('/for-lawyers')).text, /We do not accept payment for coverage\./);
  await adminPost('/admin/settings', { independence_statement: '' });
  assert.match((await get('/sitemap.xml')).text, /\/for-lawyers/);

  let res = await post('/newsletter/subscribe', { email: 'counsel@firm.test', consent: '1', audience: 'lawyer', src: '/for-lawyers' });
  assert.equal(res.status, 200);
  const s = q.get('SELECT * FROM subscribers WHERE email = ?', 'counsel@firm.test');
  assert.equal(s.audience, 'lawyer');
  res = await post('/newsletter/subscribe', { email: 'odd@mail.test', consent: '1', audience: '<script>' });
  assert.equal(q.get('SELECT audience FROM subscribers WHERE email = ?', 'odd@mail.test').audience, '', 'unknown reader types are not stored');
  await post('/newsletter/subscribe', { email: 'proto@mail.test', consent: '1', audience: 'constructor', topics: ['toString', 'work'] });
  const proto = q.get('SELECT audience, topics FROM subscribers WHERE email = ?', 'proto@mail.test');
  assert.equal(proto.audience, '', 'built-in property names are not reader types');
  assert.equal(proto.topics, 'work');
  assert.equal((await get('/topics/constructor')).status, 404);
  assert.equal((await get('/topics/__proto__')).status, 404);

  // A subscriber can change or clear it; a topics-only save keeps it.
  await post(`/newsletter/preferences?token=${s.token}`, { topics: ['work'], audience: 'student' });
  assert.equal(q.get('SELECT audience FROM subscribers WHERE id = ?', s.id).audience, 'student');
  await post(`/newsletter/preferences?token=${s.token}`, { topics: ['work'], audience: '' });
  assert.equal(q.get('SELECT audience FROM subscribers WHERE id = ?', s.id).audience, '');
  await post(`/newsletter/preferences?token=${s.token}`, { topics: ['work'], audience: 'lawyer' });

  const all = await get('/admin/subscribers.csv');
  assert.match(all.text, /reading_as/);
  const lawyers = await get('/admin/subscribers.csv?audience=lawyer');
  assert.match(lawyers.text, /counsel@firm\.test/);
  assert.doesNotMatch(lawyers.text, /odd@mail\.test/);
  assert.match((await get('/admin/subscribers.csv?audience=none')).text, /odd@mail\.test/);
  assert.equal((await get('/admin/subscribers.csv?audience=bogus')).status, 400, 'an unknown filter is refused, not silently empty');

  const nl = await get('/admin/newsletter?edit=1');
  assert.match(nl.text, /THE COURT EDIT/);
  assert.match(nl.text, /https:\/\/library\.test\/court-updates\/2026-11-23\/gamma-v-delta\//);
  assert.match((await get('/admin')).text, /Who subscribes/);

  // A story drafted from a library summary links lawyers to it from the case file.
  assert.doesNotMatch((await get(`/explained/${slug}`)).text, /Full case summary for lawyers/);
  q.run("INSERT INTO sources(article_id, url, title, source_type, note, checked, created_at) VALUES(?, 'https://library.test/court-updates/2026-11-23/gamma-v-delta/', 'Library summary', 'own_summary', '', 1, ?)", id, new Date().toISOString());
  assert.match((await get(`/explained/${slug}`)).text, /href="https:\/\/library\.test\/court-updates\/2026-11-23\/gamma-v-delta\/">Full case summary for lawyers/);
  q.run("DELETE FROM sources WHERE article_id = ? AND source_type = 'own_summary'", id);
});

/* ---------- scam first aid ---------- */

const scam = await import('../src/scamhelp.js');
/** A reader with no workspace session. */
const reader = async (p, headers = {}) => {
  const res = await fetch(base + p, { redirect: 'manual', headers: { 'user-agent': UA, ...headers } });
  return { status: res.status, text: await res.text(), headers: res.headers, location: res.headers.get('location') };
};
const LAWYER = { signed_by: 'Aisha Rahman', signed_role: 'Advocate and Solicitor of the High Court of Malaya', points: '1', confirm: '1' };
/** The Bahasa Malaysia page shows the lawyer's role to its readers, so the workspace asks for it in Bahasa Malaysia. */
const MS_ROLE = 'Peguam Bela dan Peguam Cara Mahkamah Tinggi Malaya';
const signOff = (lang, over = {}) => adminPost(`/admin/scam-help/${lang}/signoff`, { ...LAWYER, hash: scam.contentHash(lang), ...over });
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const minuteNow = () => Math.floor(Date.now() / 60000);
/** The words a reader sees: scripts and tags removed, entities decoded, spaces collapsed. Tags inside a sentence take no room. */
const visibleText = (markup) => markup.replace(/<script[\s\S]*?<\/script>/g, ' ')
  .replace(/<\/?(?:a|b|strong|em|i|span|q|time|abbr|small|cite|mark)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** A published story on the scams desk, made in the first test below. */
let scamStory = '';

test('scam first aid: nothing is public until a lawyer has signed off the exact text', async () => {
  const hidden = ['/scam-help', '/scam-help/', '/bantuan-scam', '/scam', '/kena-scam', '/scam-help?thanks=1', `/scam-help?thanks=${minuteNow()}`, scam.cardPath('en'), scam.cardPath('ms'), '/scam-help/share.png',
    // Its about-and-privacy page is part of the same text, so it is hidden with it.
    '/scam-help/about', '/scam-help/about/', '/bantuan-scam/tentang'];
  for (const p of hidden) assert.equal((await reader(p)).status, 404, p);
  assert.doesNotMatch((await reader('/sitemap.xml')).text, /scam-help|bantuan-scam/);
  for (const p of ['/', '/about', '/legal-help', '/privacy']) assert.doesNotMatch((await reader(p)).text, /scam-help|bantuan-scam|scam (help|first aid) page/i, p);
  // A story about scams, and its desk, do not point to a page that is not public.
  const a = repo.createArticle({ kind: 'court_update', title: 'Bank ordered to repay a scam victim', dek: 'D.', what_happened: 'S.', decision: 'P.', why_it_matters: 'W.', limits: 'L.', record: 'Finding: X.', author: 'R', topic: 'scams', court: 'High Court', court_place: 'Kuala Lumpur', procedural_stage: 'decided_first', decision_date: '2026-01-02' }, 'T');
  repo.addSource(a.id, { title: 'Judgment', source_type: 'judgment', url: 'https://law.test/j' }, 'T');
  repo.setSourceChecked(a.id, repo.getSources(a.id)[0].id, true, 'T');
  repo.transitionArticle(a.id, 'source_checked', {}, 'T');
  repo.transitionArticle(a.id, 'reviewed', { note: 'ok' }, 'T');
  assert.equal(repo.transitionArticle(a.id, 'published', { approve: true }, 'T').ok, true);
  scamStory = `/explained/${a.slug}`;
  for (const p of [scamStory, '/topics/scams']) {
    const res = await reader(p);
    assert.equal(res.status, 200, p);
    assert.doesNotMatch(res.text, /sos-strip|scam-help|bantuan-scam/, p);
  }
  // Nothing can be counted for a page that is not public.
  assert.equal((await post('/scam-help/count', { a: 'call', l: 'en' })).status, 404);
  assert.equal((await post('/scam-help/feedback', { a: 'yes', l: 'en' })).status, 404);

  // The workspace shows the draft, the points to settle, and the text version a sign-off would cover.
  const anon = await reader('/admin/scam-help/preview/en');
  assert.equal(anon.status, 303);
  assert.equal(anon.location, '/admin/login');
  const ws = await get('/admin/scam-help');
  assert.equal(ws.status, 200);
  assert.equal((ws.text.match(/Not public/g) || []).length, 2);
  assert.match(ws.text, /Check before sign-off/);
  assert.match(ws.text, new RegExp(`<code>${scam.contentHash('en')}</code>`));
  assert.match(ws.text, new RegExp(`<code>${scam.contentHash('ms')}</code>`));
  assert.match(ws.text, /No sign-off has been recorded\./);
  assert.match((await get('/admin')).text, /Scam first aid page signed off by a lawyer \(English\)/);
  // Whoever signs off also sees what else the sign-off covers: the line shown with scam stories, and the share picture.
  assert.equal((ws.text.match(/Also covered by this sign-off/g) || []).length, 2);
  assert.match(ws.text, /<q><strong>Just been scammed\?<\/strong> Call 997, then your bank\. The first steps, on one page\.<\/q>/);
  assert.match(ws.text, /<q lang="ms-MY"><strong>Baru kena scam\?<\/strong> Hubungi 997, kemudian bank anda\./);
  assert.match(ws.text, new RegExp(`<img src="/admin/scam-help/card/en\\?v=${scam.contentHash('en')}" width="1200" height="630"`));
  assert.equal((ws.text.match(/The English text this page was checked against\./g) || []).length, 1, 'said for Bahasa Malaysia only');
  const shot = await fetch(`${base}/admin/scam-help/card/ms`, { headers: { cookie } });
  assert.equal(shot.status, 200);
  assert.equal(shot.headers.get('content-type'), 'image/png');
  assert.equal(Buffer.from(await shot.arrayBuffer()).equals(scam.shareCard('ms')), true);
  assert.equal((await reader('/admin/scam-help/card/en')).status, 303, 'the workspace copy of the picture needs a session');
  assert.equal((await get('/admin/scam-help/card/zz')).status, 404);

  const draft = await get('/admin/scam-help/preview/en');
  assert.equal(draft.status, 200);
  assert.match(draft.text, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(draft.text, /Workspace preview, English, text version [0-9a-f]{12}\. Not signed off\. Not visible to the public\./);
  assert.match(draft.text, /Draft\. A lawyer has not checked this text yet\./);
  assert.match(draft.text, /<a class="call" href="tel:997" data-count="call">/);
  assert.doesNotMatch(draft.text, /application\/ld\+json/, 'a draft makes no claim to search engines');
  assert.match(draft.text, /<button class="btn" type="submit" name="a" value="yes" disabled>/, 'a draft cannot be answered');
  // Points for the lawyer never appear on the page itself.
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  for (const notes of Object.values(scam.REVIEW_NOTES)) for (const n of notes) assert.equal(draft.text.includes(esc(n).slice(0, 60)), false);
  const draftMs = (await get('/admin/scam-help/preview/ms')).text;
  assert.match(draftMs, /<html lang="ms-MY">/);
  assert.match(draftMs, /Draf\. Teks ini belum disemak oleh peguam\./);
  assert.equal((await get('/admin/scam-help/preview/zz')).status, 404);

  // The sign-off also covers the page's own about-and-privacy page, so the workspace shows that too, and the
  // points to settle about it. Inside the preview, the links between the two pages and the two languages stay in the preview.
  assert.match(ws.text, /The page's own about-and-privacy page, which says who publishes it, how it is checked and what it records: <a href="\/admin\/scam-help\/preview\/en\/about" target="_blank" rel="noopener">About the scam first aid page, and your privacy<\/a>\. It is public while this page is, at <code>\/scam-help\/about<\/code>\./);
  assert.match(ws.text, /<a href="\/admin\/scam-help\/preview\/ms\/about" target="_blank" rel="noopener" lang="ms-MY">Tentang halaman bantuan awal scam, dan privasi anda<\/a>/);
  assert.match(ws.text, /<h3>The about-and-privacy page: About the scam first aid page, and your privacy<\/h3><ul class="warnings"><li>The about-and-privacy page was drafted by software, like the rest\./);
  assert.match(draft.text, /<a href="\/admin\/scam-help\/preview\/en\/about#privacy">What we record, in full<\/a>/);
  assert.match(draft.text, /<a href="\/admin\/scam-help\/preview\/en\/about#who">Who is behind this page<\/a>/);
  assert.match(draft.text, /<a class="sos__lang" href="\/admin\/scam-help\/preview\/ms" lang="ms-MY" hreflang="ms-MY">/);
  assert.doesNotMatch(draft.text, /href="\/(scam-help|bantuan-scam)[\/"#]/, 'no link in the preview leads to an address that is a 404 for now');
  assert.equal((await reader('/admin/scam-help/preview/en/about')).status, 303, 'the preview needs a session');
  const aboutDraft = await get('/admin/scam-help/preview/en/about');
  assert.equal(aboutDraft.status, 200);
  assert.match(aboutDraft.text, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(aboutDraft.text, /Workspace preview, English, text version [0-9a-f]{12}\. Not signed off\. Not visible to the public\./);
  assert.match(aboutDraft.text, /<h1 class="sos__title sos__title--about">About the scam first aid page, and your privacy<\/h1>/);
  assert.match(aboutDraft.text, /Draft\. A lawyer has not checked this text yet\./);
  assert.doesNotMatch(aboutDraft.text, /application\/ld\+json/);
  assert.match(aboutDraft.text, /<a class="more more--back" href="\/admin\/scam-help\/preview\/en">/);
  assert.match(aboutDraft.text, /<a class="sos__lang" href="\/admin\/scam-help\/preview\/ms\/about" lang="ms-MY" hreflang="ms-MY">/);
  assert.match((await get('/admin/scam-help/preview/ms/about')).text, /<h1 class="sos__title sos__title--about">Tentang halaman bantuan awal scam, dan privasi anda<\/h1>/);
  assert.equal((await get('/admin/scam-help/preview/zz/about')).status, 404);
});

test('scam first aid: a sign-off needs names, both confirmations and the text as it stands', async () => {
  const count = () => q.get('SELECT COUNT(*) AS n FROM page_signoffs').n;
  const empty = await adminPost('/admin/scam-help/en/signoff', {});
  assert.equal(empty.status, 422);
  for (const re of [/Name the lawyer who checked this text/, /Say what the lawyer is/, /every point listed/, /Tick the approval statement/, /The text has changed since this page was opened/]) assert.match(empty.text, re);
  for (const [over, re] of [
    [{ signed_by: '   ' }, /Name the lawyer/],
    [{ signed_role: '' }, /Say what the lawyer is/],
    [{ points: '' }, /every point listed/],
    [{ confirm: '' }, /Tick the approval statement/],
    [{ hash: '000000000000' }, /The text has changed/],
    [{ hash: scam.contentHash('ms') }, /The text has changed/],
    // The name and role are printed on the page. They cannot be used to add a line of their own.
    [{ signed_by: 'Aisha Rahman, www.example.test' }, /cannot hold a web address, an email address or a telephone number/],
    [{ signed_role: 'Advocate and Solicitor. Call 012-345 6789' }, /cannot hold a web address, an email address or a telephone number/],
  ]) {
    const res = await signOff('en', over);
    assert.equal(res.status, 422);
    assert.match(res.text, re);
  }
  // What was typed is kept, so the form does not have to be filled in again.
  assert.match((await signOff('en', { confirm: '' })).text, /name="signed_by" maxlength="200" value="Aisha Rahman"/);
  // Bahasa Malaysia also needs whoever checked it against the English.
  const noReader = await signOff('ms');
  assert.equal(noReader.status, 422);
  assert.match(noReader.text, /Name the person who checked the Bahasa Malaysia against the English/);
  assert.equal((await signOff('ms', { language_checked_by: 'nurul@example.test' })).status, 422);
  // The Bahasa Malaysia form asks for the lawyer's role in Bahasa Malaysia, because that page shows it.
  assert.match(noReader.text, /Shown to readers on the Bahasa Malaysia page, so write it in Bahasa Malaysia\. For example: Peguam Bela dan Peguam Cara Mahkamah Tinggi Malaya\./);
  assert.equal((await adminPost('/admin/scam-help/zz/signoff', LAWYER)).status, 404);
  // A sign-off is a workspace action: it needs a session and its token.
  assert.equal((await post('/admin/scam-help/en/signoff', { ...LAWYER, hash: scam.contentHash('en') })).status, 303);
  assert.equal((await post('/admin/scam-help/en/signoff', { ...LAWYER, hash: scam.contentHash('en'), _csrf: 'wrong' }, { headers: { cookie } })).status, 403);
  assert.equal(count(), 0);
  assert.equal((await reader('/scam-help')).status, 404);
});

test('scam first aid: the signed-off English page gives the steps, names who checked it and asks for nothing', async () => {
  const done = await signOff('en');
  assert.equal(done.status, 303);
  assert.equal(done.location, '/admin/scam-help?msg=signedoff');
  const record = q.get("SELECT * FROM page_signoffs WHERE lang = 'en'");
  assert.equal(record.content_hash, scam.contentHash('en'));
  assert.equal(record.recorded_by, 'Test Editor');
  assert.equal(record.statement, 'Aisha Rahman has read every line of the English text of this page against its sources, and approves it for the public.');

  const page = await reader('/scam-help');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-cache', 'a page that is taken down must not linger in a cache');
  assert.match(page.text, /<html lang="en-MY">/);
  // The title a search engine shows carries the country and the number, so the answer is in the result itself.
  assert.match(page.text, /<title>Scammed in Malaysia\? Call 997\. What to do in the first hour \| Lawgistics Malaysia<\/title>/);
  // So does the first sentence, which has to make sense when it is quoted on its own.
  assert.match(page.text, /<p class="sos__intro">If a scammer has your money, call 997 now\. The sooner the banks know, the better the chance of stopping it\.<\/p>/);
  assert.match(page.text, /<meta name="robots" content="max-image-preview:large, max-snippet:-1">/);
  assert.match(page.text, /<link rel="canonical" href="http:\/\/site\.test\/scam-help">/);
  assert.match(page.text, /<h1 class="sos__title">Scammed\?<br>Do this now\.<\/h1>/);
  assert.match(page.text, /<a class="call" href="tel:997" data-count="call">/);
  // The promise is about this page. Other parts of the site do take names and payments, so it does not speak for them.
  assert.match(page.text, /This page is free\. It does not ask for money, your name, your IC number or your bank details, and there is nothing to fill in\. Nobody will contact you because you opened it\./);
  // A reader whose phone the scammer may control is told so straight after the call button, before any other step.
  assert.match(page.text, /<\/a>\s*<p class="sos__alt sos__alt--mark">If you installed an app the scammer sent, or let them control your phone, call from another phone if you can\.<\/p>\s*<p class="sos__alt">Cannot get through\?/);
  // The centre is called the NSRC throughout: in Malaysia a "scam centre" is where the scammers work.
  assert.doesNotMatch(page.text, /scam centre|the centre/i);
  // The reader is never told to follow someone who phoned them.
  assert.doesNotMatch(page.text, /follow the officer/);
  assert.match(page.text, /tell you when you have called or visited them yourself, follow them\. Do not follow instructions from anyone who phoned you\./);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
  assert.match(page.text, new RegExp(`Checked by Aisha Rahman, Advocate and Solicitor of the High Court of Malaya\\. Last checked: <time datetime="${today}">\\d{1,2} [A-Z][a-z]+ \\d{4}</time>\\.`));
  assert.doesNotMatch(page.text, /Draft\./);
  assert.match(page.text, /<script src="\/assets\/js\/scamhelp\.js" defer><\/script>/);
  assert.match(page.text, /General information|general information/);
  assert.match(page.text, /It is not legal advice/);

  // Every step is there, in order, each under its own heading.
  const ids = [...page.text.matchAll(/<h2 class="row__h" id="([a-z]+)">/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['call', 'bank', 'police', 'evidence', 'second', 'help', 'you', 'about']);
  // A step's number is inside its heading, so a reader who moves by headings hears "Step 1 Call 997".
  assert.match(page.text, /<h2 class="row__h" id="call"><span class="label label--quiet">Step 1<\/span> Call 997<\/h2>/);
  assert.match(page.text, /<h2 class="row__h" id="second"><span class="label label--quiet">Watch out<\/span> Anyone who offers to get your money back<\/h2>/);
  assert.match(page.text, /<p class="label label--quiet">About this page<\/p><h2 class="row__h" id="about">/);
  const levels = [...page.text.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
  assert.equal(levels.filter((n) => n === 1).length, 1);
  levels.forEach((n, i) => assert.ok(i === 0 || n <= levels[i - 1] + 1, 'no heading level is skipped'));
  // Telephone links: 997 to open, 997 again under free help, and the two support lines.
  assert.deepEqual([...page.text.matchAll(/href="tel:([^"]+)"/g)].map((m) => m[1]), ['997', '997', '+60376272929', '15555']);
  // A source in Malay is marked as Malay for screen readers.
  assert.match(page.text, /<a href="https:\/\/www\.sinarharian\.com\.my\/[^"]+" rel="noopener" lang="ms" hreflang="ms">/);
  assert.equal((page.text.match(/<ul class="sources">(.*?)<\/ul>/s)[1].match(/<li>/g) || []).length, scam.pageSources('en').length);

  // What search engines are told: who reviewed it, when, and what it rests on.
  const ld = JSON.parse(page.text.match(/application\/ld\+json">(.*?)<\/script>/s)[1]);
  const node = (ld['@graph'] || [ld]).find((x) => x['@type'] === 'WebPage');
  assert.equal(node.inLanguage, 'en-MY');
  assert.equal(node.isAccessibleForFree, true);
  assert.equal(node.lastReviewed, today);
  assert.deepEqual(node.reviewedBy, { '@type': 'Person', name: 'Aisha Rahman', jobTitle: 'Advocate and Solicitor of the High Court of Malaya' });
  assert.equal(node.citation.length, scam.pageSources('en').length);
  // It is a page of this site, under the title a search engine shows and the headline a reader sees.
  assert.deepEqual(ld['@graph'].map((x) => x['@type']), ['WebPage', 'BreadcrumbList', 'HowTo']);
  assert.equal(node.name, 'Scammed in Malaysia? Call 997. What to do in the first hour');
  assert.equal(node.headline, 'Scammed? Do this now.');
  assert.deepEqual(node.isPartOf, { '@id': 'http://site.test/#website' });
  assert.deepEqual(ld['@graph'][1].itemListElement.map((x) => [x.name, x.item]), [['Home', 'http://site.test/'], ['Scammed? Do this now', 'http://site.test/scam-help']]);
  assert.equal(node.primaryImageOfPage.url, `http://site.test${scam.cardPath('en')}`);
  // The number to call is given as a number, beside the name of who answers it.
  assert.deepEqual(node.mentions, [{ '@type': 'Organization', name: 'National Scam Response Centre (NSRC)', telephone: '997' }]);
  // The four steps, in order, under the names the page gives them, each pointing at its place on the page.
  const howTo = ld['@graph'].find((x) => x['@type'] === 'HowTo');
  assert.deepEqual(node.mainEntity, { '@id': howTo['@id'] });
  assert.equal(howTo.inLanguage, 'en-MY');
  assert.equal(howTo.name, node.name);
  assert.equal(howTo.description, 'If a scammer has your money, call 997 now. The sooner the banks know, the better the chance of stopping it.');
  assert.deepEqual(howTo.step.map((x) => [x['@type'], x.position, x.name, x.url]), [
    ['HowToStep', 1, 'Call 997', 'http://site.test/scam-help#call'],
    ['HowToStep', 2, 'Call your bank', 'http://site.test/scam-help#bank'],
    ['HowToStep', 3, 'Make a police report', 'http://site.test/scam-help#police'],
    ['HowToStep', 4, 'Keep the evidence', 'http://site.test/scam-help#evidence'],
  ]);
  for (const x of howTo.step) assert.match(page.text, new RegExp(`<h2 class="row__h" id="${x.url.split('#')[1]}">`), 'each step points at a heading that is on the page');
  // Search engines are told nothing the page does not say: every line of every step is a line a reader can see.
  // (A browser draws the quotation marks around what to say, so they are left out on both sides.)
  const seen = visibleText(page.text.replace(/<head>.*?<\/head>/s, ' ')).replace(/[“”]/g, '');
  let lines = 0;
  for (const x of howTo.step) {
    for (const line of x.text.split('\n')) {
      assert.ok(seen.includes(line.replace(/[“”]/g, '').replace(/:$/, '').trim()), `${x.name}: "${line}" is not on the page`);
      lines += 1;
    }
    assert.doesNotMatch(x.text, /[<>\[\]]|\]\(|^- /m, 'plain words, with no marks left in them');
  }
  assert.ok(lines >= 25, 'the steps are given in full, not as headlines');
  assert.match(howTo.step[1].text, /What to say:\n“I have been scammed and I want to report a fraud\.”\n“Please stop or recall this payment\.” Give the date, time, amount and the account it went to\./);
  assert.match(howTo.step[0].text, /\n997 is for a scam that has just happened, and for reporting a caller who says they are from the NSRC\. It is not for checking on an earlier report\.$/);

  // The page asks for nothing: no fields to type in, and nothing that leads to a sign-up, a lawyer or an enquiry.
  assert.doesNotMatch(page.text, /<textarea|<select|type="(text|email|tel|search|password|number)"/);
  assert.deepEqual([...page.text.matchAll(/<input[^>]*name="([^"]+)"/g)].map((m) => m[1]), ['l']);
  assert.doesNotMatch(page.text, /href="\/(newsletter|for-lawyers|legal-help|workshops|court-edit|can-they-do-that)\b/);
  assert.doesNotMatch(page.text, /Subscribe|lawgistics\.my/);
  assert.match(page.text, /<header class="mh mh--slim">/);
  assert.match(page.text, /<footer class="ft ft--slim">/);
  // It sets no cookie, even for a reader the site has never seen. The publication's own pages do set one.
  assert.equal(page.headers.get('set-cookie'), null);
  assert.match((await reader('/about')).headers.get('set-cookie'), /^lg_v=/);

  // The page links to its own about-and-privacy page for who publishes it and what it records. That page is part
  // of the signed text: it went public with the same sign-off, repeats the promise and names the same lawyer.
  assert.match(page.text, /<a href="\/scam-help\/about#privacy">What we record, in full<\/a>/);
  assert.match(page.text, /<a href="\/scam-help\/about#who">Who is behind this page<\/a>/);
  assert.doesNotMatch(page.text.match(/<main id="main">([\s\S]*)<\/main>/)[1], /href="\/(privacy|about)[#"]/, 'the text does not send the reader to the publication\'s own About and Privacy pages');
  const aboutPage = await reader('/scam-help/about');
  assert.equal(aboutPage.status, 200);
  assert.equal(aboutPage.headers.get('cache-control'), 'no-cache');
  assert.equal(aboutPage.headers.get('set-cookie'), null);
  assert.match(aboutPage.text, /<html lang="en-MY">/);
  assert.match(aboutPage.text, /<title>About the scam first aid page, and your privacy \| Lawgistics Malaysia<\/title>/);
  assert.match(aboutPage.text, /<meta name="robots" content="max-image-preview:large, max-snippet:-1">/);
  assert.match(aboutPage.text, /<link rel="canonical" href="http:\/\/site\.test\/scam-help\/about">/);
  assert.match(aboutPage.text, /<h1 class="sos__title sos__title--about">About the scam first aid page, and your privacy<\/h1>/);
  assert.match(aboutPage.text, /This page is free\. It does not ask for money, your name, your IC number or your bank details/);
  assert.match(aboutPage.text, new RegExp(`Checked by Aisha Rahman, Advocate and Solicitor of the High Court of Malaya\\. Last checked: <time datetime="${today}">`));
  assert.deepEqual([...aboutPage.text.matchAll(/<h2 class="row__h" id="([a-z]+)">/g)].map((m) => m[1]), ['who', 'checked', 'privacy'], 'no contact section until the publisher gives an address to write to');
  assert.match(aboutPage.text, /<section class="row row--sos" aria-labelledby="who">\s*<div class="wrap row__grid">\s*<div class="row__label"><h2 class="row__h" id="who">Who publishes it<\/h2><\/div>/, 'a heading with no empty label above it');
  assert.match(aboutPage.text, /These pages set no cookies\./);
  assert.match(aboutPage.text, /<a class="more more--back" href="\/scam-help"><span class="more__arrow" aria-hidden="true">←<\/span><span>Back to the first steps<\/span><\/a>/);
  // It asks for nothing and counts nothing: no form, no script, and nothing that leads to a sign-up, a lawyer or an enquiry.
  assert.doesNotMatch(aboutPage.text, /<form|<input|<button|<script src=|data-count/);
  assert.doesNotMatch(aboutPage.text, /href="\/(newsletter|for-lawyers|legal-help|workshops|court-edit|can-they-do-that)\b/);
  const aboutLd = JSON.parse(aboutPage.text.match(/application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
  const aboutNode = aboutLd.find((x) => x['@type'] === 'AboutPage');
  assert.deepEqual(aboutLd.map((x) => x['@type']), ['AboutPage', 'BreadcrumbList']);
  assert.equal(aboutNode.url, 'http://site.test/scam-help/about');
  assert.deepEqual(aboutNode.about, { '@id': 'http://site.test/scam-help#webpage' });
  assert.equal(aboutNode.lastReviewed, today);
  assert.equal(aboutNode.reviewedBy.name, 'Aisha Rahman');
  assert.deepEqual(aboutLd.find((x) => x['@type'] === 'BreadcrumbList').itemListElement.map((x) => x.item), ['http://site.test/', 'http://site.test/scam-help', 'http://site.test/scam-help/about']);
  assert.equal((await reader('/bantuan-scam/tentang')).status, 404, 'Bahasa Malaysia is not signed off yet');
  assert.doesNotMatch(aboutPage.text, /bantuan-scam|sos__lang/);

  // A shared link shows the headline and the number. The picture is served only while the page is public.
  // Its address carries the text version, so a page signed off again with new words gets a fresh picture everywhere.
  assert.equal(scam.cardPath('en'), `/scam-help/share-${scam.contentHash('en')}.png`);
  assert.match(page.text, new RegExp(`<meta property="og:image" content="http://site\\.test${reEsc(scam.cardPath('en'))}">\\n<meta property="og:image:width" content="1200">\\n<meta property="og:image:height" content="630">`));
  assert.match(page.text, /<meta property="og:image:alt" content="Scammed\? Do this now\. Call 997, National Scam Response Centre \(NSRC\)\.">/);
  const card = await fetch(`${base}${scam.cardPath('en')}`, { headers: { 'user-agent': 'WhatsApp/2.23' } });
  assert.equal(card.status, 200);
  assert.equal(card.headers.get('content-type'), 'image/png');
  const bytes = Buffer.from(await card.arrayBuffer());
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'a PNG file');
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1200, 630]);
  assert.equal(card.headers.get('cache-control'), 'no-cache');
  for (const p of [scam.cardPath('ms'), '/scam-help/share.png', '/scam-help/share-000000000000.png']) assert.equal((await reader(p)).status, 404, p);

  // Bahasa Malaysia is not signed off, so it is not offered, to readers or to search engines.
  assert.equal((await reader('/bantuan-scam')).status, 404);
  assert.doesNotMatch(page.text, /bantuan-scam|hreflang="ms-MY"|sos__lang/);
  const short = await reader('/scam');
  assert.equal(short.status, 301);
  assert.equal(short.location, '/scam-help');
  assert.equal(short.headers.get('cache-control'), 'no-cache');
  // A link's tag is carried along, so a partner can be given the short address and still be counted.
  assert.equal((await reader('/scam?utm_source=legal-aid-kl')).location, '/scam-help?utm_source=legal-aid-kl');
  // An address typed in capitals, as a poster may print it, still arrives. Only these pages' addresses are read that way.
  const shouted = await reader('/SCAM?utm_source=legal-aid-kl');
  assert.equal(shouted.status, 301);
  assert.equal(shouted.location, '/scam?utm_source=legal-aid-kl');
  assert.equal((await reader('/Scam-Help/About')).location, '/scam-help/about');
  for (const p of ['/KENA-SCAM', '/Bantuan-Scam', '/About', '/ADMIN', '/Explained']) assert.equal((await reader(p)).status, 404, p);
  assert.equal((await reader('/kena-scam')).status, 404);

  // Now that it is public, the rest of the site points to it.
  const sitemap = (await reader('/sitemap.xml')).text;
  assert.match(sitemap, /<loc>http:\/\/site\.test\/scam-help<\/loc><lastmod>\d{4}-\d{2}-\d{2}T/);
  assert.match(sitemap, /<loc>http:\/\/site\.test\/scam-help\/about<\/loc><lastmod>\d{4}-\d{2}-\d{2}T/);
  assert.doesNotMatch(sitemap, /bantuan-scam/);
  assert.match((await reader('/about')).text, /<a href="\/scam-help">Scammed\? Do this now<\/a>/);
  assert.match((await reader('/legal-help')).text, /<a class="more" href="\/scam-help"><span>Scammed\? Do this now<\/span>/);
  // Stories about scams point to it, in English only while English is the only language that is public.
  for (const p of [scamStory, '/topics/scams']) {
    const strip = (await reader(p)).text.match(/<aside class="wrap sos-strip".*?<\/aside>/s);
    assert.ok(strip, p);
    assert.match(strip[0], /<a href="\/scam-help"><span class="sq sq--ink" aria-hidden="true"><\/span><b>Just been scammed\?<\/b> <span>Call 997, then your bank\. The first steps, on one page\.<\/span>/);
    assert.doesNotMatch(strip[0], /bantuan-scam/);
  }
  assert.doesNotMatch((await reader('/explained')).text, /sos-strip/, 'only with stories about scams');
  // The publication's privacy notice says what that page counts, that it sets no cookie, and where its own account is.
  assert.match((await reader('/privacy')).text, /On the scam first aid page we also count how many times the call button is tapped, and how many readers answer yes or no to "Did this page help\?"\. These are counts only\. That page asks for no personal data, stores none and sets no cookie\. It has <a href="\/scam-help\/about#privacy">its own account of what it records<\/a>\./);
  const ws = await get('/admin/scam-help');
  assert.match(ws.text, /Signed off by <strong>Aisha Rahman<\/strong> \(Advocate and Solicitor of the High Court of Malaya\) on .*\. Recorded by Test Editor\./);
  assert.doesNotMatch(ws.text.match(/<section class="stack narrow" aria-labelledby="sh-en">.*?<\/section>/s)[0], /action="\/admin\/scam-help\/en\/signoff"/, 'a page that is signed off is not signed off twice');
  assert.match(ws.text, /action="\/admin\/scam-help\/en\/withdraw"/);
  const signedPreview = (await get('/admin/scam-help/preview/en')).text;
  assert.match(signedPreview, /This text is signed off and public\./);
  // The workspace's copy cannot be answered: an answer belongs to a reader of the public page.
  assert.equal((signedPreview.match(/<button class="btn" type="submit" name="a" value="(yes|no)" disabled>/g) || []).length, 2);
  assert.equal((page.text.match(/<button class="btn" type="submit" name="a" value="(yes|no)">/g) || []).length, 2, 'the public page can');
  assert.match(ws.text, /<a href="\/scam-help" target="_blank" rel="noopener">Public page: \/scam-help<\/a>/);
});

test('scam first aid: Bahasa Malaysia is signed off separately, and then each page offers the other', async () => {
  const done = await signOff('ms', { signed_role: MS_ROLE, language_checked_by: 'Nurul Huda' });
  assert.equal(done.status, 303);
  assert.match(q.get("SELECT statement FROM page_signoffs WHERE lang = 'ms'").statement, /Bahasa Malaysia text of this page against its sources.*Nurul Huda has checked the Bahasa Malaysia against the English\./);

  const ms = await reader('/bantuan-scam');
  assert.equal(ms.status, 200);
  assert.match(ms.text, /<html lang="ms-MY">/);
  assert.match(ms.text, /<meta property="og:locale" content="ms_MY">/);
  assert.match(ms.text, /<h1 class="sos__title">Kena scam\?<br>Buat ini sekarang\.<\/h1>/);
  assert.match(ms.text, /<a class="call" href="tel:997" data-count="call">/);
  assert.match(ms.text, /Disemak oleh Aisha Rahman, Peguam Bela dan Peguam Cara Mahkamah Tinggi Malaya\. Kali terakhir disemak: <time datetime="\d{4}-\d{2}-\d{2}">\d{1,2} [A-Z][a-z]+ \d{4}<\/time>\. Bahasa Malaysia disemak oleh Nurul Huda\./);
  // The masthead and footer are English, and say so, on a page that is otherwise Malay.
  assert.match(ms.text, /<header class="mh mh--slim" lang="en-MY">/);
  assert.match(ms.text, /<footer class="ft ft--slim" lang="en-MY">/);
  assert.match(ms.text, /<a class="skip" href="#main">Terus ke kandungan<\/a>/);
  assert.match(ms.text, /<a href="https:\/\/www\.bnm\.gov\.my\/faqs\/scams" rel="noopener" lang="en" hreflang="en">/);
  assert.deepEqual([...ms.text.matchAll(/href="tel:([^"]+)"/g)].map((m) => m[1]), ['997', '997', '+60376272929', '15555']);
  assert.deepEqual([...ms.text.matchAll(/<h2 class="row__h" id="([a-z]+)">/g)].map((m) => m[1]), ['call', 'bank', 'police', 'evidence', 'second', 'help', 'you', 'about']);
  assert.match(ms.text, /<h2 class="row__h" id="call"><span class="label label--quiet">Langkah 1<\/span> Hubungi 997<\/h2>/);
  assert.match(ms.text, /<p class="sos__alt sos__alt--mark">Jika anda memasang aplikasi yang dihantar oleh scammer, atau membenarkan mereka mengawal telefon anda, buat panggilan daripada telefon lain jika boleh\.<\/p>/);
  assert.match(ms.text, new RegExp(`<meta property="og:image" content="http://site\\.test${reEsc(scam.cardPath('ms'))}">`));

  const en = await reader('/scam-help');
  for (const [page, other, label, lang] of [[en, '/bantuan-scam', 'Bahasa Malaysia', 'ms-MY'], [ms, '/scam-help', 'English', 'en-MY']]) {
    assert.match(page.text, new RegExp(`<a class="sos__lang" href="${other}" lang="${lang}" hreflang="${lang}">${label}<span aria-hidden="true">→</span></a>`));
    assert.match(page.text, /<link rel="alternate" hreflang="en-MY" href="http:\/\/site\.test\/scam-help">/);
    assert.match(page.text, /<link rel="alternate" hreflang="ms-MY" href="http:\/\/site\.test\/bantuan-scam">/);
    assert.match(page.text, /<link rel="alternate" hreflang="x-default" href="http:\/\/site\.test\/scam-help">/);
  }
  const short = await reader('/kena-scam');
  assert.equal(short.status, 301);
  assert.equal(short.location, '/bantuan-scam');
  assert.match((await reader('/sitemap.xml')).text, /<loc>http:\/\/site\.test\/bantuan-scam<\/loc>/);

  // The same goes for the about-and-privacy page: it is public in Bahasa Malaysia now, and each offers the other.
  assert.match(ms.text, /<a href="\/bantuan-scam\/tentang#privacy">Apa yang kami rekodkan, selengkapnya<\/a>/);
  assert.match(ms.text, /<a href="\/bantuan-scam\/tentang#who">Siapa di sebalik halaman ini<\/a>/);
  const aboutMs = await reader('/bantuan-scam/tentang');
  assert.equal(aboutMs.status, 200);
  assert.match(aboutMs.text, /<html lang="ms-MY">/);
  assert.match(aboutMs.text, /<h1 class="sos__title sos__title--about">Tentang halaman bantuan awal scam, dan privasi anda<\/h1>/);
  assert.match(aboutMs.text, /Disemak oleh Aisha Rahman, Peguam Bela dan Peguam Cara Mahkamah Tinggi Malaya\. Kali terakhir disemak: <time datetime="\d{4}-\d{2}-\d{2}">[^<]+<\/time>\. Bahasa Malaysia disemak oleh Nurul Huda\./);
  assert.match(aboutMs.text, /Halaman-halaman ini tidak menggunakan kuki \(cookies\)\./);
  assert.deepEqual([...aboutMs.text.matchAll(/<h2 class="row__h" id="([a-z]+)">/g)].map((m) => m[1]), ['who', 'checked', 'privacy']);
  const aboutEn = await reader('/scam-help/about');
  for (const [page, other, label, lang] of [[aboutEn, '/bantuan-scam/tentang', 'Bahasa Malaysia', 'ms-MY'], [aboutMs, '/scam-help/about', 'English', 'en-MY']]) {
    assert.match(page.text, new RegExp(`<a class="sos__lang" href="${other}" lang="${lang}" hreflang="${lang}">${label}<span aria-hidden="true">→</span></a>`));
    assert.match(page.text, /<link rel="alternate" hreflang="en-MY" href="http:\/\/site\.test\/scam-help\/about">/);
    assert.match(page.text, /<link rel="alternate" hreflang="ms-MY" href="http:\/\/site\.test\/bantuan-scam\/tentang">/);
    assert.match(page.text, /<link rel="alternate" hreflang="x-default" href="http:\/\/site\.test\/scam-help\/about">/);
  }
  assert.match((await reader('/sitemap.xml')).text, /<loc>http:\/\/site\.test\/bantuan-scam\/tentang<\/loc>/);
  // Stories about scams now offer both, each in its own language.
  const strip = (await reader(scamStory)).text.match(/<aside class="wrap sos-strip".*?<\/aside>/s)[0];
  assert.deepEqual([...strip.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]), ['/scam-help', '/bantuan-scam']);
  assert.match(strip, /<a href="\/bantuan-scam" lang="ms-MY" hreflang="ms-MY"><span class="sq sq--ink" aria-hidden="true"><\/span><b>Baru kena scam\?<\/b> <span>Hubungi 997, kemudian bank anda\. Langkah pertama, dalam satu halaman\.<\/span>/);
});

test('scam first aid: every word on the page comes from the signed-off text, and all of that text is shown', async () => {
  // The lawyer signs off the text in src/scamhelp.js: the page, and its own about-and-privacy page. This checks both
  // against it in both directions: nothing in the text is left off them, and they say nothing that is not in the text
  // or in the sign-off record.
  repo.setSetting('contact_email', 'corrections@site.test');
  try {
    const story = visibleText((await reader(scamStory)).text);
    for (const lang of scam.LANGS) {
      const P = scam.PAGES[lang];
      const signed = (await reader(P.path)).text;
      const thanked = (await reader(`${P.path}?thanks=${minuteNow()}`)).text;
      const about = (await reader(P.site.path)).text;
      const shown = `${visibleText(signed)} ${visibleText(thanked)} ${visibleText(about)}`;
      const strings = [];
      const walk = (v, key, inSite) => {
        if (typeof v === 'string') strings.push([key, v, inSite]);
        else if (Array.isArray(v)) v.forEach((x) => walk(x, key, inSite));
        else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k, inSite || k === 'site');
      };
      walk(P, '', false);
      // Split a string into the runs of words a reader sees: one per line, without list marks, links reduced to their words.
      const lines = (text) => text.split('\n').map((l) => l.replace(/^- /, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim()).filter(Boolean);
      const pieces = [];
      for (const [key, value, inSite] of strings) {
        if (['path', 'shortPath', 'id', 'lang'].includes(key)) continue; // addresses and markers, checked by other tests
        if (key === 'tel') { assert.ok(signed.includes(`href="tel:${value}"`), `${lang}: ${value} can be tapped`); continue; }
        if (key === 'url') { assert.ok(signed.includes(`href="${value}"`), `${lang}: ${value} is linked`); continue; }
        if (key === 'seoTitle') { assert.ok(signed.includes(`<title>${value} | `), `${lang}: search title`); continue; }
        if (key === 'description') { assert.ok((inSite ? about : signed).includes(`<meta name="description" content="${value}">`), `${lang}: description`); continue; }
        if (key === 'draft') continue; // shown only before sign-off; checked in the first test of this group
        // Shown only where an address holds no page, when the pages have an address of their own. Checked in the tests of that address.
        if (key === 'notFound') continue;
        // The English page has no language check to report. The English text holds this label because it is the
        // English that the Bahasa Malaysia label was checked against.
        if (key === 'languageCheckedBy' && lang === scam.REFERENCE_LANG) continue;
        for (const piece of lines(value)) {
          // The line that points to the page is shown with stories about scams, not on the page itself.
          assert.ok((key === 'lead' || key === 'line' ? story : shown).includes(piece), `${lang}: "${piece}" is in the text but not shown`);
          pieces.push(piece);
        }
      }
      // Everything written for the about-and-privacy page is shown on that page, and the contact section is there
      // now that the publisher has given an address to write to.
      const aboutShown = visibleText(about);
      for (const [key, value, inSite] of strings) {
        if (!inSite || ['path', 'id', 'description'].includes(key)) continue;
        for (const piece of lines(value)) assert.ok(aboutShown.includes(piece), `${lang}: "${piece}" belongs on the about-and-privacy page`);
      }
      assert.deepEqual([...about.matchAll(/<h2 class="row__h" id="([a-z]+)">/g)].map((m) => m[1]), ['who', 'checked', 'privacy', 'contact']);
      assert.match(about, /<a href="mailto:corrections@site\.test">corrections@site\.test<\/a>/);

      // Now the other way. Take everything inside <main>, remove the text and the sign-off record, and see what is left.
      const record = ['Aisha Rahman', LAWYER.signed_role, MS_ROLE, 'Nurul Huda', 'corrections@site.test'];
      for (const [name, markup] of [['page', signed], ['about-and-privacy page', about]]) {
        let rest = visibleText(markup.match(/<main id="main">([\s\S]*)<\/main>/)[1]);
        for (const piece of [...pieces, ...record].sort((x, y) => y.length - x.length)) rest = rest.split(piece).join(' | ');
        rest = rest.replace(/\d{1,2} \p{L}+ \d{4}/gu, ' | '); // the date of the sign-off
        assert.match(rest, /^[\s|.,:→←]*$/, `${lang}: the ${name} shows words that are not in the signed-off text`);
      }

      // The same holds for what search engines and AI assistants are handed in labelled form. Leave out the labels,
      // the addresses and the dates, and every line that remains is a line of the signed text or of the sign-off
      // record. ("Home" is the publication's own name for its front page, in the trail that leads to this page.)
      const known = [...strings.flatMap(([, value]) => lines(value)), ...record, 'Home'].join(' ').replace(/[“”]/g, '');
      for (const [name, markup, least] of [['page', signed, 60], ['about-and-privacy page', about, 8]]) {
        const told = [];
        const read = (v, key) => {
          if (typeof v === 'string') {
            if (!key.startsWith('@') && key !== 'inLanguage' && !/^https?:\/\//.test(v) && !/^\d{4}-\d{2}-\d{2}/.test(v)) told.push(...v.split('\n'));
          } else if (Array.isArray(v)) v.forEach((x) => read(x, key));
          else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) read(x, k);
        };
        read(JSON.parse(markup.match(/application\/ld\+json">(.*?)<\/script>/s)[1]), '');
        assert.ok(told.length >= least, `${lang}: the ${name} tells search engines ${told.length} lines`);
        for (const line of told) assert.ok(known.includes(line.replace(/[“”]/g, '').replace(/:$/, '').replace(/\s+/g, ' ').trim()), `${lang}: the ${name} tells search engines "${line}", which is not in the signed-off text`);
      }

      // And each step is handed over whole. A step that reached a search engine without one of its cautions could be
      // quoted without it. So everything the text holds under a step, whatever it is filed as, is in what is handed
      // over for that step, and the steps handed over are the text's steps, in the text's order.
      const handed = JSON.parse(signed.match(/application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'].find((x) => x['@type'] === 'HowTo').step;
      const steps = P.sections.filter((s) => s.step);
      assert.equal(steps.length, 4, `${lang}: four steps`);
      assert.deepEqual(handed.map((x) => [x.position, x.name]), steps.map((s, i) => [i + 1, s.heading]));
      steps.forEach((s, i) => {
        const given = [];
        const take = (v) => {
          if (typeof v === 'string') given.push(...lines(v));
          else if (Array.isArray(v)) v.forEach(take);
          else if (v && typeof v === 'object') Object.values(v).forEach(take);
        };
        // Its number, its name and its sources are handed over elsewhere: as the step's position and name, and as the page's sources.
        for (const [key, value] of Object.entries(s)) if (!['id', 'label', 'heading', 'sources'].includes(key)) take(value);
        assert.ok(given.length >= 2, `${lang}: "${s.heading}" has words of its own`);
        const text = handed[i].text.replace(/[“”]/g, '').replace(/\s+/g, ' ');
        for (const line of given) assert.ok(text.includes(line.replace(/[“”]/g, '')), `${lang}: the step "${s.heading}" reaches search engines without "${line}"`);
      });
    }
  } finally {
    repo.setSetting('contact_email', '');
  }
});

test('scam first aid: opens, call taps and yes or no are counted, and nothing about the reader', async () => {
  q.run('DELETE FROM events');
  const types = () => q.all('SELECT type, path FROM events ORDER BY id').map((e) => `${e.type} ${e.path}`);
  const views = () => q.all("SELECT path, source, utm_campaign FROM events WHERE type = 'pageview' ORDER BY id").map((e) => ({ ...e }));

  // A link's tag could hold anything a person types. It is stored only if an editor has listed it as a partner name.
  assert.deepEqual(scam.partners(), []);
  assert.equal((await reader('/scam-help?utm_source=partner-clinic')).status, 200);
  assert.deepEqual(views(), [{ path: '/scam-help', source: 'direct', utm_campaign: '' }], 'not listed yet, so not stored');
  const refused = await adminPost('/admin/scam-help/partners', { partners: 'partner-clinic\n901231-14-5678\nKlinik2' });
  assert.equal(refused.status, 422);
  assert.match(refused.text, /These cannot be used as partner names: 901231-14-5678, klinik2\. Use lower-case letters and hyphens only, for example legal-aid-kl\. No numbers/);
  assert.deepEqual(scam.partners(), [], 'nothing is saved while an entry is refused');
  const listed = await adminPost('/admin/scam-help/partners', { partners: 'Partner-Clinic, legal-aid-kl' });
  assert.equal(listed.location, '/admin/scam-help?msg=partners');
  assert.deepEqual(scam.partners(), ['partner-clinic', 'legal-aid-kl']);
  const links = await get('/admin/scam-help?msg=partners');
  assert.match(links.text, /Partner names saved\./);
  assert.match(links.text, /<td>legal-aid-kl<\/td><td><code>http:\/\/site\.test\/scam-help\?utm_source=legal-aid-kl<\/code><\/td><td><code>http:\/\/site\.test\/bantuan-scam\?utm_source=legal-aid-kl<\/code><\/td>/);

  q.run('DELETE FROM events');
  assert.equal((await reader('/scam-help?utm_source=Partner-Clinic')).status, 200);
  assert.equal((await reader('/bantuan-scam')).status, 200);
  // A tag that is not on the list is dropped whatever it holds, and the medium and campaign tags are never read.
  // The page is filed under its one address, with or without a slash on the end.
  assert.equal((await reader('/scam-help/?utm_source=901231-14-5678&utm_medium=email&utm_campaign=ahmad-bin-ali')).status, 200);
  assert.deepEqual(views(), [
    { path: '/scam-help', source: 'partner-clinic', utm_campaign: '' },
    { path: '/bantuan-scam', source: 'direct', utm_campaign: '' },
    { path: '/scam-help', source: 'direct', utm_campaign: '' },
  ]);

  const tap = await post('/scam-help/count', { a: 'call', l: 'en' });
  assert.equal(tap.status, 204);
  assert.equal(tap.text, '');
  assert.equal((await post('/scam-help/count', { a: 'call', l: 'ms' })).status, 204);
  assert.deepEqual(types().slice(3), ['scam_call_997 /scam-help', 'scam_call_997 /bantuan-scam']);

  // Readers who ask not to be counted, editors and bots are answered the same way, and not counted.
  assert.equal((await post('/scam-help/count', { a: 'call', l: 'en' }, { headers: { dnt: '1' } })).status, 204);
  assert.equal((await post('/scam-help/count', { a: 'call', l: 'en' }, { headers: { 'sec-gpc': '1' } })).status, 204);
  assert.equal((await post('/scam-help/count', { a: 'call', l: 'en' }, { headers: { cookie } })).status, 204);
  assert.equal((await post('/scam-help/count', { a: 'call', l: 'en' }, { headers: { 'user-agent': 'Googlebot/2.1' } })).status, 204);
  assert.equal(types().length, 5);

  // Only the known actions and languages are accepted, and only from this site.
  assert.equal((await post('/scam-help/count', { a: 'call', l: 'en' }, { headers: { origin: 'https://evil.test' } })).status, 403);
  for (const data of [{ a: 'yes', l: 'en' }, { a: 'constructor', l: 'en' }, { a: 'call', l: '__proto__' }, { a: 'call', l: 'zz' }, { a: 'call' }, {}]) {
    assert.equal((await post('/scam-help/count', data)).status, 400, JSON.stringify(data));
  }
  assert.equal((await post('/scam-help/feedback', { a: 'call', l: 'en' })).status, 400);
  assert.equal((await reader('/scam-help/count')).status, 405);
  assert.equal(types().length, 5);

  // An answer sends the reader back to the page with the minute of the answer in the address, and nothing else.
  const yes = await post('/scam-help/feedback', { a: 'yes', l: 'ms' });
  assert.equal(yes.status, 303);
  assert.match(yes.location, /^\/bantuan-scam\?thanks=\d{8}#feedback$/);
  const no = await post('/scam-help/feedback', { a: 'no', l: 'en' });
  assert.match(no.location, /^\/scam-help\?thanks=\d{8}#feedback$/);
  assert.deepEqual(types().slice(5), ['scam_helped_yes /bantuan-scam', 'scam_helped_no /scam-help']);
  // The thank-you is the same page with the question answered. It is not a second visit.
  const thanks = await reader(no.location.replace('#feedback', ''));
  assert.equal(thanks.status, 200);
  assert.match(thanks.text, /<p class="fb fb--done" id="feedback" role="status">Thank you\. That is all we record: one yes or one no\.<\/p>/);
  assert.doesNotMatch(thanks.text, /<form/);
  assert.match(thanks.text, /<link rel="canonical" href="http:\/\/site\.test\/scam-help">/);
  assert.equal(types().length, 7);
  // The thank-you lasts a few minutes. After that the same address is the ordinary page, so a link copied from the
  // address bar and sent to someone else opens on the question and the steps, and that person's visit is counted.
  for (const stamp of ['1', String(minuteNow() - 5), String(minuteNow() + 3), 'abc', '']) {
    const later = await reader(`/scam-help?thanks=${stamp}`);
    assert.equal(later.status, 200, stamp);
    assert.match(later.text, /<form class="fb" id="feedback" method="post" action="\/scam-help\/feedback">/, stamp);
    assert.doesNotMatch(later.text, /fb--done/, stamp);
  }
  assert.equal(types().length, 12);
  // In a browser the script takes the stamp out of the address straight away.
  const js = await reader('/assets/js/scamhelp.js');
  assert.equal(js.status, 200);
  assert.match(js.text, /if \(new URLSearchParams\(location\.search\)\.has\('thanks'\) && history\.replaceState\) \{\s+history\.replaceState\(null, '', location\.pathname\);/);

  const events = q.all('SELECT * FROM events ORDER BY id');
  assert.deepEqual(Object.keys(events[3]).sort(), ['article_id', 'created_at', 'day', 'id', 'is_returning', 'new_visit', 'path', 'ref_host', 'source', 'type', 'utm_campaign']);
  assert.doesNotMatch(JSON.stringify(events), /Mozilla|127\.0\.0\.1|Aisha|901231|ahmad|email|newsletter/i, 'no user agents, addresses, names or anything typed into a link');

  const { scamHelpCounts } = await import('../src/analytics.js');
  const counts = scamHelpCounts(['/scam-help', '/bantuan-scam']);
  assert.deepEqual(counts.pages, [{ path: '/scam-help', opens: 7, calls: 1, yes: 0, no: 1 }, { path: '/bantuan-scam', opens: 1, calls: 1, yes: 1, no: 0 }]);
  assert.deepEqual(counts.sources.map((x) => `${x.source} ${x.visits}`).sort(), ['direct 7', 'partner-clinic 1']);
  const ws = await get('/admin/scam-help');
  assert.match(ws.text, /<td>\/scam-help<\/td><td class="num">7<\/td><td class="num">1<\/td><td class="num">0<\/td><td class="num">1<\/td>/);
  assert.match(ws.text, /<td>partner-clinic<\/td><td class="num">1<\/td>/);
  assert.match(ws.text, /A script could also add to these numbers\. Read them as a rough guide\./);

  // If a count cannot be saved, the reader is not shown an error. The page, the call button and the answer all still work.
  const logged = [];
  const realError = console.error;
  console.error = (...args) => logged.push(args.join(' '));
  q.run('ALTER TABLE events RENAME TO events_away');
  try {
    assert.equal((await reader('/scam-help')).status, 200);
    assert.equal((await post('/scam-help/count', { a: 'call', l: 'en' })).status, 204);
    const answered = await post('/scam-help/feedback', { a: 'no', l: 'en' });
    assert.equal(answered.status, 303);
    assert.match(answered.location, /^\/scam-help\?thanks=\d{8}#feedback$/);
  } finally {
    q.run('ALTER TABLE events_away RENAME TO events');
    console.error = realError;
  }
  assert.equal(logged.length, 3, 'each failure is logged for the publisher');
  assert.ok(logged.every((line) => line.startsWith('analytics error:')));
  assert.equal(types().length, 12);

  // The launch list checks the proxy setting against the editor's own request. Here the request says it came through
  // a proxy and the app has not been told to expect one, so every reader would share one rate limit.
  const dash = await get('/admin');
  assert.doesNotMatch(dash.text, /TRUST_PROXY is not set/);
  const proxied = await fetch(`${base}/admin`, { headers: { cookie, 'user-agent': UA, 'x-forwarded-for': '203.0.113.9' } });
  assert.match(await proxied.text(), /This request came through a proxy, but TRUST_PROXY is not set, so every reader looks like one address\./);
});

test('scam first aid: the pages set no cookie, and take no notice of the one the publication sets', async () => {
  q.run('DELETE FROM events');
  const rows = () => q.all("SELECT path, source, ref_host, new_visit, is_returning FROM events WHERE type = 'pageview' ORDER BY id").map((e) => ({ ...e }));
  const plain = { new_visit: 0, is_returning: 0 };

  // No address of the pages sends a cookie back, however it is reached and whatever the reader does there.
  for (const p of ['/scam-help', '/scam-help/', '/bantuan-scam', '/scam-help/about', '/bantuan-scam/tentang', '/scam', '/kena-scam', scam.cardPath('en'), scam.cardPath('ms'), `/scam-help?thanks=${minuteNow()}`, '/scam-help?utm_source=legal-aid-kl']) {
    const res = await reader(p);
    assert.ok(res.status < 400, p);
    assert.equal(res.headers.get('set-cookie'), null, p);
  }
  for (const [p, data] of [['/scam-help/count', { a: 'call', l: 'en' }], ['/scam-help/feedback', { a: 'yes', l: 'ms' }]]) {
    assert.equal((await post(p, data)).headers.get('set-cookie'), null, p);
  }
  // Each open is one view. It is never the first page of a visit, because there is no cookie to tell.
  assert.deepEqual(rows(), [
    { path: '/scam-help', source: 'direct', ref_host: '', ...plain },
    { path: '/scam-help', source: 'direct', ref_host: '', ...plain },
    { path: '/bantuan-scam', source: 'direct', ref_host: '', ...plain },
    { path: '/scam-help', source: 'legal-aid-kl', ref_host: '', ...plain },
  ], 'the about pages, the short addresses, the share pictures and the thank-you are not views');

  // A browser that holds the publication's cookie from an earlier day is not a "returning reader" here: the cookie is not read.
  q.run("DELETE FROM events WHERE type = 'pageview'");
  const known = await reader('/scam-help', { cookie: 'lg_v=2020-01-01.2020-01-01' });
  assert.equal(known.headers.get('set-cookie'), null, 'and its dates are left as they were');
  // Where a reader came from is kept as the name of the site, never the page or the search they made there.
  await reader('/bantuan-scam', { referer: 'https://www.google.com/search?q=ahmad+bin+ali+kena+scam' });
  // A reader who came from a story on this site is not a new source.
  await reader('/scam-help', { referer: `${base}${scamStory}` });
  assert.deepEqual(rows(), [
    { path: '/scam-help', source: 'direct', ref_host: '', ...plain },
    { path: '/bantuan-scam', source: 'search', ref_host: 'www.google.com', ...plain },
    { path: '/scam-help', source: '', ref_host: '', ...plain },
  ]);
  assert.doesNotMatch(JSON.stringify(q.all('SELECT * FROM events')), /ahmad|search\?|2020-01-01/);

  // The rest of the site still sets its cookie, and a view of a scam page in between changes nothing about the visit.
  const front = await reader('/');
  const visit = front.headers.get('set-cookie');
  assert.match(visit, /^lg_v=\d{4}-\d{2}-\d{2}\.\d{4}-\d{2}-\d{2};/);
  assert.equal((await reader('/scam-help', { cookie: visit.split(';')[0], referer: `${base}/` })).headers.get('set-cookie'), null);
  await reader('/about', { cookie: visit.split(';')[0], referer: `${base}/scam-help` });
  assert.deepEqual(rows().slice(3), [
    { path: '/', source: 'direct', ref_host: '', new_visit: 1, is_returning: 0 },
    { path: '/scam-help', source: '', ref_host: '', ...plain },
    { path: '/about', source: '', ref_host: '', new_visit: 0, is_returning: 0 },
  ]);

  // So the dashboard counts the scam pages apart: their opens are not in its page views, and never in its visits.
  const { dashboard } = await import('../src/analytics.js');
  const d = dashboard(30, { apart: ['/scam-help', '/bantuan-scam'] });
  assert.deepEqual([d.visits, d.views, d.apartViews, d.returningVisits], [1, 2, 4, 0]);
  assert.deepEqual(d.daily.map((x) => [x.visits, x.views]), [[1, 2]]);
  assert.deepEqual(d.sources.map((x) => `${x.source} ${x.visits}`), ['direct 1']);
  assert.deepEqual([dashboard(30).views, dashboard(30).apartViews], [6, 0], 'nothing is left out unless a page is named');
  // Before the page stopped setting a cookie, an open of it could be recorded as the first page of a visit. Such a
  // row is counted apart like the rest. It is not a visit, so it is not listed among the places visits came from:
  // those shares would add up to more than all the visits there were.
  const old = q.run("INSERT INTO events(type, path, source, ref_host, utm_campaign, new_visit, is_returning, day, created_at) VALUES('pageview','/scam-help','facebook','','',1,0,?,?)", d.daily[0].day, new Date().toISOString());
  const withOld = dashboard(30, { apart: ['/scam-help', '/bantuan-scam'] });
  assert.deepEqual([withOld.visits, withOld.views, withOld.apartViews], [1, 2, 5]);
  assert.deepEqual(withOld.sources.map((x) => `${x.source} ${x.visits}`), ['direct 1']);
  assert.equal(withOld.sources.reduce((n, x) => n + x.visits, 0), withOld.visits, 'the sources add up to the visits');
  q.run('DELETE FROM events WHERE id = ?', old.lastInsertRowid);
  const dash = await get('/admin');
  assert.match(dash.text, /<dt>Visits<\/dt><dd class="stat__n">1<\/dd><dd class="stat__note">2 page views<\/dd>/);
  assert.match(dash.text, /<dt>Scam first aid opens<\/dt><dd class="stat__n">4<\/dd><dd class="stat__note">Not in the visits or page views above\. That page sets no cookie, so an open cannot be told from a visit\. <a href="\/admin\/scam-help">Its own counts<\/a><\/dd>/);
  // The page's own screen has all four.
  const ws = await get('/admin/scam-help');
  assert.match(ws.text, /<td>\/scam-help<\/td><td class="num">3<\/td>/);
  assert.match(ws.text, /<td>\/bantuan-scam<\/td><td class="num">1<\/td>/);
  assert.match(ws.text, /<td>search<\/td><td class="num">1<\/td>/);
});

test('scam first aid: withdrawing a sign-off, or changing a word, takes that language down at once', async () => {
  // Taking a page down needs a reason, and the record of it is kept.
  const noReason = await adminPost('/admin/scam-help/en/withdraw', { note: '  ' });
  assert.equal(noReason.status, 422);
  assert.match(noReason.text, /Say why the page is being taken down/);
  assert.equal((await reader('/scam-help')).status, 200);
  const down = await adminPost('/admin/scam-help/en/withdraw', { note: 'The centre changed its hours.' });
  assert.equal(down.location, '/admin/scam-help?msg=withdrawn');
  for (const p of ['/scam-help', '/scam', `/scam-help?thanks=${minuteNow()}`, scam.cardPath('en'), '/scam-help/about']) assert.equal((await reader(p)).status, 404, p);
  assert.equal((await post('/scam-help/count', { a: 'call', l: 'en' })).status, 404);
  // The link shown with stories about scams goes too. The Bahasa Malaysia one stays.
  const strip = (await reader(scamStory)).text.match(/<aside class="wrap sos-strip".*?<\/aside>/s)[0];
  assert.deepEqual([...strip.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]), ['/bantuan-scam']);
  assert.equal((await adminPost('/admin/scam-help/en/withdraw', { note: 'again' })).status, 422, 'there is nothing left to withdraw');

  // The Malay page stays up, and stops offering an English page that is no longer there. So does its about-and-privacy page.
  const ms = await reader('/bantuan-scam');
  assert.equal(ms.status, 200);
  assert.doesNotMatch(ms.text, /sos__lang|rel="alternate" hreflang/);
  const msAbout = await reader('/bantuan-scam/tentang');
  assert.equal(msAbout.status, 200);
  assert.doesNotMatch(msAbout.text, /sos__lang|rel="alternate" hreflang|href="\/scam-help/);
  assert.doesNotMatch((await reader('/privacy')).text, /href="\/scam-help/, 'the privacy notice links to the English account only while it is public');
  assert.match((await reader('/about')).text, /<a href="\/bantuan-scam" lang="ms-MY">Kena scam\? Buat ini sekarang<\/a>/);
  assert.doesNotMatch((await reader('/legal-help')).text, /scam-help/);
  const ws = await get('/admin/scam-help');
  assert.match(ws.text, /Taken down on .* by Test Editor: The centre changed its hours\./);

  // A sign-off covers one exact text. Here the stored version stands in for an edit to the words.
  q.run("UPDATE page_signoffs SET content_hash = '0123456789ab' WHERE lang = 'ms'");
  assert.equal((await reader('/bantuan-scam')).status, 404);
  assert.equal((await reader('/bantuan-scam/tentang')).status, 404);
  assert.equal((await reader('/kena-scam')).status, 404);
  assert.doesNotMatch((await reader('/sitemap.xml')).text, /scam-help|bantuan-scam/);
  assert.doesNotMatch((await reader('/about')).text, /bantuan-scam/);
  for (const p of [scam.cardPath('ms'), scamStory]) assert.equal((await reader(p)).status, p === scamStory ? 200 : 404, p);
  assert.doesNotMatch((await reader(scamStory)).text, /sos-strip/);
  const changed = (await get('/admin/scam-help')).text;
  assert.match(changed, /Not public: text changed/);
  // For Bahasa Malaysia the reason may be an edit to the English, and the workspace says so.
  assert.match(changed, /This text, its share picture, or the English it was checked against has changed since <strong>Aisha Rahman<\/strong> \(Peguam Bela dan Peguam Cara Mahkamah Tinggi Malaya\) signed it off on [^<]+\. The page is down until it has been checked against the current English and signed off again\./);

  // A fresh sign-off of the current text brings a page back. One past its recheck date stays up and says when it was checked.
  assert.equal((await signOff('en')).status, 303);
  assert.equal((await reader('/scam-help')).status, 200);
  q.run("UPDATE page_signoffs SET created_at = '2026-01-15T02:00:00.000Z' WHERE lang = 'en' AND withdrawn_at IS NULL");
  const old = await reader('/scam-help');
  assert.equal(old.status, 200);
  assert.match(old.text, /Last checked: <time datetime="2026-01-15">15 January 2026<\/time>/);
  assert.match((await get('/admin/scam-help')).text, /Public: recheck due/);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM page_signoffs').n, 3, 'earlier sign-offs are kept as a record');
  assert.match((await get('/admin/scam-help')).text, /The centre changed its hours\./);
});

test('unknown pages and wrong methods fail cleanly', async () => {
  assert.equal((await get('/no-such-page')).status, 404);
  assert.equal((await post('/about', {})).status, 405);
  assert.equal((await get('/assets/../src/config.js')).status, 404);
  assert.equal((await get('/media/..%2F..%2Fpackage.json')).status, 404);
});
