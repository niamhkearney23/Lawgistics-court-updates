// The scam first aid pages can have a web address of their own (SCAM_HELP_URL). These tests run with it set, in a
// process of their own. They check that the address answers with those pages and nothing else, that it sets no
// cookie, and that the publication sends readers there instead of holding a second copy.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-help-'));
Object.assign(process.env, {
  // The setting is given with a slash on the end, as people paste it. It is read as the address alone.
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', SCAM_HELP_URL: 'http://help.site.test/', DEMO_MODE: '0', MAIL_PROVIDER: 'none',
  ADMIN_EMAIL: 'editor@site.test', ADMIN_PASSWORD: 'a-long-test-password', ADMIN_NAME: 'Test Editor', ANTHROPIC_API_KEY: '',
  LIBRARY_INDEX_URL: 'off',
});

const { openDb, q } = await import('../src/db.js');
const { bootstrapAdmin } = await import('../src/auth.js');
const { createApp, UPLOAD_DIR } = await import('../src/app.js');
const { config } = await import('../src/config.js');
const repo = await import('../src/repo.js');
const scam = await import('../src/scamhelp.js');

const SITE = 'site.test';
const HELP = 'help.site.test';
const UA = 'Mozilla/5.0 (test browser)';
let server;
let port;
let session = '';

/**
 * One request, with the Host header a browser would send for that address. `fetch` cannot be used here: it sets
 * Host from the address it connects to, and the two sites are told apart by Host alone.
 */
