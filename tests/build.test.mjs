import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build, loadData, validateCases, renderCasePage, caseStructuredData, jsonLdScript, ROOT, Lib, identityHits } from '../tools/build.mjs';

const quiet = () => {};
const DATA = path.join(ROOT, 'assets', 'data', 'court-updates.js');

function tmp() { return mkdtempSync(path.join(tmpdir(), 'lg-build-')); }
function dataFile(cases) {
  const dir = tmp();
  const file = path.join(dir, 'court-updates.js');
  writeFileSync(file, 'var CU_DATA = ' + JSON.stringify({ cases }) + ';\n');
  return { dir, file };
}

const base = {
  title: 'Alpha Sdn Bhd v Beta Bhd', suit: 'WA-22NCvC-1-01.2026', court: 'High Court of Malaya at Kuala Lumpur',
  coram: 'Noradura binti Hamzah, Judicial Commissioner', date: '2026-01-15', dateRaw: '15 January 2026', category: 'Contract & Commercial',
  outcome: 'The claim was allowed with costs.', summary: 'A supplier sued for unpaid invoices.', keyPoint: 'Keep proof of delivery.', plain: 'A supplier was paid.',
};
const GOOD_Q = 'Can a supplier recover unpaid invoices without a signed contract?';
const GOOD_A = 'A supplier recovered its unpaid invoices because the delivery notes and the buyer’s own payments showed that a contract existed even though nobody signed it.';

function ld(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
}

/* ------------------------------------------------------- the real data -- */

test('the real data passes every rule, and every published case gets a page, a sitemap entry and an llms.txt entry', () => {
  const data = loadData(DATA);
  const { errors } = validateCases(data.cases);
  assert.deepEqual(errors, []);
  const out = tmp();
  const result = build({ out, log: quiet });
  const pub = data.cases.filter(Lib.isPublic);
  assert.equal(result.cases, pub.length);
  const sitemap = readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
  const llms = readFileSync(path.join(out, 'llms.txt'), 'utf8');
  for (const c of pub) {
    assert.ok(existsSync(path.join(out, 'case', Lib.slug(c.suit) + '.html')), `no page for ${c.suit}`);
    assert.ok(sitemap.includes(`<loc>${Lib.caseUrl(c)}</loc>`), `${c.suit} is not in sitemap.xml`);
    assert.ok(llms.includes(`(${Lib.caseUrl(c)})`), `${c.suit} is not in llms.txt`);
  }
  assert.ok(llms.includes('## Malaysian Law News: every decision'));
  assert.equal((sitemap.match(/<loc>/g) || []).length, new Set(sitemap.match(/<loc>[^<]+<\/loc>/g)).size, 'duplicate sitemap entries');
  rmSync(out, { recursive: true });
});

test('every page on the real data: case name and number in the title, one canonical, the disclaimer, one h1, structured data that parses', () => {
  const data = loadData(DATA);
  const out = tmp();
  build({ out, log: quiet });
  for (const c of data.cases.filter(Lib.isPublic)) {
    const html = readFileSync(path.join(out, 'case', Lib.slug(c.suit) + '.html'), 'utf8');
    const title = /<title>(.*?)<\/title>/s.exec(html)[1];
    assert.ok(title.includes(Lib.esc(c.title)) && title.includes(Lib.esc(c.suit)), `${c.suit}: title`);
    assert.equal((html.match(/<link rel="canonical"/g) || []).length, 1, `${c.suit}: canonical count`);
    assert.ok(html.includes(`<link rel="canonical" href="${Lib.caseUrl(c)}">`), `${c.suit}: canonical value`);
    assert.ok(html.includes('General information only, not legal advice.'), `${c.suit}: disclaimer`);
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1, `${c.suit}: h1 count`);
    const docs = ld(html);
    assert.deepEqual(docs.map((d) => d['@type']).slice(0, 2), ['BreadcrumbList', 'ScholarlyArticle']);
    assert.ok(html.includes(c.reviewedBy ? `Reviewed by ${Lib.esc(c.reviewedBy)}` : 'AI-drafted, pending lawyer verification'), `${c.suit}: review label`);
    assert.ok(html.includes('In short'), `${c.suit}: in short box`);
    assert.equal((html.match(/class="cp-rel"/g) || []).length, 3, `${c.suit}: three related cases`);
    assert.ok(!html.includes(`href="/case/${Lib.slug(c.suit)}"><b>`), `${c.suit}: lists itself as related`);
  }
  rmSync(out, { recursive: true });
});

