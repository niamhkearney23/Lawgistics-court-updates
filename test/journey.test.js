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

test('unknown pages and wrong methods fail cleanly', async () => {
  assert.equal((await get('/no-such-page')).status, 404);
  assert.equal((await post('/about', {})).status, 405);
  assert.equal((await get('/assets/../src/config.js')).status, 404);
  assert.equal((await get('/media/..%2F..%2Fpackage.json')).status, 404);
});