function ask(host, p, { method = 'GET', headers = {}, form = null } = {}) {
  const body = form ? new URLSearchParams(form).toString() : null;
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, path: p, method,
      headers: { host, 'user-agent': UA, ...(body ? { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body), origin: `http://${host}` } : {}), ...headers },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8'), location: res.headers.location || null }));
    });
    req.on('error', reject);
    req.end(body || undefined);
  });
}
const help = (p, opts) => ask(HELP, p, opts);
const site = (p, opts) => ask(SITE, p, opts);
/** Every address a page links to or loads. The canonical and other-language tags in the head name the page itself, and are checked on their own. */
const hrefs = (markup) => [...markup.replace(/<link rel="(?:canonical|alternate)"[^>]*>/g, '').matchAll(/(?:href|src|action)="([^"]+)"/g)].map((m) => m[1]);
/** What is allowed on a page at the help address: its own pages, its own files, telephone and mail links, and outside sources. */
const OWN = /^(#main|\/assets\/|\/scam-help(\/about)?([#?]|$)|\/bantuan-scam(\/tentang)?([#?]|$)|\/scam-help\/feedback$|tel:|mailto:|https:\/\/)/;
const signOff = (lang) => repo.recordSignoff({
  page: scam.PAGE, lang, hash: scam.contentHash(lang), signedBy: 'Aisha Rahman',
  signedRole: lang === 'ms' ? 'Peguam Bela dan Peguam Cara Mahkamah Tinggi Malaya' : 'Advocate and Solicitor of the High Court of Malaya',
  languageCheckedBy: lang === 'ms' ? 'Nurul Huda' : '', statement: 'test',
}, 'Test Editor');
const views = () => q.all("SELECT path, source, ref_host, new_visit, is_returning FROM events WHERE type = 'pageview' ORDER BY id").map((e) => ({ ...e }));
const events = () => q.all('SELECT type, path FROM events ORDER BY id').map((e) => `${e.type} ${e.path}`);
const UPLOAD = '1700000000000-0123456789ab.png';
let scamStory = '';

before(async () => {
  openDb(path.join(dir, 'help.db'));
  bootstrapAdmin();
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  // A story on the scams desk, with a photograph, so there is something of the publication's to look for.
  const a = repo.createArticle({ kind: 'court_update', title: 'Bank ordered to repay a scam victim', dek: 'D.', what_happened: 'S.', decision: 'P.', why_it_matters: 'W.', limits: 'L.', record: 'Finding: X.', author: 'R', topic: 'scams', court: 'High Court', court_place: 'Kuala Lumpur', procedural_stage: 'decided_first', decision_date: '2026-01-02' }, 'T');
  repo.addSource(a.id, { title: 'Judgment', source_type: 'judgment', url: 'https://law.test/j' }, 'T');
  repo.setSourceChecked(a.id, repo.getSources(a.id)[0].id, true, 'T');
  repo.transitionArticle(a.id, 'source_checked', {}, 'T');
  repo.transitionArticle(a.id, 'reviewed', { note: 'ok' }, 'T');
  assert.equal(repo.transitionArticle(a.id, 'published', { approve: true }, 'T').ok, true);
  scamStory = `/explained/${a.slug}`;
  fs.writeFileSync(path.join(UPLOAD_DIR(), UPLOAD), Buffer.from('89504e470d0a1a0a', 'hex'));
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the setting is read as an address and nothing more', () => {
  assert.equal(config.scamHelpUrl, 'http://help.site.test');
  assert.equal(config.scamHelpHost, HELP);
  assert.equal(config.siteHost, SITE);
  // The name is what tells the two sites apart, so each is read as a name too.
  assert.deepEqual([config.scamHelpName, config.siteName], [HELP, SITE]);
  assert.equal(scam.origin(), 'http://help.site.test');
  assert.equal(scam.linkTo('/scam-help'), 'http://help.site.test/scam-help');
});

test('before a sign-off the help address holds nothing, and says nothing from the unsigned text', async () => {
  assert.deepEqual(scam.liveLangs(), []);
  for (const p of ['/', '/scam-help', '/scam-help/about', '/bantuan-scam', '/bantuan-scam/tentang', '/scam', '/kena-scam', '/SCAM', '/Scam-Help', scam.cardPath('en'), '/about', '/admin']) {
    const res = await help(p);
    assert.equal(res.status, 404, p);
    assert.equal(res.headers['set-cookie'], undefined, p);
    // The answer is a bare "not found". It does not use the page's own words, which nobody has signed, and it leads nowhere.
    assert.match(res.text, /<h1 class="msg__title">Page not found<\/h1>/, p);
    assert.doesNotMatch(res.text, /There is no page at this address|Tiada halaman|Scammed\?|Kena scam\?|997/, p);
    assert.deepEqual(hrefs(res.text).filter((h) => !/^(#main|\/assets\/)/.test(h)), [], p);
    assert.match(res.text, /<meta name="robots" content="noindex, nofollow">/, p);
  }
  assert.equal((await help('/scam-help/count', { method: 'POST', form: { a: 'call', l: 'en' } })).status, 404);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM events').n, 0);
  // The publication does not send readers to a page that is not there, and does not mention one.
  for (const p of ['/scam-help', '/scam-help/about', '/scam', '/bantuan-scam', '/kena-scam', scam.cardPath('en')]) assert.equal((await site(p)).status, 404, p);
  for (const p of ['/', '/about', '/legal-help', '/privacy', scamStory, '/topics/scams']) assert.doesNotMatch((await site(p)).text, /help\.site\.test|scam-help|sos-strip/, p);
  // Search engines are told where the help address's list of pages is. It is empty.
  const robots = await help('/robots.txt');
  assert.equal(robots.status, 200);
  assert.equal(robots.text, 'User-agent: *\nDisallow:\n\nSitemap: http://help.site.test/sitemap.xml\n');
  assert.doesNotMatch((await help('/sitemap.xml')).text, /<url>/);
});

test('once signed off, the help address shows the page with nothing of the publication around it', async () => {
  signOff('en');
  assert.deepEqual(scam.liveLangs(), ['en']);

  // The bare address leads to the page, and a partner can be given the bare address with their tag on it.
  const door = await help('/');
  assert.equal(door.status, 301);
  assert.equal(door.location, '/scam-help');
  assert.equal(door.headers['cache-control'], 'no-cache');
  assert.equal((await help('/?utm_source=legal-aid-kl')).location, '/scam-help?utm_source=legal-aid-kl');
  const short = await help('/scam');
  assert.equal(short.status, 301);
  assert.equal(short.location, '/scam-help');
  assert.equal((await help('/scam?utm_source=legal-aid-kl')).location, '/scam-help?utm_source=legal-aid-kl', 'the short address can be given to a partner too');

  const page = await help('/scam-help');
  assert.equal(page.status, 200);
  assert.equal(page.headers['cache-control'], 'no-cache');
  assert.equal(page.headers['set-cookie'], undefined);
  assert.match(page.text, /<h1 class="sos__title">Scammed\?<br>Do this now\.<\/h1>/);
  assert.match(page.text, /<a class="call" href="tel:997" data-count="call">/);
  assert.match(page.text, /Checked by Aisha Rahman, Advocate and Solicitor of the High Court of Malaya\./);
  // Its address, and the address of its share picture, are the help address's own.
  assert.match(page.text, /<link rel="canonical" href="http:\/\/help\.site\.test\/scam-help">/);
  assert.match(page.text, /<meta property="og:url" content="http:\/\/help\.site\.test\/scam-help">/);
  assert.ok(page.text.includes(`<meta property="og:image" content="http://help.site.test${scam.cardPath('en')}">`));
  assert.match(page.text, /<meta name="robots" content="max-image-preview:large, max-snippet:-1">/);
  // The name at the top is not a link: there is no front page here to go to. The footer lists these pages only.
  assert.match(page.text, /<header class="mh mh--slim">\s*<div class="wrap mh__main">\s*<span class="wordmark wordmark--sm">/);
  assert.doesNotMatch(page.text, /<a class="wordmark/);
  const footer = page.text.match(/<footer[\s\S]*<\/footer>/)[0];
  assert.match(footer, /<footer class="ft ft--slim ft--alone">/);
  assert.match(footer, /<nav class="ft__col" aria-label="Scam first aid">\s*<p class="ft__h">Scam first aid<\/p>\s*<a href="\/scam-help" aria-current="page">Scammed\? Do this now<\/a><a href="\/scam-help\/about">About the scam first aid page, and your privacy<\/a>\s*<\/nav>/);
  assert.doesNotMatch(footer, /Front page|About and standards|Corrections|Malaysian court cases|lawgistics\.my/);
  // Nothing on the page opens or loads anything of the publication's: no feed, no front page, no newsletter, no workspace.
  assert.doesNotMatch(page.text, /feed\.xml|application\/rss\+xml/);
  for (const h of hrefs(page.text)) assert.match(h, OWN, h);
  assert.doesNotMatch(page.text, /href="http:\/\/site\.test/);
  assert.doesNotMatch(page.text, /Subscribe|newsletter|For lawyers|Case library/i);
  // Search engines are told who publishes it, and that it is a page of the site at this address, not of the
  // publication's. That site is described on this page: the address's front door leads here, and a search engine
  // reads a site's name from the page its front door leads to.
  const graph = JSON.parse(page.text.match(/application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
  assert.deepEqual(graph.map((x) => x['@type']), ['WebPage', 'HowTo', 'WebSite']);
  assert.equal(graph[0].url, 'http://help.site.test/scam-help');
  assert.equal(graph[0]['@id'], 'http://help.site.test/scam-help#webpage');
  assert.deepEqual(graph[0].isPartOf, { '@id': 'http://help.site.test/#website' });
  assert.equal(graph[0].publisher.url, 'http://site.test');
  assert.equal(graph[0].reviewedBy.name, 'Aisha Rahman');
  assert.deepEqual(graph[0].mainEntity, { '@id': 'http://help.site.test/scam-help#steps' });
  assert.equal(graph[0].primaryImageOfPage.url, `http://help.site.test${scam.cardPath('en')}`);
  assert.equal(graph[1]['@id'], 'http://help.site.test/scam-help#steps');
  assert.deepEqual(graph[1].step.map((x) => x.url), ['call', 'bank', 'police', 'evidence'].map((id) => `http://help.site.test/scam-help#${id}`));
  assert.deepEqual(graph[2], { '@type': 'WebSite', '@id': 'http://help.site.test/#website', url: 'http://help.site.test/', name: 'Lawgistics Malaysia', alternateName: 'Lawgistics', publisher: graph[0].publisher, inLanguage: ['en-MY'] });
  // Bahasa Malaysia is not public, so nothing a search engine reads says there is a page in it.
  assert.equal(graph[0].workTranslation, undefined);
  assert.doesNotMatch(page.text, /og:locale:alternate|ms[-_]MY|bantuan-scam/);

  // Its about-and-privacy page is here too, and nowhere else.
  const about = await help('/scam-help/about');
  assert.equal(about.status, 200);
  assert.equal(about.headers['set-cookie'], undefined);
  assert.match(about.text, /<link rel="canonical" href="http:\/\/help\.site\.test\/scam-help\/about">/);
  assert.match(about.text, /<h1 class="sos__title sos__title--about">About the scam first aid page, and your privacy<\/h1>/);
  assert.match(about.text, /<a href="\/scam-help">Scammed\? Do this now<\/a><a href="\/scam-help\/about" aria-current="page">About the scam first aid page, and your privacy<\/a>/);
  for (const h of hrefs(about.text)) assert.match(h, OWN, h);
  assert.doesNotMatch(about.text, /<form|<script src=/);
  // It is filed under the page it is about, at this address: its trail starts at that page, not at the publication.
  const aboutGraph = JSON.parse(about.text.match(/application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
  assert.deepEqual(aboutGraph.map((x) => x['@type']), ['AboutPage', 'BreadcrumbList', 'WebSite']);
  assert.deepEqual(aboutGraph[0].about, { '@id': 'http://help.site.test/scam-help#webpage' });
  assert.deepEqual(aboutGraph[0].isPartOf, { '@id': 'http://help.site.test/#website' });
  assert.deepEqual(aboutGraph[1].itemListElement.map((x) => [x.name, x.item]), [['Scammed? Do this now', 'http://help.site.test/scam-help'], ['About the scam first aid page, and your privacy', 'http://help.site.test/scam-help/about']]);

  // The share picture, the stylesheet and the page's script are served. The publication's photographs are not.
  const card = await help(scam.cardPath('en'));
  assert.equal(card.status, 200);
  assert.equal(card.headers['content-type'], 'image/png');
  assert.equal((await help('/assets/css/site.css')).status, 200);
  assert.equal((await help('/assets/js/scamhelp.js')).status, 200);
  assert.equal((await help('/favicon.ico')).status, 204);
  assert.equal((await site(`/media/${UPLOAD}`)).status, 200);
  assert.equal((await help(`/media/${UPLOAD}`)).status, 404);

  // Search engines are given these two pages and no others.
  const sitemap = (await help('/sitemap.xml')).text;
  assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), ['http://help.site.test/scam-help', 'http://help.site.test/scam-help/about']);
  assert.match(sitemap, /<lastmod>\d{4}-\d{2}-\d{2}T/);
});

test('nothing else of the publication can be opened at the help address', async () => {
  const elsewhere = ['/about', '/privacy', '/corrections', '/explained', scamStory, '/topics/scams', '/can-they-do-that', '/court-edit', '/for-lawyers', '/newsletter', '/workshops', '/legal-help', '/feed.xml', '/admin', '/admin/login', '/admin/scam-help', '/admin/scam-help/preview/en'];
  for (const p of elsewhere) {
    const there = await site(p);
    assert.ok([200, 303].includes(there.status), `${p} is a page of the publication (${there.status})`);
    const here = await help(p);
    assert.equal(here.status, 404, p);
    assert.equal(here.headers['set-cookie'], undefined, p);
    // "No page here", in the page's own signed words, with one way on: to the page that is public.
    assert.match(here.text, /<h1 class="msg__title" lang="en-MY">There is no page at this address\.<\/h1>/, p);
    assert.doesNotMatch(here.text, /Tiada halaman|Kena scam/, `${p}: Bahasa Malaysia is not signed off`);
    assert.deepEqual(hrefs(here.text).filter((h) => !/^(#main|\/assets\/)/.test(h)), ['/scam-help'], p);
    assert.match(here.text, /<meta name="robots" content="noindex, nofollow">/, p);
    assert.doesNotMatch(here.text, /Front page|Search the case library|feed\.xml/, p);
  }
  // Signing in is not possible there, and neither is any of the publication's forms.
  const forms = [['/admin/login', { email: 'editor@site.test', password: 'a-long-test-password' }], ['/newsletter/subscribe', { email: 'reader@example.test', consent: '1' }], ['/legal-help', { name: 'x' }], ['/workshops/interest', { email: 'reader@example.test' }]];
  for (const [p, form] of forms) {
    const res = await help(p, { method: 'POST', form });
    assert.equal(res.status, 404, p);
    assert.equal(res.headers['set-cookie'], undefined, p);
  }
  assert.equal(q.get('SELECT COUNT(*) AS n FROM subscribers').n, 0);
  // Those are the addresses the publication's own forms post to: there, each one answers.
  for (const [p] of forms) assert.notEqual((await site(p, { method: 'POST', form: {} })).status, 404, p);
  // A wrong method gets the same plain treatment.
  const wrong = await help('/scam-help', { method: 'POST', form: { a: 'yes' } });
  assert.equal(wrong.status, 405);
  assert.match(wrong.text, /<h1 class="msg__title">That action is not available here\.<\/h1>/);
  assert.deepEqual(hrefs(wrong.text).filter((h) => !/^(#main|\/assets\/)/.test(h)), ['/scam-help']);
});

test('the two addresses are told apart by the Host header alone', async () => {
  // However the help address is spelt, it is the help address.
  for (const host of ['HELP.site.test', 'help.site.test:80', 'help.site.test.']) assert.equal((await ask(host, '/about')).status, 404, host);
  // The name decides, on whatever port the request arrived. If the server can be reached on a second port, or a
  // proxy adds one to the header, the help name still holds these pages only: never the publication, and never the
  // workspace's sign-in.
  for (const host of ['help.site.test:8080', 'help.site.test:443', 'help.site.test:3000', 'HELP.SITE.TEST.:8080', 'help.site.test:']) {
    const signIn = await ask(host, '/admin/login');
    assert.equal(signIn.status, 404, host);
    assert.match(signIn.text, /There is no page at this address\./, host);
    assert.doesNotMatch(signIn.text, /type="password"|name="_csrf"/, host);
    assert.equal(signIn.headers['set-cookie'], undefined, host);
    for (const p of ['/about', '/admin', scamStory, `/media/${UPLOAD}`, '/feed.xml']) assert.equal((await ask(host, p)).status, 404, `${host}${p}`);
    const page = await ask(host, '/scam-help');
    assert.equal(page.status, 200, host);
    assert.match(page.text, /<link rel="canonical" href="http:\/\/help\.site\.test\/scam-help">/, host);
    assert.equal(page.headers['set-cookie'], undefined, host);
    assert.equal((await ask(host, '/admin/login', { method: 'POST', form: { email: 'editor@site.test', password: 'a-long-test-password' } })).status, 404, host);
  }
  // A header that a reader's own software can add does not choose the site.
  assert.equal((await ask(SITE, '/about', { headers: { 'x-forwarded-host': HELP } })).status, 200);
  assert.match((await ask(HELP, '/scam-help', { headers: { 'x-forwarded-host': SITE } })).text, /<link rel="canonical" href="http:\/\/help\.site\.test\/scam-help">/);
  // Any other name the server is reached by is the publication, as it always was. That includes a name that only
  // starts or ends like the help address's, and the publication's own name on another port.
  for (const host of ['127.0.0.1', 'other.site.test', 'xhelp.site.test', 'help.site.test.evil.test', 'help.site.test..', 'site.test:8080', '']) {
    assert.equal((await ask(host, '/about')).status, 200, host);
    assert.equal((await ask(host, '/scam-help')).location, 'http://help.site.test/scam-help', host);
  }
});

test('an address that cannot be read is "not found" on both sites, not a fault', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  for (const p of ['//', '///', '//?x=1']) {
    const here = await help(p);
    assert.equal(here.status, 404, p);
    assert.match(here.text, /There is no page at this address\./, p);
    assert.deepEqual(hrefs(here.text).filter((h) => !/^(#main|\/assets\/)/.test(h)), ['/scam-help'], p);
    const there = await site(p);
    assert.equal(there.status, 404, p);
    assert.match(there.text, /Front page/, p);
  }
  assert.equal(logged.mock.callCount(), 0, 'nothing is written to the log as an error');
});

test('a page address typed in capital letters still arrives', async () => {
  const counted = () => q.get('SELECT COUNT(*) AS n FROM events').n;
  const before = counted();
  // A poster may print the address in capitals, and a phone may capitalise what is typed after a full stop.
  for (const [typed, to] of [['/SCAM', '/scam'], ['/Scam-Help', '/scam-help'], ['/SCAM-HELP/', '/scam-help'], ['/Scam-Help/About', '/scam-help/about'], ['/Scam?utm_source=legal-aid-kl', '/scam?utm_source=legal-aid-kl']]) {
    const res = await help(typed);
    assert.equal(res.status, 301, typed);
    assert.equal(res.location, to, typed);
    assert.equal(res.headers['cache-control'], 'no-cache', typed);
    assert.equal(res.headers['set-cookie'], undefined, typed);
    assert.equal(res.text, '', typed);
  }
  assert.equal((await help('/scam')).location, '/scam-help', 'and from there to the page');
  assert.equal((await help('/scam?utm_source=legal-aid-kl')).location, '/scam-help?utm_source=legal-aid-kl', 'with the partner tag still on it');
  assert.equal(counted(), before, 'being sent on is not an open');
  // The publication's old address for the page is read the same way, and then sends the reader on.
  const old = await site('/SCAM');
  assert.equal(old.status, 301);
  assert.equal(old.location, '/scam');
  assert.equal((await site('/scam')).location, 'http://help.site.test/scam-help');
  // Only these pages' addresses are read this way, only to open them, and only while the page can be opened.
  for (const p of ['/ADMIN', '/About', '/Scam-Help/Count', '/KENA-SCAM', '/Bantuan-Scam', '/Bantuan-Scam/Tentang', scam.cardPath('en').toUpperCase(), '/ROBOTS.TXT']) assert.equal((await help(p)).status, 404, p);
  assert.equal((await help('/SCAM', { method: 'POST', form: { a: 'call', l: 'en' } })).status, 404);
  for (const p of ['/ADMIN', '/About', '/KENA-SCAM']) assert.equal((await site(p)).status, 404, p);
  assert.equal(counted(), before);
});

test('the publication sends readers to the help address, and keeps no copy of the page', async () => {
  for (const [from, to] of [['/scam-help', '/scam-help'], ['/scam-help/', '/scam-help'], ['/scam', '/scam-help'], ['/scam-help/about', '/scam-help/about'], [scam.cardPath('en'), scam.cardPath('en')]]) {
    const res = await site(from);
    assert.equal(res.status, 301, from);
    assert.equal(res.location, `http://help.site.test${to}`, from);
    assert.equal(res.headers['cache-control'], 'no-cache', from);
    assert.equal(res.headers['set-cookie'], undefined, from);
    assert.equal(res.text, '', from);
  }
  // A partner's link given out for the old address still arrives with its tag.
  assert.equal((await site('/scam-help?utm_source=legal-aid-kl')).location, 'http://help.site.test/scam-help?utm_source=legal-aid-kl');
  // Bahasa Malaysia is not public, so its old addresses lead nowhere.
  for (const p of ['/bantuan-scam', '/bantuan-scam/tentang', '/kena-scam', scam.cardPath('ms')]) assert.equal((await site(p)).status, 404, p);
  // The counts are taken at the help address only.
  assert.equal((await site('/scam-help/count', { method: 'POST', form: { a: 'call', l: 'en' } })).status, 404);
  assert.equal((await site('/scam-help/feedback', { method: 'POST', form: { a: 'yes', l: 'en' } })).status, 404);
  assert.equal(q.get("SELECT COUNT(*) AS n FROM events WHERE type LIKE 'scam_%'").n, 0);

  // Every link to the page from the publication is a link to the help address.
  for (const p of [scamStory, '/topics/scams']) {
    const strip = (await site(p)).text.match(/<aside class="wrap sos-strip".*?<\/aside>/s);
    assert.ok(strip, p);
    assert.deepEqual([...strip[0].matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]), ['http://help.site.test/scam-help'], p);
  }
  assert.match((await site('/about')).text, /<a href="http:\/\/help\.site\.test\/scam-help">Scammed\? Do this now<\/a>/);
  assert.match((await site('/legal-help')).text, /<a class="more" href="http:\/\/help\.site\.test\/scam-help"><span>Scammed\? Do this now<\/span>/);
  assert.match((await site('/privacy')).text, /That page asks for no personal data, stores none and sets no cookie\. It has <a href="http:\/\/help\.site\.test\/scam-help\/about#privacy">its own account of what it records<\/a>\./);
  for (const p of ['/', '/about', '/legal-help', '/privacy', scamStory]) assert.doesNotMatch((await site(p)).text, /href="\/(scam-help|bantuan-scam)/, p);
  // The publication's list of pages for search engines leaves them out: they are in the help address's own list.
  const sitemap = (await site('/sitemap.xml')).text;
  assert.match(sitemap, /<loc>http:\/\/site\.test\/about<\/loc>/);
  assert.doesNotMatch(sitemap, /scam-help|bantuan-scam|help\.site\.test/);
  assert.doesNotMatch((await site('/robots.txt')).text, /help\.site\.test/);
});

test('counts are taken at the help address, without a cookie, and say where a reader came from by name only', async () => {
  q.run('DELETE FROM events');
  repo.setSetting(scam.PARTNERS_KEY, 'legal-aid-kl');

  assert.equal((await help('/scam-help')).status, 200);
  // A reader sent by a story on the publication is filed as coming from it.
  await help('/scam-help', { headers: { referer: `http://site.test${scamStory}` } });
  // A listed partner's name is kept. Anything else typed into a link is not, and neither is the page the reader was on.
  await help('/scam-help?utm_source=legal-aid-kl&utm_campaign=ahmad-bin-ali', { headers: { referer: 'https://partner.example/clients/901231-14-5678' } });
  await help('/scam-help?utm_source=901231-14-5678', { headers: { referer: 'https://www.google.com/search?q=ahmad+bin+ali+kena+scam' } });
  // Moving between the help address's own pages is not a new source.
  await help('/scam-help', { headers: { referer: 'http://help.site.test/scam-help/about' } });
  // The publication's visit cookie is not read here even if a browser were to send it, and nothing is set.
  const withCookie = await help('/scam-help', { headers: { cookie: 'lg_v=2026-01-01.2026-01-01' } });
  assert.equal(withCookie.headers['set-cookie'], undefined);
  // The about-and-privacy page is not counted.
  assert.equal((await help('/scam-help/about')).status, 200);
  assert.deepEqual(views(), [
    { path: '/scam-help', source: 'direct', ref_host: '', new_visit: 0, is_returning: 0 },
    { path: '/scam-help', source: 'lawgistics', ref_host: 'site.test', new_visit: 0, is_returning: 0 },
    { path: '/scam-help', source: 'legal-aid-kl', ref_host: 'partner.example', new_visit: 0, is_returning: 0 },
    { path: '/scam-help', source: 'search', ref_host: 'www.google.com', new_visit: 0, is_returning: 0 },
    { path: '/scam-help', source: '', ref_host: '', new_visit: 0, is_returning: 0 },
    { path: '/scam-help', source: 'direct', ref_host: '', new_visit: 0, is_returning: 0 },
  ]);
  assert.doesNotMatch(JSON.stringify(q.all('SELECT * FROM events')), /901231|ahmad|clients|search\?|Mozilla|127\.0\.0\.1/i);

  // The call button and the question report to the address the page is on.
  const tap = await help('/scam-help/count', { method: 'POST', form: { a: 'call', l: 'en' } });
  assert.equal(tap.status, 204);
  assert.equal(tap.headers['set-cookie'], undefined);
  const answer = await help('/scam-help/feedback', { method: 'POST', form: { a: 'yes', l: 'en' } });
  assert.equal(answer.status, 303);
  assert.match(answer.location, /^\/scam-help\?thanks=\d{8}#feedback$/, 'back to the page on the same address');
  assert.equal(answer.headers['set-cookie'], undefined);
  const thanked = await help(answer.location.replace('#feedback', ''));
  assert.match(thanked.text, /<p class="fb fb--done" id="feedback" role="status">Thank you\. That is all we record: one yes or one no\.<\/p>/);
  assert.deepEqual(events().slice(6), ['scam_call_997 /scam-help', 'scam_helped_yes /scam-help']);
  // A count sent from some other site is refused, in the help address's own plain dress.
  const foreign = await help('/scam-help/count', { method: 'POST', form: { a: 'call', l: 'en' }, headers: { origin: 'https://evil.test' } });
  assert.equal(foreign.status, 403);
  assert.match(foreign.text, /<h1 class="msg__title">That request did not come from this site\.<\/h1>/);
  assert.deepEqual(hrefs(foreign.text).filter((h) => !/^(#main|\/assets\/)/.test(h)), ['/scam-help']);
  // The publication is another site as far as the counts go. Only the page's own address can send one.
  assert.equal((await help('/scam-help/count', { method: 'POST', form: { a: 'call', l: 'en' }, headers: { origin: 'http://site.test' } })).status, 403);
  assert.equal((await help('/scam-help/feedback', { method: 'POST', form: { a: 'no', l: 'en' }, headers: { origin: 'http://site.test' } })).status, 403);
  assert.equal(events().length, 8);
  // Readers who ask not to be counted are not counted here either.
  await help('/scam-help', { headers: { dnt: '1' } });
  await help('/scam-help', { headers: { 'sec-gpc': '1' } });
  assert.equal((await help('/scam-help/count', { method: 'POST', form: { a: 'call', l: 'en' }, headers: { dnt: '1' } })).status, 204);
  assert.equal(events().length, 8);
});

test('however the help address is spelt on the way in, its counts and its sources are read the same way', async () => {
  // A proxy may add the port to the Host header, a reader may type a dot on the end, and a phone may capitalise the
  // name. `origin` is what the reader's browser says of itself in each case.
  for (const [host, origin] of [['help.site.test:80', 'http://help.site.test'], ['help.site.test:8080', 'http://help.site.test'], ['help.site.test.', 'http://help.site.test.'], ['HELP.site.test', 'http://help.site.test']]) {
    q.run('DELETE FROM events');
    // An open that came from the publication is filed as coming from it. A move from the page's own about page is
    // not a source at all, and the help address is never named as an outside site that sent a reader to itself.
    await ask(host, '/scam-help', { headers: { referer: `http://site.test${scamStory}` } });
    await ask(host, '/scam-help', { headers: { referer: `${origin}/scam-help/about` } });
    assert.deepEqual(views().map((v) => [v.source, v.ref_host]), [['lawgistics', 'site.test'], ['', '']], host);
    // The call button and the question work.
    assert.equal((await ask(host, '/scam-help/count', { method: 'POST', form: { a: 'call', l: 'en' }, headers: { origin } })).status, 204, host);
    const answer = await ask(host, '/scam-help/feedback', { method: 'POST', form: { a: 'no', l: 'en' }, headers: { origin } });
    assert.equal(answer.status, 303, host);
    assert.match(answer.location, /^\/scam-help\?thanks=\d{8}#feedback$/, host);
    assert.deepEqual(events().slice(2), ['scam_call_997 /scam-help', 'scam_helped_no /scam-help'], host);
    // The publication, and any other site, still cannot send one.
    for (const from of ['http://site.test', 'https://evil.test', 'http://help.site.test.evil.test']) {
      assert.equal((await ask(host, '/scam-help/count', { method: 'POST', form: { a: 'call', l: 'en' }, headers: { origin: from } })).status, 403, `${host} from ${from}`);
    }
    assert.equal(events().length, 4, host);
  }
  q.run('DELETE FROM events');
});

test('the workspace stays on the publication and shows where the page lives', async () => {
  const login = await site('/admin/login', { method: 'POST', form: { email: 'editor@site.test', password: 'a-long-test-password' } });
  assert.equal(login.status, 303);
  session = String(login.headers['set-cookie']).split(';')[0];
  const signedIn = { headers: { cookie: session } };

  const ws = await site('/admin/scam-help', signedIn);
  assert.equal(ws.status, 200);
  assert.match(ws.text, /The page has an address of its own: <strong>http:\/\/help\.site\.test<\/strong>\. That address shows the scam first aid pages and nothing else from this site\./);
  assert.match(ws.text, /<a href="http:\/\/help\.site\.test\/scam-help" target="_blank" rel="noopener">Public page: http:\/\/help\.site\.test\/scam-help<\/a>/);
  assert.match(ws.text, /<td>legal-aid-kl<\/td><td><code>http:\/\/help\.site\.test\/scam-help\?utm_source=legal-aid-kl<\/code><\/td><td><code>http:\/\/help\.site\.test\/bantuan-scam\?utm_source=legal-aid-kl<\/code><\/td>/);
  assert.match(ws.text, /You are not signed in at help\.site\.test, so your own visits there are counted like any reader's\./);
  // That is true: the session is the publication's, and the help address takes no notice of it.
  const before = q.get("SELECT COUNT(*) AS n FROM events WHERE type = 'pageview'").n;
  assert.equal((await help('/scam-help', signedIn)).status, 200);
  assert.equal(q.get("SELECT COUNT(*) AS n FROM events WHERE type = 'pageview'").n, before + 1);
  assert.equal((await help('/admin/scam-help', signedIn)).status, 404);

  // A page at the help address cannot act in the workspace, even in a signed-in editor's browser with a good token.
  const csrf = ws.text.match(/name="_csrf" value="([^"]+)"/)[1];
  const crossed = await site('/admin/scam-help/partners', { method: 'POST', form: { _csrf: csrf, partners: 'someone-else' }, headers: { cookie: session, origin: 'http://help.site.test' } });
  assert.equal(crossed.status, 403);
  // Nor when a proxy has added a port to the publication's name, which is when the app falls back on its settings.
  assert.equal((await ask('site.test:80', '/admin/scam-help/partners', { method: 'POST', form: { _csrf: csrf, partners: 'someone-else' }, headers: { cookie: session, origin: 'http://help.site.test' } })).status, 403);
  assert.deepEqual(scam.partners(), ['legal-aid-kl']);
  // The editor's own post still goes through behind such a proxy.
  assert.equal((await ask('site.test:80', '/admin/scam-help/partners', { method: 'POST', form: { _csrf: csrf, partners: 'legal-aid-kl' }, headers: { cookie: session, origin: 'http://site.test' } })).status, 303);
  assert.deepEqual(scam.partners(), ['legal-aid-kl']);
  const own = await site('/admin/scam-help/partners', { method: 'POST', form: { _csrf: csrf, partners: 'legal-aid-kl, klinik-bantuan' }, headers: { cookie: session } });
  assert.equal(own.status, 303);
  assert.deepEqual(scam.partners(), ['legal-aid-kl', 'klinik-bantuan']);

  // The preview shows the page as it will look at its own address, and its links stay inside the workspace.
  const preview = await site('/admin/scam-help/preview/en', signedIn);
  assert.equal(preview.status, 200);
  assert.match(preview.text, /<footer class="ft ft--slim ft--alone">/);
  assert.match(preview.text, /<a href="\/admin\/scam-help\/preview\/en" aria-current="page">Scammed\? Do this now<\/a><a href="\/admin\/scam-help\/preview\/ms" lang="ms-MY" hreflang="ms-MY">Kena scam\? Buat ini sekarang<\/a><a href="\/admin\/scam-help\/preview\/en\/about">About the scam first aid page, and your privacy<\/a>/);
  assert.match(preview.text, /<a href="\/admin\/scam-help\/preview\/en\/about#privacy">What we record, in full<\/a>/);
  assert.match(preview.text, /<meta name="robots" content="noindex, nofollow">/);
  assert.equal((await site('/admin/scam-help/preview/en/about', signedIn)).status, 200);

  // The launch list checks that the server is being sent the address the editor typed. A proxy that rewrites the
  // Host header would make the help address show the publication.
  const dash = await site('/admin', signedIn);
  assert.match(dash.text, /Scam first aid has its own address \(help\.site\.test\), and the server can tell it from the publication&#39;s/);
  assert.doesNotMatch(dash.text, /will show the publication instead of the scam first aid page/);
  // A port added to the name does no harm, because the name decides. That is not a fault to report.
  for (const host of ['site.test:80', 'site.test:8080', 'SITE.test.']) assert.doesNotMatch((await ask(host, '/admin', signedIn)).text, /will show the publication instead of the scam first aid page/, host);
  const rewritten = await ask('10.0.0.5:3000', '/admin', signedIn);
  assert.match(rewritten.text, /The server was asked for &quot;10\.0\.0\.5:3000&quot; when you opened this page, not site\.test\. If site\.test is the address you typed, the proxy in front of the app is changing the Host header, and help\.site\.test will show the publication instead of the scam first aid page\./);
});

test('each language comes and goes on its own at the help address', async () => {
  signOff('ms');
  const en = await help('/scam-help');
  const ms = await help('/bantuan-scam');
  assert.equal(ms.status, 200);
  assert.match(ms.text, /<html lang="ms-MY">/);
  assert.match(ms.text, /<link rel="canonical" href="http:\/\/help\.site\.test\/bantuan-scam">/);
  for (const page of [en, ms]) {
    assert.match(page.text, /<link rel="alternate" hreflang="en-MY" href="http:\/\/help\.site\.test\/scam-help">/);
    assert.match(page.text, /<link rel="alternate" hreflang="ms-MY" href="http:\/\/help\.site\.test\/bantuan-scam">/);
    assert.match(page.text, /<link rel="alternate" hreflang="x-default" href="http:\/\/help\.site\.test\/scam-help">/);
    for (const h of hrefs(page.text)) assert.match(h, OWN, h);
  }
  // Each page tells search engines and chat apps about the other. The Bahasa Malaysia page is the one checked against the English.
  const data = (page) => JSON.parse(page.text.match(/application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
  assert.deepEqual(data(en)[0].workTranslation, { '@id': 'http://help.site.test/bantuan-scam#webpage' });
  assert.equal(data(en)[0].translationOfWork, undefined);
  assert.deepEqual(data(ms)[0].translationOfWork, { '@id': 'http://help.site.test/scam-help#webpage' });
  assert.equal(data(ms)[0].workTranslation, undefined);
  assert.equal(data(ms)[0].inLanguage, 'ms-MY');
  assert.equal(data(ms)[1].inLanguage, 'ms-MY');
  assert.deepEqual(data(ms)[1].step.map((x) => x.name), ['Hubungi 997', 'Hubungi bank anda', 'Buat laporan polis', 'Simpan bukti']);
  for (const page of [en, ms]) assert.deepEqual(data(page).at(-1).inLanguage, ['en-MY', 'ms-MY']);
  assert.match(en.text, /<meta property="og:locale" content="en_MY">\n<meta property="og:locale:alternate" content="ms_MY">/);
  assert.match(ms.text, /<meta property="og:locale" content="ms_MY">\n<meta property="og:locale:alternate" content="en_MY">/);
  assert.equal((await help('/KENA-SCAM')).location, '/kena-scam');
  // The footer of the Bahasa Malaysia page is in Bahasa Malaysia, and marks the English page as English.
  assert.match(ms.text, /<nav class="ft__col" aria-label="Bantuan awal scam">\s*<p class="ft__h">Bantuan awal scam<\/p>\s*<a href="\/scam-help" lang="en-MY" hreflang="en-MY">Scammed\? Do this now<\/a><a href="\/bantuan-scam" aria-current="page">Kena scam\? Buat ini sekarang<\/a><a href="\/bantuan-scam\/tentang">Tentang halaman bantuan awal scam, dan privasi anda<\/a>\s*<\/nav>/);
  assert.match((await help('/bantuan-scam/tentang')).text, /<a class="sos__lang" href="\/scam-help\/about" lang="en-MY" hreflang="en-MY">English<span aria-hidden="true">→<\/span><\/a>/);
  assert.equal((await help('/kena-scam')).location, '/bantuan-scam');
  assert.equal((await site('/kena-scam')).location, 'http://help.site.test/bantuan-scam');
  assert.equal((await site('/bantuan-scam/tentang')).location, 'http://help.site.test/bantuan-scam/tentang');
  assert.equal([...(await help('/sitemap.xml')).text.matchAll(/<loc>/g)].length, 4);
  // "No page here" now shows the way to both, each in its own language.
  const lost = await help('/about');
  assert.match(lost.text, /<h1 class="msg__title" lang="en-MY">There is no page at this address\.<\/h1><p class="msg__p" lang="ms-MY">Tiada halaman di alamat ini\.<\/p>/);
  assert.deepEqual(hrefs(lost.text).filter((h) => !/^(#main|\/assets\/)/.test(h)), ['/scam-help', '/bantuan-scam']);
  const strip = (await site(scamStory)).text.match(/<aside class="wrap sos-strip".*?<\/aside>/s)[0];
  assert.deepEqual([...strip.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]), ['http://help.site.test/scam-help', 'http://help.site.test/bantuan-scam']);

  // Take the English page down. Its addresses stop answering on both sites, and the bare address leads to the page
  // that is left, for now: that answer is not one to remember.
  assert.equal(repo.withdrawSignoff(scam.PAGE, 'en', 'A number changed.', 'Test Editor').ok, true);
  for (const p of ['/scam-help', '/scam-help/about', '/scam', scam.cardPath('en')]) {
    assert.equal((await help(p)).status, 404, p);
    assert.equal((await site(p)).status, 404, p);
  }
  const door = await help('/');
  assert.equal(door.status, 302);
  assert.equal(door.location, '/bantuan-scam');
  const left = await help('/bantuan-scam');
  assert.equal(left.status, 200);
  assert.doesNotMatch(left.text, /sos__lang|rel="alternate" hreflang|href="\/scam-help|og:locale:alternate/);
  assert.equal(data(left)[0].translationOfWork, undefined);
  assert.deepEqual(data(left).at(-1).inLanguage, ['ms-MY']);
  assert.doesNotMatch(JSON.stringify(data(left)), /scam-help|en-MY/, 'nothing a search engine reads names the English page');
  assert.equal((await help('/SCAM')).status, 404);
  const lostNow = await help('/scam-help');
  assert.match(lostNow.text, /<h1 class="msg__title" lang="ms-MY">Tiada halaman di alamat ini\.<\/h1>/);
  assert.doesNotMatch(lostNow.text, /There is no page at this address/);
  assert.deepEqual(hrefs(lostNow.text).filter((h) => !/^(#main|\/assets\/)/.test(h)), ['/bantuan-scam']);
  assert.match((await site('/about')).text, /<a href="http:\/\/help\.site\.test\/bantuan-scam" lang="ms-MY">Kena scam\? Buat ini sekarang<\/a>/);
  // The privacy notice is in English, so it links to the English account of what the page records, and only while that is public.
  const privacy = (await site('/privacy')).text;
  assert.match(privacy, /That page asks for no personal data, stores none and sets no cookie\.<\/p>/);
  assert.doesNotMatch(privacy, /its own account of what it records|scam-help\/about|bantuan-scam\/tentang/);
});

test('a help address that cannot work stops the server before it starts', () => {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const start = (env) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], {
    cwd: root, encoding: 'utf8', timeout: 20000,
    env: { PATH: process.env.PATH, NODE_ENV: 'production', SITE_URL: 'https://site.test', SESSION_SECRET: 'x'.repeat(40), DATA_DIR: path.join(dir, 'never-opened'), PORT: '0', ...env },
  });
  for (const [value, problem] of [
    ['https://site.test', /SCAM_HELP_URL must be on a different name from SITE_URL, such as help\.example\.my beside example\.my\. A different port on the same name is not enough\. Leave it empty to keep the scam first aid page on the main site\./],
    ['https://SITE.test/', /SCAM_HELP_URL must be on a different name from SITE_URL/],
    // A dot on the end, or another port, is still the publication's own name: a browser would send the workspace's cookie there.
    ['https://site.test.', /SCAM_HELP_URL must be on a different name from SITE_URL/],
    ['https://site.test:8443', /SCAM_HELP_URL must be on a different name from SITE_URL/],
    // A sign-in name or a password has no place in it, with or without the other.
    ['https://user@help.site.test', /SCAM_HELP_URL must be a web address with nothing after the host/],
    ['https://:secret@help.site.test', /SCAM_HELP_URL must be a web address with nothing after the host/],
    ['https://./', /SCAM_HELP_URL must be a web address with nothing after the host/],
    ['https://help.site.test/scam-help', /SCAM_HELP_URL must be a web address with nothing after the host, for example https:\/\/help\.example\.my\./],
    ['help.site.test', /SCAM_HELP_URL must be a web address with nothing after the host/],
    ['http://help.site.test', /SCAM_HELP_URL must be an https:\/\/ origin in production\./],
  ]) {
    const run = start({ SCAM_HELP_URL: value });
    assert.equal(run.status, 1, value);
    assert.match(run.stderr, /Configuration problems:/, value);
    assert.match(run.stderr, problem, value);
  }
  assert.equal(fs.existsSync(path.join(dir, 'never-opened')), false, 'it stops before it opens a database');

  // A dot typed on the end of a good name is not a different address. It is dropped when the setting is read, so the
  // address is still recognised and the pages' links to themselves do not carry it.
  const read = spawnSync(process.execPath, ['--input-type=module', '-e', "const { config, validateConfig } = await import('./src/config.js'); console.log(JSON.stringify([config.scamHelpUrl, config.scamHelpHost, config.scamHelpName, validateConfig()]));"], {
    cwd: root, encoding: 'utf8', timeout: 20000,
    env: { PATH: process.env.PATH, NODE_ENV: 'production', SITE_URL: 'https://site.test', SESSION_SECRET: 'x'.repeat(40), SCAM_HELP_URL: 'https://Help.Site.test./' },
  });
  assert.deepEqual(JSON.parse(read.stdout), ['https://help.site.test', 'help.site.test', 'help.site.test', []]);
});