test('a build writes the same files every time', () => {
  const a = tmp(), b = tmp();
  build({ out: a, log: quiet });
  build({ out: b, log: quiet });
  const files = readdirSync(path.join(a, 'case'));
  assert.deepEqual(files, readdirSync(path.join(b, 'case')));
  for (const f of files) assert.equal(readFileSync(path.join(a, 'case', f), 'utf8'), readFileSync(path.join(b, 'case', f), 'utf8'), f);
  assert.equal(readFileSync(path.join(a, 'sitemap.xml'), 'utf8'), readFileSync(path.join(b, 'sitemap.xml'), 'utf8'));
  assert.equal(readFileSync(path.join(a, 'llms.txt'), 'utf8'), readFileSync(path.join(b, 'llms.txt'), 'utf8'));
});

/* ----------------------------------------------- the page and its data -- */

test('a case with a reviewed question and answer: the In short box, the FAQ, a single judge', () => {
  const c = { ...base, reviewedBy: 'Niamh', question: GOOD_Q, answer: GOOD_A };
  const html = renderCasePage(c, [c, { ...base, suit: 'X-2', title: 'P v Q' }, { ...base, suit: 'X-3', title: 'R v S' }, { ...base, suit: 'X-4', title: 'T v U' }]);
  assert.ok(html.includes('Reviewed by Niamh'));
  assert.ok(!html.includes('AI-drafted, pending lawyer verification'));
  assert.ok(html.includes(`<p class="cp-q">${GOOD_Q}</p>`));
  assert.ok(html.includes('<dt>Judge</dt>'));
  const docs = ld(html);
  const types = docs.map((d) => d['@type']);
  assert.deepEqual(types, ['BreadcrumbList', 'ScholarlyArticle', 'FAQPage']);
  const faq = docs[2];
  assert.equal(faq.mainEntity.length, 1);
  assert.equal(faq.mainEntity[0]['@type'], 'Question');
  assert.equal(faq.mainEntity[0].name, GOOD_Q);
  assert.equal(faq.mainEntity[0].acceptedAnswer['@type'], 'Answer');
  assert.equal(faq.mainEntity[0].acceptedAnswer.text, GOOD_A);
  const art = docs[1];
  assert.equal(art.about.identifier, c.suit);
  assert.equal(art.about.publisher.name, c.court);
  assert.equal(art.about.datePublished, '2026-01-15');
  assert.deepEqual(art.about.author, { '@type': 'Person', name: 'Noradura binti Hamzah', jobTitle: 'Judicial Commissioner' });
  assert.equal(art.citation.url, Lib.EJUDGMENT_SEARCH);
  assert.equal(art.url, Lib.caseUrl(c));
});

test('a bench of several judges: no Person in the structured data, "Judges" on the page', () => {
  const c = { ...base, coram: 'A bin B, JCA; C bin D, JCA; E bin F, JCA', reviewedBy: 'Niamh' };
  const html = renderCasePage(c, [c]);
  assert.ok(html.includes('<dt>Judges</dt>'));
  const art = ld(html)[1];
  assert.equal(art.about.author, undefined);
  assert.equal(art.author.name, 'Lawgistics');
});

test('no question and answer yet: the outcome stands in, and there is no FAQPage', () => {
  const html = renderCasePage({ ...base }, [base]);
  assert.ok(html.includes('AI-drafted, pending lawyer verification'));
  assert.ok(html.includes('<span class="cp-a-label">Outcome</span>'));
  assert.deepEqual(ld(html).map((d) => d['@type']), ['BreadcrumbList', 'ScholarlyArticle']);
});

test('a judgment link of its own is used as the citation and the link', () => {
  const url = 'https://ejudgment.kehakiman.gov.my/ejudgmentweb/viewjudgment?id=1';
  const html = renderCasePage({ ...base, judgmentUrl: url }, [base]);
  assert.ok(html.includes(`href="${url}"`));
  assert.ok(html.includes('Read the judgment on eJudgment'));
  assert.equal(ld(html)[1].citation.url, url);
});

test('text that tries to close the structured-data script cannot', () => {
  const c = { ...base, title: 'A </script><script>alert(1)</script> v B', summary: 'x' };
  const html = renderCasePage(c, [c]);
  assert.ok(!/<script>alert/.test(html));
  assert.equal(ld(html)[1].name, c.title); // and the data is still exactly what was put in
  assert.ok(!jsonLdScript({ a: '</script>' }).slice(0, -9).includes('</script>'));
});

