// Preview mode (DEMO_MODE=1) together with an address of the pages' own (SCAM_HELP_URL). This is the state the scam
// first aid pages are in while they wait for a lawyer: the drafts can be read at the help address, and nothing about
// them can be mistaken for a checked page, found by a search engine, or remembered by a browser as permanent.
// These tests run in a process of their own, because both settings are read once, when the app starts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-helpdemo-'));
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', SCAM_HELP_URL: 'http://help.site.test', DEMO_MODE: '1', MAIL_PROVIDER: 'none',
  ADMIN_EMAIL: 'editor@site.test', ADMIN_PASSWORD: 'a-long-test-password', ADMIN_NAME: 'Test Editor', ANTHROPIC_API_KEY: '',
  LIBRARY_INDEX_URL: 'off',
});

const { openDb, q } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const scam = await import('../src/scamhelp.js');

const SITE = 'site.test';
const HELP = 'help.site.test';
const UA = 'Mozilla/5.0 (test browser)';
let server;
let port;

/** One request with the Host header a browser would send for that address. `fetch` sets Host itself, so it cannot be used. */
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

before(async () => {
  openDb(path.join(dir, 'helpdemo.db'));
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('preview mode at the help address: the drafts can be read there, marked as drafts and kept out of search', async () => {
  assert.deepEqual(scam.liveLangs(), [], 'nothing has been signed off');
  for (const [lang, draft] of [['en', 'Draft. A lawyer has not checked this text yet.'], ['ms', 'Draf. Teks ini belum disemak oleh peguam.']]) {
    const P = scam.PAGES[lang];
    for (const [p, marks] of [[P.path, 2], [P.site.path, 1]]) {
      const page = await help(p);
      assert.equal(page.status, 200, p);
      assert.equal(page.text.split(draft).length - 1, marks, `${p}: marked as a draft`);
      assert.doesNotMatch(page.text, /Checked by|Disemak oleh/, p);
      // Search engines are told not to list it. It carries no record of a review, no steps and no site name for them to read.
      assert.match(page.text, /<meta name="robots" content="noindex, nofollow">/, p);
      assert.doesNotMatch(page.text, /application\/ld\+json|rel="alternate" hreflang|og:locale:alternate/, p);
      assert.equal(page.headers['cache-control'], 'no-cache', p);
      assert.equal(page.headers['set-cookie'], undefined, p);
      // It is in the dress of the help address: nothing of the publication around it.
      assert.match(page.text, /<footer class="ft ft--slim ft--alone">/, p);
      assert.doesNotMatch(page.text, /href="http:\/\/site\.test|feed\.xml|Front page/, p);
    }
    // Every way in is a temporary answer. A browser must not remember a draft's address as the page's lasting one.
    for (const [from, to] of [[P.shortPath, P.path], [`${P.shortPath}?utm_source=legal-aid-kl`, `${P.path}?utm_source=legal-aid-kl`], [P.path.toUpperCase(), P.path], [P.shortPath.toUpperCase(), P.shortPath]]) {
      const res = await help(from);
      assert.equal(res.status, 302, from);
      assert.equal(res.location, to, from);
      assert.equal(res.headers['cache-control'], 'no-cache', from);
    }
    // The publication's own addresses for the page lead to the help address, for now.
    for (const [from, to] of [[P.path, P.path], [P.shortPath, P.path], [P.site.path, P.site.path]]) {
      const res = await site(from);
      assert.equal(res.status, 302, from);
      assert.equal(res.location, `http://help.site.test${to}`, from);
    }
  }
  const door = await help('/');
  assert.equal(door.status, 302, 'the bare address leads to the draft for now');
  assert.equal(door.location, '/scam-help');

  // Search engines are asked to stay away from the whole address, and its list of pages is empty.
  assert.equal((await help('/robots.txt')).text, 'User-agent: *\nDisallow: /\n');
  assert.doesNotMatch((await help('/sitemap.xml')).text, /<url>/);
  assert.doesNotMatch((await site('/sitemap.xml')).text, /scam-help|bantuan-scam|help\.site\.test/);

  // Nothing is counted for a draft: not the opens above, not a tap, not an answer.
  assert.equal((await help('/scam-help/count', { method: 'POST', form: { a: 'call', l: 'en' } })).status, 404);
  assert.equal((await help('/scam-help/feedback', { method: 'POST', form: { a: 'yes', l: 'ms' } })).status, 404);
  assert.equal((await help(`/scam-help?thanks=${Math.floor(Date.now() / 60000)}`)).status, 200);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM events').n, 0);

  // The help address still holds these pages and nothing else.
  for (const p of ['/about', '/admin', '/admin/login', '/newsletter', '/feed.xml']) {
    const res = await help(p);
    assert.equal(res.status, 404, p);
    assert.equal(res.headers['set-cookie'], undefined, p);
  }
});
