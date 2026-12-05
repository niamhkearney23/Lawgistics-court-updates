// Real-browser check of the case library. Needs Playwright (not a dependency of the site):
//   NODE_PATH=<a node_modules with playwright> node tests/browser.mjs
// Builds into the repository folder (the outputs are git-ignored), serves it the way Netlify does,
// and checks, at 375px and 1440px wide: no console errors, no failed requests to the site itself,
// no sideways scroll, and that search and the links between the list and the case pages work.
import { createRequire } from 'node:module';
import path from 'node:path';
import { build, loadData, ROOT, Lib } from '../tools/build.mjs';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

build({ log: () => {} });
const cases = loadData(path.join(ROOT, 'assets', 'data', 'court-updates.js')).cases.filter(Lib.isPublic);
const { server, url } = await serve(ROOT);
const browser = await chromium.launch();
const failures = [];
const note = (m) => failures.push(m);

const SIZES = [{ name: '375', width: 375, height: 812 }, { name: '1440', width: 1440, height: 900 }];

async function visit(page, path_) {
  const problems = [];
  const onConsole = (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); };
  const onError = (e) => problems.push('pageerror: ' + e.message);
  const onFail = (r) => { if (r.url().startsWith(url)) problems.push('request failed: ' + r.url()); };
  const onResp = (r) => { if (r.url().startsWith(url) && r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`); };
  page.on('console', onConsole); page.on('pageerror', onError); page.on('requestfailed', onFail); page.on('response', onResp);
  const res = await page.goto(url + path_, { waitUntil: 'networkidle' });
  page.off('console', onConsole); page.off('pageerror', onError); page.off('requestfailed', onFail); page.off('response', onResp);
  return { res, problems };
}

for (const size of SIZES) {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, isMobile: size.width < 500 });
  // Fonts come from Google: not reachable from every machine, and nothing to do with the pages.
  // Answered with an empty file instead of being blocked, so a blocked request is not logged as an error.
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: r.request().url().includes('googleapis') ? 'text/css' : 'font/woff2', body: '' }));
  const page = await context.newPage();

  // Every case page, the index, and the list.
  const paths = [...cases.map((c) => Lib.casePath(c)), '/case', '/court-updates.html'];
  for (const p of paths) {
    const { res, problems } = await visit(page, p);
    if (!res || res.status() !== 200) note(`[${size.name}] ${p}: HTTP ${res && res.status()}`);
    for (const pr of problems) note(`[${size.name}] ${p}: ${pr}`);
    const m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, h1: document.querySelectorAll('h1').length }));
    if (m.over > 0) note(`[${size.name}] ${p}: scrolls sideways by ${m.over}px`);
    if (m.h1 !== 1) note(`[${size.name}] ${p}: ${m.h1} h1 elements`);
  }

  // A case page, in detail.
  const c = cases.find((x) => x.reviewedBy) || cases[0];
  await visit(page, Lib.casePath(c));
  const box = await page.locator('.cp-short').boundingBox();
  if (!box || box.x < 0 || box.x + box.width > size.width + 0.5) note(`[${size.name}] the In short box is outside the screen`);
  if ((await page.locator('.cp-rel').count()) !== 3) note(`[${size.name}] related cases: ${await page.locator('.cp-rel').count()} (want 3)`);
  if (!(await page.locator('.cp-disclaimer').innerText()).includes('General information only, not legal advice.')) note(`[${size.name}] no disclaimer`);
  const navCount = await page.locator('[data-header] .nav a').count();
  if (navCount < 4) note(`[${size.name}] the site header did not load on a case page (${navCount} links)`);
  const navBad = await page.evaluate(() => [...document.querySelectorAll('[data-header] a, [data-footer] a')].map((a) => a.getAttribute('href')).filter((h) => h && !/^(https?:|mailto:|#|\/)/.test(h)).length);
  // The header links are written relative to the site root; <base href="/"> makes them work from /case/...
  const broken = await page.evaluate(() => [...document.querySelectorAll('[data-header] .nav a')].map((a) => a.href).filter((h) => /\/case\//.test(h)));
  if (broken.length) note(`[${size.name}] header links resolve under /case/: ${broken.join(', ')}`);
  void navBad;

  // Search on the list.
  await visit(page, '/court-updates.html');
  const count = async () => (await page.locator('#culist > li').count());
  const type = async (q) => { await page.fill('#cuq', q); await page.waitForTimeout(60); return count(); };
  const total = await count();
  if (total !== cases.length) note(`[${size.name}] list shows ${total} of ${cases.length}`);

  const one = cases.find((x) => cases.filter((y) => y.suit === x.suit).length === 1);
  const byNumber = await type(one.suit);
  if (byNumber < 1) note(`[${size.name}] searching the case number ${one.suit} found nothing`);
  const firstTitle = await page.locator('#culist > li .cu-name').first().innerText();
  if (!Lib.words(firstTitle).length) note(`[${size.name}] unreadable result`);
  // Party names: the first distinctive word of a title.
  const party = Lib.words(one.title).find((w) => w.length > 4 && !['bhd', 'sdn', 'anor', 'ors'].includes(w));
  if (party) {
    const byParty = await type(party.slice(0, party.length - 1)); // a start of the word
    if (byParty < 1) note(`[${size.name}] searching the party word start "${party.slice(0, -1)}" found nothing`);
    const mid = await type(party.slice(1, party.length)); // the middle of the word
    const expectMid = Lib.search(Lib.buildIndex(cases), party.slice(1)).length;
    if (mid !== expectMid) note(`[${size.name}] mid-word search disagrees with the library (${mid} vs ${expectMid})`);
  }
  // Link text on the cards is not searched.
  if ((await type('ejudgment')) !== Lib.search(Lib.buildIndex(cases), 'ejudgment').length) note(`[${size.name}] search matched link text`);
  await page.fill('#cuq', '');

  // ?q= is read, and kept in the address as you type.
  const { problems: qp } = await visit(page, '/court-updates.html?q=' + encodeURIComponent(one.suit));
  for (const pr of qp) note(`[${size.name}] ?q=: ${pr}`);
  if ((await page.inputValue('#cuq')) !== one.suit) note(`[${size.name}] ?q= did not fill the search box`);
  if ((await count()) < 1) note(`[${size.name}] ?q= found nothing`);
  await page.fill('#cuq', 'zzzzqx');
  if (!(await page.url()).includes('q=zzzzqx')) note(`[${size.name}] typing did not update ?q=`);
  if (!(await page.locator('#cuempty').isVisible())) note(`[${size.name}] no empty-state message`);

  // A card links to its case page, and that page loads.
  await visit(page, '/court-updates.html?q=' + encodeURIComponent(one.suit));
  await page.locator('#culist > li summary').first().click();
  const href = await page.locator('#culist > li .cu-open').first().getAttribute('href');
  if (href !== Lib.casePath(one)) note(`[${size.name}] card links to ${href}, want ${Lib.casePath(one)}`);
  await page.locator('#culist > li .cu-open').first().click();
  await page.waitForURL('**' + Lib.casePath(one));
  if ((await page.locator('h1').innerText()).trim() !== one.title.trim()) note(`[${size.name}] the card's page shows a different case`);
  await context.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n` + failures.slice(0, 60).map((f) => '  ' + f).join('\n'));
  process.exit(1);
}
console.log(`\nBrowser check passed: ${cases.length} case pages + index + list at 375px and 1440px, no console errors, no sideways scroll, search and links work.`);