test('structured data is well formed on every case: absolute https urls, sequential breadcrumb positions, no empty values', () => {
  const data = loadData(DATA);
  const empties = (o, where) => {
    if (typeof o === 'string') assert.ok(o.trim() !== '', `${where}: empty string`);
    else if (Array.isArray(o)) o.forEach((v, i) => empties(v, `${where}[${i}]`));
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) empties(v, `${where}.${k}`);
  };
  for (const c of data.cases.filter(Lib.isPublic)) {
    const [bc, art, faq] = caseStructuredData(c);
    bc.itemListElement.forEach((it, i) => {
      assert.equal(it.position, i + 1);
      assert.match(it.item, /^https:\/\/lawgistics\.my\//);
      assert.ok(it.name);
    });
    assert.match(art.url, /^https:\/\/lawgistics\.my\/case\//);
    assert.match(art.citation.url, /^https:\/\//);
    assert.ok(art.headline.length <= 110, `${c.suit}: headline over 110 characters`);
    for (const doc of [bc, art, faq].filter(Boolean)) { assert.equal(doc['@context'], 'https://schema.org'); empties(doc, c.suit); }
  }
});

/* ------------------------------------------------------------- the gates -- */

function failsWith(cases, needle) {
  const { dir, file } = dataFile(cases);
  const out = tmp();
  assert.throws(() => build({ out, dataFile: file, log: quiet }), (e) => e.problems.some((p) => p.includes(needle)), `expected a problem mentioning "${needle}"`);
  assert.ok(!existsSync(path.join(out, 'sitemap.xml')) && !existsSync(path.join(out, 'case')), 'a refused build must write nothing');
  rmSync(dir, { recursive: true }); rmSync(out, { recursive: true });
}

test('the build refuses an identity number anywhere in a record', () => {
  failsWith([{ ...base, summary: 'The director, NRIC 850101-14-5678, signed.' }], 'identity number');
  failsWith([{ ...base, plain: 'He gave his I/C 850101145678 to the bank.' }], 'identity number');
  failsWith([{ ...base, keyPoint: 'Passport No. A12345678 was produced.' }], 'identity number');
  assert.deepEqual(identityHits('Case WA-22NCvC-456-07.2025 on 12/03/2026 for RM 1,234,567.89'), []);
});

test('the build refuses two cases with the same page address', () => {
  failsWith([base, { ...base, suit: 'wa 22ncvc 1 01 2026' }], 'same page address');
});

test('the build refuses a bad question or answer, and a question and answer nobody has reviewed', () => {
  failsWith([{ ...base, reviewedBy: 'Niamh', question: 'Whether the claim succeeds', answer: GOOD_A }], 'end with');
  failsWith([{ ...base, reviewedBy: 'Niamh', question: GOOD_Q, answer: 'Appeal dismissed.' }], 'bare outcome');
  failsWith([{ ...base, question: GOOD_Q, answer: GOOD_A }], 'no reviewer');
});

test('a question and answer reviewed on their own (qaReviewedBy) go live, and say who checked them', () => {
  const c = { ...base, question: GOOD_Q, answer: GOOD_A, qaReviewedBy: 'Thomas' };
  const { dir, file } = dataFile([c]);
  const out = tmp();
  build({ out, dataFile: file, log: quiet });
  const html = readFileSync(path.join(out, 'case', Lib.slug(c.suit) + '.html'), 'utf8');
  assert.ok(html.includes('Question and answer checked by Thomas.'));
  assert.ok(html.includes('AI-drafted, pending lawyer verification')); // the summary itself is still unreviewed
  rmSync(dir, { recursive: true }); rmSync(out, { recursive: true });
});

test('the build refuses a judgment link that is not on kehakiman.gov.my', () => {
  failsWith([{ ...base, judgmentUrl: 'https://example.com/judgment.pdf' }], 'kehakiman.gov.my');
  failsWith([{ ...base, judgmentUrl: 'http://ejudgment.kehakiman.gov.my/x' }], 'kehakiman.gov.my');
  failsWith([{ ...base, judgmentUrl: 'https://ejudgment.kehakiman.gov.my/x y' }], 'kehakiman.gov.my');
  failsWith([{ ...base, judgmentUrl: 'https://user:pass@ejudgment.kehakiman.gov.my/x' }], 'kehakiman.gov.my');
});

test('the build refuses the other ways an identity number is written', () => {
  for (const text of ['NRIC 850101 14 5678', 'Kad Pengenalan No. 850101-14-5678', 'his KP 850101145678', 'Passport No. is A12345678', 'pasport H 1234 5678']) {
    failsWith([{ ...base, summary: text }], 'identity number');
  }
});

test('a bench written "A and B" shows "Judges" and names no single judge', () => {
  const c = { ...base, coram: 'Ahmad bin Ali J and Ong Chee Kwan J', reviewedBy: 'Niamh' };
  const html = renderCasePage(c, [c]);
  assert.ok(html.includes('<dt>Judges</dt>'));
  assert.equal(ld(html)[1].about.author, undefined);
});

test('the pages do not claim that only the parties are named', () => {
  const c = { ...base, reviewedBy: 'Niamh' };
  assert.ok(!/only for the parties|name only the parties/i.test(renderCasePage(c, [c])));
});

test('a withheld case has no page and is in neither sitemap.xml nor llms.txt, nor anyone\'s related list', () => {
  const kept = { ...base, suit: 'K-1', title: 'Kept v Case' };
  const withheld = { ...base, suit: 'W-1', title: 'Withheld v Case', withheld: 'a lawyer decided it should not be shown' };
  const { dir, file } = dataFile([kept, withheld, { ...base, suit: 'K-2', title: 'Another v Case' }, { ...base, suit: 'K-3', title: 'Third v Case' }, { ...base, suit: 'K-4', title: 'Fourth v Case' }]);
  const out = tmp();
  build({ out, dataFile: file, log: quiet });
  assert.ok(!existsSync(path.join(out, 'case', 'w-1.html')));
  for (const f of ['sitemap.xml', 'llms.txt', 'case/index.html', 'case/k-1.html']) assert.ok(!/w-1|Withheld v Case/i.test(readFileSync(path.join(out, f), 'utf8')), f);
  rmSync(dir, { recursive: true }); rmSync(out, { recursive: true });
});

test('a stale page is removed: only what the build wrote in case/ is ever deleted', () => {
  const { dir, file } = dataFile([base]);
  const out = tmp();
  build({ out, dataFile: file, log: quiet });
  writeFileSync(path.join(out, 'case', 'old-case.html'), 'stale');
  writeFileSync(path.join(out, 'case', 'notes.txt'), 'not ours');
  build({ out, dataFile: file, log: quiet });
  assert.ok(!existsSync(path.join(out, 'case', 'old-case.html')));
  assert.ok(existsSync(path.join(out, 'case', 'notes.txt')));
  rmSync(dir, { recursive: true }); rmSync(out, { recursive: true });
});

test('sitemap.xml escapes what XML needs escaped and llms.txt keeps its shape', () => {
  const c = { ...base, suit: 'A&B-1', title: 'A & B v C' };
  const { dir, file } = dataFile([c]);
  const out = tmp();
  build({ out, dataFile: file, log: quiet });
  const sitemap = readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
  assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(!/&(?!amp;|lt;|gt;|quot;|apos;)/.test(sitemap), 'a bare & in the sitemap');
  const llms = readFileSync(path.join(out, 'llms.txt'), 'utf8');
  assert.ok(llms.startsWith('# Lawgistics\n\n> '));
  assert.ok(/^## Malaysian Law News: every decision$/m.test(llms));
  rmSync(dir, { recursive: true }); rmSync(out, { recursive: true });
});

/* ------------------------------------------------ the search box markup -- */

test('the home page carries a WebSite SearchAction that points at court-updates.html?q=', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const site = ld(html).find((d) => d['@type'] === 'WebSite');
  assert.ok(site, 'no WebSite block on the home page');
  assert.equal(site.url, 'https://lawgistics.my/');
  const action = site.potentialAction;
  assert.equal(action['@type'], 'SearchAction');
  assert.equal(action.target['@type'], 'EntryPoint');
  assert.equal(action.target.urlTemplate, 'https://lawgistics.my/court-updates.html?q={search_term_string}');
  assert.equal(action['query-input'], 'required name=search_term_string');
});

test('court-updates.html reads ?q= and links every card to its case page through the shared library', () => {
  const html = readFileSync(path.join(ROOT, 'court-updates.html'), 'utf8');
  assert.ok(html.includes('assets/js/case-lib.js'));
  assert.ok(html.includes('new URLSearchParams(location.search).get("q")'));
  assert.ok(html.includes('CaseLib.casePath(c)'));
  assert.ok(html.includes('CaseLib.search(index, qEl.value)'));
  assert.ok(!html.includes('hay.indexOf'), 'the old substring search is still there');
});

test('_redirects serves each case page and hard-blocks the tooling, the drafts queue, the tests, the workflows and the PDF inboxes', () => {
  const rules = readFileSync(path.join(ROOT, '_redirects'), 'utf8').split('\n')
    .map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
  const has = (from, to, status) => rules.some((r) => r[0] === from && r[1] === to && r[2] === status);
  assert.ok(has('/case/:slug', '/case/:slug.html', '200'), 'case pages are served at /case/<slug>');
  assert.ok(has('/case', '/case/index.html', '200'), '/case lists every decision');
  for (const blocked of ['/tools/*', '/tests/*', '/.github/*', '/inbox/*', '/.judgments/*', '/README.md']) {
    assert.ok(has(blocked, '/404.html', '404!'), `${blocked} must be a forced 404`);
  }
});
