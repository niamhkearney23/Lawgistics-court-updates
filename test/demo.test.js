// Preview mode (DEMO_MODE=1) shows drafts so they can be read before launch. These tests run with it switched on,
// in a process of their own, and check that a draft shown this way cannot be mistaken for a page a lawyer has checked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-demo-'));
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', DEMO_MODE: '1', MAIL_PROVIDER: 'none',
  ADMIN_EMAIL: 'editor@site.test', ADMIN_PASSWORD: 'a-long-test-password', ADMIN_NAME: 'Test Editor', ANTHROPIC_API_KEY: '',
  LIBRARY_INDEX_URL: 'off',
});

const { openDb, q } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const scam = await import('../src/scamhelp.js');

let server;
let base;
const UA = 'Mozilla/5.0 (test browser)';
const reader = async (p, init = {}) => {
  const res = await fetch(base + p, { redirect: 'manual', ...init, headers: { 'user-agent': UA, ...(init.headers || {}) } });
  return { status: res.status, text: await res.text(), headers: res.headers, location: res.headers.get('location') };
};

before(async () => {
  openDb(path.join(dir, 'demo.db'));
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('preview mode: an unsigned scam help page is shown as a draft, and is kept out of search and out of the counts', async () => {
  assert.deepEqual(scam.liveLangs(), [], 'nothing has been signed off');
  for (const [lang, draft] of [['en', 'Draft. A lawyer has not checked this text yet.'], ['ms', 'Draf. Teks ini belum disemak oleh peguam.']]) {
    const P = scam.PAGES[lang];
    const page = await reader(P.path);
    assert.equal(page.status, 200, P.path);
    // It says it is a draft where a signed-off page names the lawyer: under the pledge, and again in "About this page".
    assert.equal(page.text.split(draft).length - 1, 2, `${lang}: marked as a draft twice`);
    assert.doesNotMatch(page.text, /Checked by|Disemak oleh/);
    assert.match(page.text, /<strong>Preview\.<\/strong> Sample content awaiting editorial review\. Nothing here has been published\./);
    // Search engines are told not to list it, and it carries no record of a review for them to read.
    assert.match(page.text, /<meta name="robots" content="noindex, nofollow">/);
    assert.doesNotMatch(page.text, /application\/ld\+json|rel="alternate" hreflang|og:locale:alternate/);
    assert.equal(page.headers.get('cache-control'), 'no-cache');
    // The question is shown as it will look, and cannot be answered.
    assert.equal((page.text.match(/<button class="btn" type="submit" name="a" value="(yes|no)" disabled>/g) || []).length, 2, `${lang}: both buttons are off`);
    // The call button still works: a person who lands on a draft in an emergency can call.
    assert.match(page.text, /<a class="call" href="tel:997" data-count="call">/);
    assert.equal(page.headers.get('set-cookie'), null);
    // Its about-and-privacy page is shown the same way: marked as a draft, kept out of search, with no record of a review.
    assert.ok(page.text.includes(`<a href="${P.site.path}#privacy">`), `${lang}: the page links to it`);
    const about = await reader(P.site.path);
    assert.equal(about.status, 200, P.site.path);
    assert.match(about.text, new RegExp(`<h1 class="sos__title sos__title--about">${P.site.title}</h1>`));
    assert.equal(about.text.split(draft).length - 1, 1, `${lang}: the about page is marked as a draft`);
    assert.doesNotMatch(about.text, /Checked by|Disemak oleh/);
    assert.match(about.text, /<strong>Preview\.<\/strong> Sample content awaiting editorial review\. Nothing here has been published\./);
    assert.match(about.text, /<meta name="robots" content="noindex, nofollow">/);
    assert.doesNotMatch(about.text, /application\/ld\+json|rel="alternate" hreflang|og:locale:alternate/);
    assert.equal(about.headers.get('cache-control'), 'no-cache');
    assert.equal(about.headers.get('set-cookie'), null);
    // The short address goes to the draft for now. It must not be remembered as permanent.
    const short = await reader(P.shortPath);
    assert.equal(short.status, 302);
    assert.equal(short.location, P.path);
    assert.equal(short.headers.get('cache-control'), 'no-cache');
    // The address typed in capitals goes to the draft the same way, and is not remembered as permanent either.
    const typed = await reader(`${P.path.toUpperCase()}?utm_source=poster`);
    assert.equal(typed.status, 302);
    assert.equal(typed.location, `${P.path}?utm_source=poster`);
    assert.equal(typed.headers.get('cache-control'), 'no-cache');
    // The share picture can be looked at too.
    const card = await reader(scam.cardPath(lang));
    assert.equal(card.status, 200);
    assert.equal(card.headers.get('content-type'), 'image/png');
  }

  // Nothing is counted for a draft: not the opens above, not a tap, not an answer.
  const form = (data) => ({ method: 'POST', body: new URLSearchParams(data), headers: { origin: base } });
  assert.equal((await reader('/scam-help/count', form({ a: 'call', l: 'en' }))).status, 404);
  assert.equal((await reader('/scam-help/feedback', form({ a: 'yes', l: 'ms' }))).status, 404);
  assert.equal((await reader(`/scam-help?thanks=${Math.floor(Date.now() / 60000)}`)).status, 200);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM events').n, 0);

  // The rest of the site does not point readers or search engines to a draft.
  assert.equal((await reader('/robots.txt')).text, 'User-agent: *\nDisallow: /\n');
  assert.doesNotMatch((await reader('/sitemap.xml')).text, /scam-help|bantuan-scam/);
  for (const p of ['/', '/about', '/legal-help', '/topics/scams']) assert.doesNotMatch((await reader(p)).text, /href="\/(scam-help|bantuan-scam)"/, p);
});

test('preview mode cannot be switched on in production', () => {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 20000,
    env: { PATH: process.env.PATH, NODE_ENV: 'production', DEMO_MODE: '1', SITE_URL: 'https://site.test', SESSION_SECRET: 'x'.repeat(40), DATA_DIR: path.join(dir, 'never-opened'), PORT: '0' },
  });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /Configuration problems:\n- DEMO_MODE must not be enabled in production\./);
  assert.equal(fs.existsSync(path.join(dir, 'never-opened')), false, 'it stops before it opens a database');
});
