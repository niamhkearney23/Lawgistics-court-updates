import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-engine-test-'));
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', DEMO_MODE: '0', MAIL_PROVIDER: 'none',
  ADMIN_EMAIL: 'owner@site.test', ADMIN_PASSWORD: 'a-long-test-password', ADMIN_NAME: 'Test Owner', ANTHROPIC_API_KEY: '',
  LIBRARY_INDEX_URL: 'off', ENGINE_ENABLED: '0',
});

const { openDb, q } = await import('../src/db.js');
const { bootstrapAdmin } = await import('../src/auth.js');
const { config } = await import('../src/config.js');
const repo = await import('../src/repo.js');
const users = await import('../src/users.js');
const engine = await import('../src/engine/index.js');

const NOW = new Date('2026-12-06T01:00:00Z');
const clock = () => new Date(NOW.getTime());
const FCA_HOST = 'www.judgments.fedcourt.gov.au';
const FEED_URL = `https://${FCA_HOST}/rss/fca-judgments`;
const fcaLink = (n) => `https://${FCA_HOST}/judgments/Judgments/fca/single/2026/2026fca${n}`;

let owner;
let editor;

before(() => {
  openDb(path.join(dir, 'engine.db'));
  bootstrapAdmin();
  const row = q.get('SELECT id FROM users WHERE email = ?', 'owner@site.test');
  owner = users.setLawyer(row.id, true, 'Test lawyer account for the engine tests.', users.getUser(row.id)).user;
  editor = users.createUser({ email: 'editor@site.test', name: 'Test Editor', password: 'another-long-password', role: 'editor' }, owner).user;
});
after(() => {
  engine.resetDeps();
  fs.rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  engine.resetDeps();
  for (const t of ['flags', 'sources', 'history', 'revisions', 'social_drafts', 'articles', 'candidates', 'restrictions', 'engine_runs']) q.run(`DELETE FROM ${t}`);
  q.run(`DELETE FROM settings WHERE key LIKE 'engine_%' OR key = 'gate_applied_at'`);
  q.run('DELETE FROM judgment_sources');
  engine.seedSources();
});

/* ---------- fixtures ---------- */

const PARA =
  'The applicant, a retailer of household goods, bought a fleet of delivery vehicles under a written contract with the respondent. ' +
  'The contract contained a warranty that the vehicles were free of any defect for twelve months. Within weeks the brakes failed on several vehicles. ' +
  'The applicant asked for a refund of the price and relied on the consumer guarantee of acceptable quality. The respondent said the vehicles were used ' +
  'for business, so the consumer protections did not apply, and that any defect was caused by poor maintenance. ';

function judgment({ title = 'Example Retail Pty Ltd v Sample Holdings Pty Ltd [2026] FCA 1001', fileNo = 'NSD 123 of 2026', date = '1 December 2026', extraHeader = '' } = {}) {
  return `FEDERAL COURT OF AUSTRALIA\n${title}\nFile number: ${fileNo}\nJudgment of: JUSTICE EXAMPLE\nDate of judgment: ${date}\n${extraHeader}National Practice Area: Commercial and Corporations\n\nREASONS FOR JUDGMENT\n${PARA.repeat(6)}\nThe Court finds that the vehicles were not of acceptable quality. The respondent must refund the price.\n\nORDERS\n1. The respondent pay the applicant the price of the vehicles.\n2. The respondent pay the applicant's costs.`;
}
const judgmentHtml = (opts) => `<!doctype html><html><head><title>Judgment</title><script>var tracking = "R v Smith";</script><style>p{}</style></head><body><nav>Home | Judgments</nav><main>${judgment(opts)
  .split('\n')
  .map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/'/g, '&#8217;')}</p>`)
  .join('')}</main></body></html>`;

const rss = (items) =>
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>FCA judgments</title>${items
    .map((i) => `<item><title><![CDATA[${i.title}]]></title><link>${i.link}</link><pubDate>Tue, 01 Dec 2026 00:00:00 GMT</pubDate><description>${i.desc ?? 'A judgment &amp;amp; its orders.'}</description></item>`)
    .join('')}</channel></rss>`;

/** A fake fetch: routes map an address to a function returning a Response. Every call is recorded. */
function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url: String(url), redirect: init.redirect });
    const h = routes[String(url)];
    if (!h) return new Response('not found', { status: 404 });
    return h(init);
  };
  return { calls, impl };
}
const html = (body) => () => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });

/** A fake AI: answers the triage and drafting schemas, records every call. */
function fakeAi({ draft = {}, triage = {}, fail = null, wait = null } = {}) {
  const calls = [];
  const ai = {
    enabled: true,
    create: async (params, opts) => {
      calls.push({ params, opts });
      if (wait) await wait;
      if (fail) throw fail;
      const isTriage = Boolean(params.output_config?.format?.schema?.properties?.searchable);
      const data = isTriage
        ? { searchable: 4, brand: 3, relatable: 4, reasons: { searchable: 'Vans and refunds.', brand: 'A company.', relatable: 'Many buyers.' }, ...triage }
        : {
            hook: 'Faulty vans, full refund',
            title: 'Retailer wins a refund for faulty delivery vans',
            dek: 'The Federal Court found the vans were not of acceptable quality and ordered a refund.',
            what_happened: 'A retailer bought delivery vans. The brakes failed within weeks.',
            decision: 'The court ordered the seller to refund the price.',
            why_it_matters: 'Buyers of goods for a business may still rely on the guarantee of acceptable quality.',
            limits: 'The decision turns on its own facts.',
            record: 'Finding: The vans were not of acceptable quality.\nOrder: The respondent must refund the price.',
            topic: 'consumers',
            procedural_stage: 'decided_first',
            court_place: 'Sydney',
            ...draft,
          };
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(data) }] };
    },
  };
  return { calls, ai };
}

function allowFca({ ai = true, permission = 'auto_allowed' } = {}) {
  const r = engine.recordPermission('au-fca', { permission, ai_allowed: ai ? 1 : 0, note: 'Recorded for the tests.', enabled: 1 }, owner);
  assert.equal(r.ok, true, JSON.stringify(r.problems));
}
function allowManual({ ai = true, permission = 'auto_allowed' } = {}) {
  const r = engine.recordPermission('manual', { permission, ai_allowed: ai ? 1 : 0, note: 'Recorded for the tests.' }, owner);
  assert.equal(r.ok, true, JSON.stringify(r.problems));
}
const intakeFields = (extra = {}) => ({ edition: 'AU', source_key: 'manual', restriction_notice: 'None shown', file_numbers: 'NSD 123 of 2026', parties: 'Example Retail Pty Ltd and Sample Holdings Pty Ltd', ...extra });
const cand = (id) => q.get('SELECT * FROM candidates WHERE id = ?', id);
const findings = (c) => JSON.parse(c.gate || '[]');
const ruleIds = (c) => findings(c).map((f) => f.rule_id);

/* ---------- the AI schemas (A11) ---------- */

test('every AI schema comes back unchanged from the SDK strict transform', async (t) => {
  let mod;
  try {
    mod = await import('@anthropic-ai/sdk/lib/transform-json-schema');
  } catch {
    mod = null;
  }
  if (!mod || typeof mod.transformJSONSchema !== 'function') {
    t.skip('transformJSONSchema is not exported by the installed SDK');
    return;
  }
  for (const [name, schema] of Object.entries(engine.SCHEMAS)) {
    assert.deepEqual(mod.transformJSONSchema(structuredClone(schema)), schema, `${name} schema changed under the transform`);
  }
  // The drafting schema never asks for the facts the gate checked (A17, A23).
  for (const k of ['case_name', 'case_ref', 'court', 'decision_date']) assert.equal(k in engine.DRAFT_SCHEMA.properties, false);
});

/* ---------- parsing (A8) ---------- */

test('the feed parser reads CDATA, entities and the Atom link attribute; the stripper drops script, style and nav', () => {
  const items = engine.parseFeed(rss([{ title: 'Children&#8217;s Court &amp; Co [2026] FCA 1', link: fcaLink(1) }]));
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Children&#8217;s Court &amp; Co [2026] FCA 1'.replace('&#8217;', "'").replace('&amp;', '&'));
  assert.equal(items[0].description, 'A judgment & its orders.');
  const atom = engine.parseFeed(
    '<feed><entry><title type="html">Smith &amp;amp; Jones</title><link rel="self" href="https://x.test/self"/><link rel="alternate" href="https://www.judgments.fedcourt.gov.au/a?x=1&amp;y=2"/><updated>2026-12-01T00:00:00Z</updated><summary>custody of the&amp;nbsp;children</summary></entry></feed>',
  );
  assert.equal(atom[0].link, 'https://www.judgments.fedcourt.gov.au/a?x=1&y=2');
  assert.equal(atom[0].title, 'Smith & Jones');
  assert.equal(atom[0].description, 'custody of the children');
  const text = engine.htmlToText('<html><head><script>secret()</script></head><body><nav>Menu</nav><style>.a{}</style><p>Children&rsquo;s Court</p><p>s.&nbsp;37AF &eacute;</p></body></html>');
  assert.match(text, /^Children's Court\n+s\. 37AF é$/);
  assert.equal(engine.parseFeed(rss(Array.from({ length: 70 }, (_, i) => ({ title: `T ${i}`, link: fcaLink(i) })))).length, 50);
});

/* ---------- the source registry ---------- */

test('sources are seeded once, and only an owner records a permission, with a note and an https feed', () => {
  const list = engine.listSources();
  assert.deepEqual(list.map((s) => s.key).sort(), ['au-austlii', 'au-fca', 'au-fcfcoa', 'au-hca', 'au-nswcaselaw', 'au-qld', 'manual', 'my-ejudgment', 'my-kehakiman-summaries']);
  for (const s of list) assert.doesNotMatch(s.research_note, /[\u2013\u2014]/);
  const fca = engine.getSource('au-fca');
  assert.deepEqual(fca.hosts, [FCA_HOST]);
  assert.equal(engine.getSource('au-austlii').permission, 'refused');

  assert.equal(engine.recordPermission('au-fca', { permission: 'auto_allowed', ai_allowed: 1, note: 'x' }, editor).forbidden, true);
  assert.equal(engine.recordPermission('au-fca', { permission: 'auto_allowed', ai_allowed: 1, note: '' }, owner).ok, false);
  const http = engine.recordPermission('au-fca', { permission: 'auto_allowed', note: 'x', feed_url: 'http://www.judgments.fedcourt.gov.au/rss' }, owner);
  assert.equal(http.ok, false);
  assert.match(http.problems.join(' '), /https/);
  const refusedAi = engine.recordPermission('au-hca', { permission: 'refused', ai_allowed: 1, note: 'Refused for the test.' }, owner);
  assert.equal(refusedAi.source.ai_allowed, 0);

  // Seeding again never overwrites a recorded permission.
  allowFca();
  engine.seedSources();
  assert.equal(engine.getSource('au-fca').permission, 'auto_allowed');
  assert.equal(engine.getSource('au-fca').enabled, 1);
});

/* ---------- collection and fetch safety (A6, A7) ---------- */

test('a refused source is never fetched, and a refused source cannot be used for intake', async () => {
  const r = engine.recordPermission('au-fca', { permission: 'refused', note: 'Refused for the test.', enabled: 1 }, owner);
  assert.equal(r.ok, true);
  const f = fakeFetch({ [FEED_URL]: () => new Response(rss([{ title: 'A v B [2026] FCA 1', link: fcaLink(1) }]), { status: 200 }) });
  const res = await engine.collectFeeds({ edition: 'AU', fetchImpl: f.impl, now: clock });
  assert.equal(f.calls.length, 0);
  assert.equal(res.collected, 0);
  const intake = engine.intakeManual({ ...intakeFields({ source_key: 'au-austlii' }), text: judgment() }, editor);
  assert.equal(intake.ok, false);
  assert.match(intake.problems.join(' '), /permission/);
});

test('an item linking to another host, or redirected to one, is held by SOURCE and never fetched there', async () => {
  allowFca();
  const austlii = 'https://www.austlii.edu.au/cgi-bin/viewdoc/au/cases/cth/FCA/2026/1002.html';
  const f = fakeFetch({
    [FEED_URL]: () =>
      new Response(rss([
        { title: 'Alpha Pty Ltd v Beta Pty Ltd [2026] FCA 1002', link: austlii },
        { title: 'Gamma Pty Ltd v Delta Pty Ltd [2026] FCA 1003', link: fcaLink(1003) },
      ]), { status: 200 }),
    [fcaLink(1003)]: () => new Response(null, { status: 302, headers: { location: 'https://www.austlii.edu.au/cgi-bin/viewdoc/au/cases/cth/FCA/2026/1003.html' } }),
  });
  const { calls, ai } = fakeAi();
  const run = await engine.runEngine({ edition: 'AU', ai, fetchImpl: f.impl, now: clock });
  assert.equal(run.ok, true, JSON.stringify(run.errors));
  assert.equal(f.calls.some((c) => c.url.includes('austlii')), false, 'AustLII was fetched');
  assert.ok(f.calls.every((c) => c.redirect === 'manual'));
  for (const citation of ['[2026] FCA 1002', '[2026] FCA 1003']) {
    const c = q.get('SELECT * FROM candidates WHERE citation = ?', citation);
    assert.equal(c.status, 'blocked', citation);
    assert.ok(ruleIds(c).includes('SOURCE'), `${citation}: ${ruleIds(c)}`);
    assert.ok(ruleIds(c).includes('NO_TEXT'));
    assert.match(c.fetch_note, /Link refused/);
  }
  assert.equal(calls.length, 0);
  const runRow = q.get('SELECT * FROM engine_runs WHERE id = ?', run.run_id);
  assert.equal(runRow.status, 'finished');
  assert.equal(runRow.collected, 2);
});

test('an http link, an oversized body, a PDF and a timeout each end blocked by NO_TEXT, with no AI call', async () => {
  allowFca();
  const big = () =>
    new Response(
      new ReadableStream({
        start() {
          this.sent = 0;
        },
        pull(controller) {
          if (this.sent >= 11) return controller.close();
          this.sent++;
          controller.enqueue(new Uint8Array(1024 * 1024).fill(97));
        },
      }),
      { status: 200, headers: { 'content-type': 'text/html' } },
    );
  const hang = (init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason ?? new Error('aborted')));
    });
  const f = fakeFetch({
    [FEED_URL]: () =>
      new Response(rss([
        { title: 'Http Pty Ltd v Plain Pty Ltd [2026] FCA 2001', link: `http://${FCA_HOST}/j/2001` },
        { title: 'Big Pty Ltd v Large Pty Ltd [2026] FCA 2002', link: fcaLink(2002) },
        { title: 'Pdf Pty Ltd v Paper Pty Ltd [2026] FCA 2003', link: fcaLink(2003) },
        { title: 'Slow Pty Ltd v Late Pty Ltd [2026] FCA 2004', link: fcaLink(2004) },
      ]), { status: 200 }),
    [fcaLink(2002)]: big,
    [fcaLink(2003)]: () => new Response('%PDF-1.7 ...', { status: 200, headers: { 'content-type': 'application/pdf' } }),
    [fcaLink(2004)]: hang,
  });
  const { calls, ai } = fakeAi();
  const col = await engine.collectFeeds({ edition: 'AU', ai, fetchImpl: f.impl, now: clock, pageTimeoutMs: 50 });
  assert.equal(col.collected, 4, JSON.stringify(col.errors));
  assert.equal(f.calls.some((c) => c.url.startsWith('http://')), false, 'the http link was fetched');
  const expect = {
    '[2026] FCA 2001': /not https/,
    '[2026] FCA 2002': /10 MB/,
    '[2026] FCA 2003': /application\/pdf/,
    '[2026] FCA 2004': /timed out/,
  };
  for (const [citation, note] of Object.entries(expect)) {
    const c = q.get('SELECT * FROM candidates WHERE citation = ?', citation);
    assert.equal(c.status, 'blocked', citation);
    assert.ok(ruleIds(c).includes('NO_TEXT'), `${citation}: ${ruleIds(c)}`);
    assert.match(c.fetch_note, note, citation);
  }
  assert.equal(q.get('SELECT text_status FROM candidates WHERE citation = ?', '[2026] FCA 2002').text_status, 'truncated');
  // A full run afterwards still makes no AI call for any of them.
  await engine.runEngine({ edition: 'AU', ai, fetchImpl: f.impl, now: clock });
  assert.equal(calls.length, 0);
});

test('url-only intake is held by NO_TEXT, nothing is fetched and the AI is never called', () => {
  allowManual();
  allowFca();
  const f = fakeFetch({});
  const { calls, ai } = fakeAi();
  // A Federal Court link is entered under the Federal Court's own source (a link on its site under 'manual' is refused: F12).
  const r = engine.intakeManual(intakeFields({ source_key: 'au-fca', url: fcaLink(3001), citation: '[2026] FCA 3001' }), editor, { ai, fetchImpl: f.impl, now: clock });
  assert.equal(r.ok, true, JSON.stringify(r.problems));
  assert.equal(r.blocked, true);
  assert.equal(r.background, null);
  assert.equal(f.calls.length, 0);
  assert.equal(calls.length, 0);
  const c = cand(r.candidate.id);
  assert.equal(c.text_status, 'none');
  assert.ok(ruleIds(c).includes('NO_TEXT'));
  // The header fields are required.
  const missing = engine.intakeManual({ edition: 'AU', source_key: 'manual', text: judgment() }, editor);
  assert.equal(missing.ok, false);
  assert.equal(missing.problems.length, 3);
});

/* ---------- drafting ---------- */

test('an allowed candidate is drafted: ai_assisted, a draft- address, the case details from the candidate and the ai_draft flag', async () => {
  allowFca();
  const f = fakeFetch({
    [FEED_URL]: () => new Response(rss([{ title: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd [2026] FCA 1001', link: fcaLink(1001) }]), { status: 200 }),
    [fcaLink(1001)]: html(judgmentHtml()),
  });
  const { calls, ai } = fakeAi({ draft: { case_name: 'Invented v Name', court: 'Invented Court' } });
  const run = await engine.runEngine({ edition: 'AU', ai, fetchImpl: f.impl, now: clock });
  assert.equal(run.ok, true, JSON.stringify(run.errors));
  assert.equal(run.counts.drafted, 1);
  const c = q.get('SELECT * FROM candidates WHERE citation = ?', '[2026] FCA 1001');
  assert.equal(c.status, 'drafted');
  assert.equal(c.text_status, 'full');
  assert.match(c.text, /Children|acceptable quality/);
  assert.doesNotMatch(c.text, /tracking|Home \| Judgments/);
  assert.deepEqual(JSON.parse(c.file_numbers), ['NSD 123 of 2026']);
  assert.equal(c.practice_area, 'Commercial and Corporations');
  const a = repo.getArticle(c.article_id);
  assert.equal(a.ai_assisted, 1);
  assert.match(a.slug, /^draft-[0-9a-f]{6}$/);
  assert.equal(a.candidate_id, c.id);
  assert.equal(a.edition, 'AU');
  assert.equal(a.case_name, 'Example Retail Pty Ltd v Sample Holdings Pty Ltd');
  assert.equal(a.case_ref, '[2026] FCA 1001');
  assert.equal(a.court, 'Federal Court of Australia');
  assert.equal(a.decision_date, '2026-12-01');
  assert.equal(a.court_code, 'FCA');
  assert.equal(a.procedural_stage, 'decided_first');
  assert.equal(a.status, 'draft');
  assert.equal(a.author, '');
  assert.equal(a.title, 'Retailer wins a refund for faulty delivery vans');
  const flags = repo.getFlags(a.id);
  assert.ok(flags.some((x) => x.flag_type === 'ai_draft'), 'no ai_draft flag');
  assert.ok(flags.some((x) => x.rule_id === 'cand:FIRST_INSTANCE' && x.auto === 1), 'the candidate finding was not copied');
  assert.equal(flags.some((x) => x.flag_type === 'pending_appeal' && x.auto === 0), false);
  const sources = repo.getSources(a.id);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].title, 'Judgment, [2026] FCA 1001');
  assert.equal(sources[0].source_type, 'judgment');
  assert.equal(sources[0].checked, 0);
  assert.ok(repo.getHistory(a.id).some((h) => /Drafted by the daily engine from https:\/\/www\.judgments\.fedcourt\.gov\.au\/.+\(Federal Court of Australia judgments\)\. Not yet read against the judgment by a person\./.test(h.note)));
  // Triage and drafting each made one call, through the helper's limits.
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.params.model, config.ai.model);
    assert.ok(call.params.max_tokens <= 16000);
    assert.ok(call.opts.timeout <= 90000);
    assert.equal(call.opts.maxRetries, 1);
  }
  const draftCall = calls[1].params;
  assert.match(draftCall.system, /This decision may still be appealed/);
  assert.match(draftCall.system, /Australian English spelling/);
  assert.doesNotMatch(draftCall.system, /independent/i);
  assert.match(draftCall.messages[0].content, /acceptable quality/);
  // Triage sends only the first 10,000 characters.
  assert.ok(calls[0].params.messages[0].content.length < 11_500);
});

test('the AI stage is not used: when it differs from the court, a lawyer-level pending_appeal flag is raised', async () => {
  allowManual();
  const { ai } = fakeAi({ draft: { procedural_stage: 'final' } });
  const r = engine.intakeManual({ ...intakeFields({ citation: '[2026] FCA 1001', case_name: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd' }), text: judgment() }, editor, { ai, now: clock });
  assert.equal(r.drafting, true);
  const d = await r.background;
  assert.equal(d.ok, true, d.error);
  assert.equal(d.article.procedural_stage, 'decided_first');
  const flag = repo.getFlags(d.article.id).find((x) => x.flag_type === 'pending_appeal' && x.auto === 0);
  assert.ok(flag);
  assert.equal(flag.severity, 'lawyer');
});

test('without AI the draft is a skeleton with the warn flag "Needs writing"', async () => {
  allowManual({ ai: false, permission: 'person_only' });
  const { calls, ai } = fakeAi();
  const r = engine.intakeManual({ ...intakeFields({ citation: '[2026] FCA 1001', case_name: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd' }), text: judgment() }, editor, { ai, now: clock });
  const d = await r.background;
  assert.equal(d.ok, true, d.error);
  assert.equal(calls.length, 0);
  assert.equal(d.article.ai_assisted, 0);
  assert.equal(d.article.title, '');
  assert.equal(d.article.case_ref, '[2026] FCA 1001');
  const flag = repo.getFlags(d.article.id).find((x) => x.note === engine.NEEDS_WRITING);
  assert.ok(flag);
  assert.equal(flag.severity, 'warn');
  assert.equal(flag.auto, 0);
});

test('a block finding means no AI call at all', async () => {
  allowManual();
  const { calls, ai } = fakeAi();
  const r = engine.intakeManual({ ...intakeFields({ citation: '[2026] NSWSC 5', case_name: 'R v Example Pty Ltd' }), text: judgment({ title: 'R v Example Pty Ltd [2026] NSWSC 5' }) }, editor, { ai, now: clock });
  assert.equal(r.blocked, true);
  assert.equal(cand(r.candidate.id).status, 'blocked');
  assert.ok(ruleIds(cand(r.candidate.id)).includes('CRIMINAL'));
  await engine.runEngine({ edition: 'AU', ai, fetchImpl: fakeFetch({}).impl, now: clock });
  assert.equal(calls.length, 0);
  assert.equal(cand(r.candidate.id).status, 'blocked');
});

/* ---------- release (A9, A30) ---------- */

async function releasedCriminal(ai) {
  allowManual();
  const r = engine.intakeManual({ ...intakeFields({ citation: '[2026] NSWSC 5', case_name: 'R v Example Pty Ltd' }), text: judgment({ title: 'R v Example Pty Ltd [2026] NSWSC 5' }) }, editor, { ai, now: clock });
  assert.equal(r.blocked, true);
  const id = r.candidate.id;
  const byEditor = engine.releaseCandidate(id, { note: 'x', may_not_publish: 'y' }, editor, { now: NOW });
  assert.equal(byEditor.forbidden, true);
  const noTerms = engine.releaseCandidate(id, { note: 'Civil proceedings against a company.', may_not_publish: '' }, owner, { now: NOW });
  assert.equal(noTerms.ok, false);
  const rel = engine.releaseCandidate(id, { note: 'A regulatory case against a company only.', may_not_publish: 'Jane Witness', instruction: 'Do not name any employee.' }, owner, { now: NOW });
  assert.equal(rel.ok, true, JSON.stringify(rel.problems));
  assert.equal(cand(id).status, 'triaged');
  assert.ok(rel.released_keys.some((k) => k.startsWith('CRIMINAL:')));
  const entry = q.get('SELECT * FROM restrictions WHERE id = ?', rel.restriction_id);
  assert.equal(entry.candidate_id, id);
  assert.equal(entry.case_ref, '[2026] NSWSC 5');
  assert.equal(entry.terms, 'Jane Witness');
  return id;
}

test('a release survives the next run, and its instruction reaches the drafting prompt', async () => {
  const { calls, ai } = fakeAi();
  const id = await releasedCriminal(ai);
  const run = await engine.runEngine({ edition: 'AU', ai, fetchImpl: fakeFetch({}).impl, now: clock });
  assert.equal(run.ok, true, JSON.stringify(run.errors));
  const c = cand(id);
  assert.equal(c.status, 'drafted', c.reason);
  assert.equal(calls.length, 1);
  assert.match(calls[0].params.system, /A lawyer added this instruction: Do not name any employee\./);
  // The release entry checks the draft (REGISTER on the article's own surface), not the judgment.
  const a = repo.getArticle(c.article_id);
  assert.equal(a.case_ref, '[2026] NSWSC 5');
  assert.ok(repo.getFlags(a.id).some((f) => f.rule_id === 'cand:CRIMINAL' && f.severity === 'block'));
});

test('a register entry added after a release blocks drafting, with no AI call', async () => {
  const { calls, ai } = fakeAi();
  const id = await releasedCriminal(ai);
  q.run(
    `INSERT INTO restrictions(edition, case_ref, terms, order_text, source, received_at, added_by, created_at) VALUES('AU', '[2026] NSWSC 5', '', 'Non-publication order over the whole proceeding.', 'Court list', '2026-12-06', 'Test Editor', ?)`,
    NOW.toISOString(),
  );
  const run = await engine.runEngine({ edition: 'AU', ai, fetchImpl: fakeFetch({}).impl, now: clock });
  assert.equal(run.ok, true, JSON.stringify(run.errors));
  assert.equal(calls.length, 0);
  const c = cand(id);
  assert.equal(c.status, 'blocked');
  assert.equal(c.article_id, null);
  assert.ok(ruleIds(c).includes('REGISTER'));
});

/* ---------- AI errors (A11) ---------- */

test('every AI error, including a plain AnthropicError, is recorded in the run and the rules score stands', async () => {
  const sdk = await import('@anthropic-ai/sdk');
  const AnthropicError = sdk.AnthropicError ?? sdk.default.AnthropicError;
  allowFca();
  const f = fakeFetch({
    [FEED_URL]: () => new Response(rss([{ title: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd [2026] FCA 1001', link: fcaLink(1001) }]), { status: 200 }),
    [fcaLink(1001)]: html(judgmentHtml()),
  });
  const { calls, ai } = fakeAi({ fail: new AnthropicError('max_tokens is too large for a non-streaming request') });
  const run = await engine.runEngine({ edition: 'AU', ai, fetchImpl: f.impl, now: clock });
  assert.equal(calls.length, 2);
  const row = q.get('SELECT * FROM engine_runs WHERE id = ?', run.run_id);
  const errors = JSON.parse(row.errors);
  assert.ok(errors.some((e) => /AnthropicError: max_tokens is too large/.test(e) && /Triage/.test(e)), errors.join('\n'));
  assert.ok(errors.some((e) => /Drafting candidate/.test(e)), errors.join('\n'));
  const c = q.get('SELECT * FROM candidates WHERE citation = ?', '[2026] FCA 1001');
  assert.equal(c.status, 'triaged');
  assert.equal(JSON.parse(c.scores).by, 'rules');
  assert.equal(row.drafted, 0);
});

/* ---------- intake (A11) ---------- */

test('intake returns before drafting, and a double submit makes one candidate', async () => {
  allowManual();
  let release;
  const wait = new Promise((r) => {
    release = r;
  });
  const { calls, ai } = fakeAi({ wait });
  engine.setDeps({ ai, now: clock });
  try {
    const input = { ...intakeFields({ citation: '', case_name: '' }), text: judgment() };
    const first = engine.intakeManual(input, editor);
    assert.equal(first.ok, true, JSON.stringify(first.problems));
    assert.equal(first.drafting, true);
    assert.equal(first.candidate.status, 'drafting');
    assert.equal(first.candidate.article_id, null);
    const second = engine.intakeManual(input, editor);
    assert.equal(second.duplicate, true);
    assert.equal(second.candidate.id, first.candidate.id);
    assert.equal(second.background, null);
    assert.equal(q.get('SELECT COUNT(*) AS n FROM candidates').n, 1);
    release();
    const d = await first.background;
    assert.equal(d.ok, true, d.error);
    assert.equal(cand(first.candidate.id).status, 'drafted');
    assert.equal(calls.length, 1);
    assert.equal(q.get('SELECT COUNT(*) AS n FROM articles').n, 1);
  } finally {
    engine.resetDeps();
  }
});

/* ---------- appeals (A34) ---------- */

test('an appeal judgment raises a lawyer-level pending_appeal flag on the article about the decision below', async () => {
  allowManual({ ai: false, permission: 'person_only' });
  const earlier = repo.createArticle({ kind: 'court_update', title: 'The earlier decision', case_ref: '[2026] FCA 900' }, editor, { edition: 'AU' });
  const byFile = repo.createArticle({ kind: 'court_update', title: 'Another earlier decision' }, editor, { edition: 'AU' });
  const linked = engine.runGateOnJudgment(byFile.id, judgment({ title: 'Omega Pty Ltd v Sigma Pty Ltd [2025] FCA 77', fileNo: 'NSD 777 of 2025' }), intakeFields({ citation: '[2025] FCA 77', file_numbers: 'NSD 777 of 2025' }), editor, { now: clock });
  assert.equal(linked.ok, true, JSON.stringify(linked.problems));
  assert.equal(repo.getArticle(byFile.id).candidate_id, linked.candidate.id);
  assert.ok(repo.getFlags(byFile.id).some((f) => f.rule_id.startsWith('cand:')));

  const appealText = judgment({
    title: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd [2026] FCAFC 50',
    fileNo: 'NSD 999 of 2026',
    date: '2 December 2026',
    extraHeader: 'Appeal from: Example Retail Pty Ltd v Sample Holdings Pty Ltd [2026] FCA 900; Omega Pty Ltd v Sigma Pty Ltd, File number NSD 777 of 2025\n',
  });
  const r = engine.intakeManual({ ...intakeFields({ citation: '[2026] FCAFC 50', file_numbers: 'NSD 999 of 2026' }), text: appealText }, editor, { now: clock });
  assert.equal(r.ok, true, JSON.stringify(r.problems));
  if (r.background) await r.background;
  for (const id of [earlier.id, byFile.id]) {
    const flag = repo.getFlags(id).find((f) => f.flag_type === 'pending_appeal' && f.auto === 0);
    assert.ok(flag, `article ${id} has no appeal flag`);
    assert.equal(flag.severity, 'lawyer');
    assert.equal(flag.note, 'An appeal in this case was decided on 2 December 2026: [2026] FCAFC 50');
  }
});

/* ---------- the lock and the schedule (A12) ---------- */

test('of two lock acquisitions only one wins; the lock is given back only with its token, and expires', () => {
  const a = engine.acquireLock('MY', { now: NOW });
  const b = engine.acquireLock('MY', { now: NOW });
  assert.ok(a);
  assert.equal(b, null);
  assert.equal(engine.releaseLock('MY', 'not-the-token'), false);
  assert.equal(engine.lockHeld('MY', NOW), true);
  const later = new Date(NOW.getTime() + engine.LOCK_MS + 1000);
  const c = engine.acquireLock('MY', { now: later });
  assert.ok(c, 'an expired lock was not taken over');
  assert.equal(engine.releaseLock('MY', a.token), false);
  assert.equal(engine.releaseLock('MY', c.token), true);
  assert.ok(engine.acquireLock('MY', { now: NOW }));
});

test('a run while another holds the lock stops at once', async () => {
  const held = engine.acquireLock('AU', { now: NOW });
  const r = await engine.runEngine({ edition: 'AU', now: clock, fetchImpl: fakeFetch({}).impl });
  assert.equal(r.ok, false);
  assert.equal(r.locked, true);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM engine_runs').n, 0);
  engine.releaseLock('AU', held.token);
});

test('dueEditions: 06:59, 07:00 and 07:04; a restart at 09:00 catches up; two ticks on one day', () => {
  const cfg = { editions: ['MY'], runAt: '07:00' };
  // Kuala Lumpur is UTC+8 all year: 07:00 local on 7 December is 23:00 UTC on 6 December.
  assert.deepEqual(engine.dueEditions(new Date('2026-12-06T22:59:00Z'), { MY: '2026-12-06' }, cfg), []);
  assert.deepEqual(engine.dueEditions(new Date('2026-12-06T23:00:00Z'), { MY: '2026-12-06' }, cfg), ['MY']);
  assert.deepEqual(engine.dueEditions(new Date('2026-12-06T23:04:00Z'), { MY: '2026-12-06' }, cfg), ['MY']);
  assert.deepEqual(engine.dueEditions(new Date('2026-12-07T01:00:00Z'), { MY: '2026-12-06' }, cfg), ['MY'], 'a restart at 09:00 does not catch up');
  assert.deepEqual(engine.dueEditions(new Date('2026-12-06T23:05:00Z'), { MY: '2026-12-07' }, cfg), [], 'a second tick on the same day runs again');
  assert.deepEqual(engine.dueEditions(new Date('2026-12-07T15:59:00Z'), { MY: '2026-12-07' }, cfg), []);
  assert.deepEqual(engine.dueEditions(new Date('2026-12-06T23:00:00Z'), {}, { editions: ['MY'], runAt: '7:00' }), [], 'a malformed time runs');
});

test('dueEditions on the Sydney daylight saving change days', () => {
  const cfg = { editions: ['AU'], runAt: '07:00' };
  // 4 October 2026: clocks go forward at 02:00 to 03:00 (UTC+11), so 07:00 is 20:00 UTC on 3 October.
  assert.deepEqual(engine.dueEditions(new Date('2026-10-03T19:59:00Z'), { AU: '2026-10-03' }, cfg), []);
  assert.deepEqual(engine.dueEditions(new Date('2026-10-03T20:00:00Z'), { AU: '2026-10-03' }, cfg), ['AU']);
  assert.equal(engine.localDate(new Date('2026-10-03T20:00:00Z'), 'AU'), '2026-10-04');
  // The day before, still UTC+10: 07:00 is 21:00 UTC on 2 October.
  assert.deepEqual(engine.dueEditions(new Date('2026-10-02T20:30:00Z'), { AU: '2026-10-02' }, cfg), []);
  assert.deepEqual(engine.dueEditions(new Date('2026-10-02T21:00:00Z'), { AU: '2026-10-02' }, cfg), ['AU']);
  // 4 April 2027: clocks go back at 03:00 to 02:00 (UTC+10), so 07:00 is 21:00 UTC on 3 April.
  assert.deepEqual(engine.dueEditions(new Date('2027-04-03T20:30:00Z'), { AU: '2027-04-03' }, cfg), []);
  assert.deepEqual(engine.dueEditions(new Date('2027-04-03T21:00:00Z'), { AU: '2027-04-03' }, cfg), ['AU']);
  assert.deepEqual(engine.dueEditions(new Date('2027-04-03T21:05:00Z'), { AU: '2027-04-04' }, cfg), []);
  // Both editions: each on its own clock.
  assert.deepEqual(engine.dueEditions(new Date('2026-12-06T23:00:00Z'), { MY: '2026-12-06', AU: '2026-12-07' }, { editions: ['MY', 'AU'], runAt: '07:00' }), ['MY']);
});

test('the timer runs nothing until the gate is applied, then once a day, recording the date at the start', async () => {
  const cfg = { enabled: true, editions: ['AU'], runAt: '07:00' };
  const f = fakeFetch({});
  const at = new Date('2026-12-06T21:00:00Z'); // 08:00 in Sydney on 7 December
  const t0 = await engine.engineTick({ now: at, cfg, fetchImpl: f.impl });
  assert.equal(t0.ran.length, 0);
  assert.match(t0.reason, /not been applied/);
  repo.setSetting(repo.GATE_APPLIED_SETTING, NOW.toISOString());
  assert.equal((await engine.engineTick({ now: at, cfg: { ...cfg, enabled: false }, fetchImpl: f.impl })).ran.length, 0);
  const t1 = await engine.engineTick({ now: at, cfg, fetchImpl: f.impl });
  assert.equal(t1.ran.length, 1);
  assert.equal(t1.ran[0].ok, true, JSON.stringify(t1.ran[0]));
  assert.equal(repo.getSetting(engine.lastRunKey('AU')), '2026-12-07');
  const t2 = await engine.engineTick({ now: new Date(at.getTime() + 5 * 60_000), cfg, fetchImpl: f.impl });
  assert.equal(t2.ran.length, 0);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM engine_runs').n, 1);
});

/* ---------- recovery and storage (A12, A19) ---------- */

test('boot recovery marks old open runs interrupted and puts drafting candidates back to triaged', () => {
  const old = new Date(NOW.getTime() - 45 * 60_000).toISOString();
  q.run(`INSERT INTO engine_runs(edition, trigger, status, started_at) VALUES('MY', 'schedule', 'running', ?)`, old);
  q.run(`INSERT INTO candidates(edition, source_key, status, created_at, updated_at) VALUES('MY', 'manual', 'drafting', ?, ?)`, old, old);
  const r = engine.recoverInterrupted({ now: NOW });
  assert.deepEqual(r, { runs: 1, candidates: 1 });
  assert.equal(q.get('SELECT status FROM engine_runs').status, 'interrupted');
  assert.equal(q.get('SELECT status FROM candidates').status, 'triaged');
});

test('list queries leave the text out, and old rejected text is cleared but its hash kept', () => {
  allowManual({ ai: false, permission: 'person_only' });
  const r = engine.intakeManual({ ...intakeFields(), text: judgment() }, editor, { now: clock });
  assert.equal(r.ok, true);
  assert.equal('text' in engine.listCandidates({ edition: 'AU' })[0], false);
  q.run(`UPDATE candidates SET status = 'rejected', updated_at = ? WHERE id = ?`, new Date(NOW.getTime() - 31 * 86_400_000).toISOString(), r.candidate.id);
  assert.equal(engine.clearOldText({ now: NOW }), 1);
  const c = cand(r.candidate.id);
  assert.equal(c.text, '');
  assert.ok(c.text_hash);
  assert.ok(c.text_cleared_at);
});

test('the gate reads the whole text before the storage cap, and keeps what it found there', () => {
  allowManual({ ai: false, permission: 'person_only' });
  const long = `${judgment()}\n${'The parties agreed facts about the delivery vans. '.repeat(9000)}\nThere is a non-publication order under section 37AF of the Federal Court of Australia Act 1976 over the name of the witness.`;
  assert.ok(long.length > engine.STORE_CAP);
  const r = engine.intakeManual({ ...intakeFields(), text: long }, editor, { now: clock });
  const c = cand(r.candidate.id);
  assert.equal(c.text_length, long.length);
  assert.ok(c.text.length <= engine.STORE_CAP);
  const ids = ruleIds(c);
  assert.ok(ids.some((x) => /SUPPRESSION/.test(x)), ids.join(','));
  // Gating again from the stored copy keeps the finding.
  const again = engine.gateCandidate(c.id, { now: NOW });
  assert.ok(again.findings.some((f) => /SUPPRESSION/.test(f.rule_id)));
});

/* ---------- review findings: what may reach the AI (F10, F11, F12, F15, F22) ---------- */

/** A register entry written straight into the table (the register module itself is tested in registers.test.js). */
function registerEntry({ edition = 'AU', case_ref = '', terms = '', order_text = '' } = {}) {
  return Number(q.run(
    `INSERT INTO restrictions(edition, case_ref, terms, order_text, source, received_at, added_by, created_at) VALUES(?, ?, ?, ?, 'Court list', '2026-12-05', 'Test Editor', ?)`,
    edition, case_ref, terms, order_text, NOW.toISOString(),
  ).lastInsertRowid);
}
/** Everything one fake AI call was given: the system prompt and the messages. */
const sentText = (call) => `${call.params.system ?? ''}\n${JSON.stringify(call.params.messages ?? [])}`;

/** Draft a candidate: from intake's background when drafting started, else after a lawyer's release. */
async function draftedFrom(r, ai, mayNotPublish = 'Nothing further') {
  if (r.background) return r.background;
  const rel = engine.releaseCandidate(r.candidate.id, { note: 'Checked by a lawyer for the tests.', may_not_publish: mayNotPublish }, owner, { now: NOW });
  assert.equal(rel.ok, true, JSON.stringify(rel.problems));
  const s = engine.startDraft(r.candidate.id, editor, { ai, now: clock });
  assert.equal(s.ok, true, JSON.stringify(s.problems));
  return s.background;
}

test('F10: a register entry never puts its names or order text into the drafting prompt', async () => {
  allowManual();
  const { calls, ai } = fakeAi();
  // (a) Only one word of a restricted name appears in an unrelated judgment. The entry has no order text.
  registerEntry({ terms: 'Jane Smithson' });
  const title = 'Smithson Transport Pty Ltd v Sample Holdings Pty Ltd [2026] FCA 1001';
  const r = engine.intakeManual(
    { ...intakeFields({ citation: '[2026] FCA 1001', case_name: 'Smithson Transport Pty Ltd v Sample Holdings Pty Ltd', parties: 'Smithson Transport Pty Ltd and Sample Holdings Pty Ltd' }), text: judgment({ title }) },
    editor, { ai, now: clock },
  );
  assert.equal(r.ok, true, JSON.stringify(r.problems));
  assert.ok(findings(cand(r.candidate.id)).some((f) => f.rule_id === 'REGISTER'), 'the register entry is found');
  const d = await draftedFrom(r, ai);
  assert.equal(d.ok, true, d.error);
  assert.equal(calls.length, 1);
  assert.equal(sentText(calls[0]).includes('Jane Smithson'), false, 'the restricted name went to the AI');
  assert.equal(sentText(calls[0]).includes(engine.REGISTER_AI_INSTRUCTION), true, 'the general instruction is given instead');

  // (b) The order behind a judgment's pseudonyms: held, released by a lawyer, then drafted.
  const order = 'Non-publication order: the applicant Jane Smithson and her daughter Amy Smithson, referred to in the judgment as AB and CD.';
  registerEntry({ case_ref: '[2026] FCA 1002', order_text: order });
  const r2 = engine.intakeManual(
    { ...intakeFields({ citation: '[2026] FCA 1002', case_name: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd' }), text: judgment({ title: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd [2026] FCA 1002' }) },
    editor, { ai, now: clock },
  );
  assert.equal(r2.ok, true, JSON.stringify(r2.problems));
  assert.equal(r2.blocked, true, 'the citation matches the order');
  const d2 = await draftedFrom(r2, ai, 'The names of the applicant and her daughter');
  assert.equal(d2.ok, true, d2.error);
  assert.equal(calls.length, 2);
  for (const secret of ['Jane Smithson', 'Amy Smithson', 'Non-publication order: the applicant']) {
    assert.equal(sentText(calls[1]).includes(secret), false, `"${secret}" went to the AI`);
  }
  assert.ok(sentText(calls[1]).includes(engine.REGISTER_AI_INSTRUCTION));
});

test('F11: a release covers only the findings the lawyer was shown; a register entry added since is not covered', async () => {
  allowManual();
  const { calls, ai } = fakeAi();
  const text = `${judgment()}\n\nA non-publication order under section 37AF of the Federal Court of Australia Act 1976 covers the name of one witness. The witness Peter Example gave evidence about the vans.`;
  const r = engine.intakeManual({ ...intakeFields({ citation: '[2026] FCA 1001', case_name: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd' }), text }, editor, { ai, now: clock });
  assert.equal(r.blocked, true);
  const id = r.candidate.id;
  const shownKeys = findings(cand(id)).filter((f) => f.severity === 'block').map(engine.findingKey);
  assert.ok(shownKeys.length);
  // After the page was shown, someone adds a register entry naming the witness. The stored findings do not have it.
  registerEntry({ terms: 'Peter Example', order_text: 'Suppression order over the name of the witness.' });
  assert.equal(ruleIds(cand(id)).includes('REGISTER'), false);

  const input = { note: 'The order covers one witness only.', may_not_publish: 'The witness' };
  const rel = engine.releaseCandidate(id, input, owner, { now: NOW });
  assert.equal(rel.ok, false, 'the release covered a finding the lawyer never saw');
  assert.match(rel.problems.join(' '), /found something new/);
  assert.equal(cand(id).status, 'blocked');
  assert.ok(ruleIds(cand(id)).includes('REGISTER'), 'the page now shows the new finding');
  // The keys of the page as it was first shown are refused too.
  assert.equal(engine.releaseCandidate(id, { ...input, seen_keys: shownKeys }, owner, { now: NOW }).ok, false);
  await engine.runEngine({ edition: 'AU', ai, fetchImpl: fakeFetch({}).impl, now: clock });
  assert.equal(calls.length, 0);
  assert.equal(cand(id).status, 'blocked');

  // Once the lawyer has been shown it, a release covers it.
  const again = engine.releaseCandidate(id, input, owner, { now: NOW });
  assert.equal(again.ok, true, JSON.stringify(again.problems));
  assert.ok(again.released_keys.some((k) => k.startsWith('REGISTER:')));
});

test('F12: intake refuses a link on a refused or another source\'s site, and the gate holds one that got in, with no AI call', async () => {
  allowFca();
  allowManual();
  const { calls, ai } = fakeAi();
  const austlii = 'https://www.austlii.edu.au/cgi-bin/viewdoc/au/cases/cth/FCA/2026/1001.html';
  const fields = (extra) => ({ ...intakeFields({ citation: '[2026] FCA 1001', case_name: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd', ...extra }), text: judgment() });
  for (const source_key of ['au-fca', 'manual']) {
    const r = engine.intakeManual(fields({ source_key, url: austlii }), editor, { ai, now: clock });
    assert.equal(r.ok, false, `${source_key}: an AustLII link was accepted`);
    assert.match(r.problems.join(' '), /AustLII/);
  }
  // The Federal Court's own site, entered as a copy held by an editor: it belongs to another source.
  const r2 = engine.intakeManual(fields({ source_key: 'manual', url: fcaLink(1001) }), editor, { ai, now: clock });
  assert.equal(r2.ok, false);
  assert.match(r2.problems.join(' '), /Federal Court of Australia judgments/);
  // A site no source has recorded, under a source whose own hosts are recorded.
  const r3 = engine.intakeManual(fields({ source_key: 'au-fca', url: 'https://judgments.example.test/2026/1001' }), editor, { ai, now: clock });
  assert.equal(r3.ok, false);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM candidates').n, 0);
  assert.equal(calls.length, 0);

  // A candidate a person entered before the check: SOURCE holds it, and drafting never starts.
  const t = NOW.toISOString();
  const body = judgment({ title: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd [2026] FCA 1002' });
  const id = Number(q.run(
    `INSERT INTO candidates(edition, source_key, url, citation, case_name, court, text, text_status, text_length, status, created_by, created_at, updated_at)
     VALUES('AU', 'au-fca', ?, '[2026] FCA 1002', 'Example Retail Pty Ltd v Sample Holdings Pty Ltd', 'Federal Court of Australia', ?, 'full', ?, 'triaged', 'Test Editor', ?, ?)`,
    austlii, body, body.length, t, t,
  ).lastInsertRowid);
  const g = engine.gateCandidate(id, { now: NOW });
  assert.ok(g.unreleased.some((f) => f.rule_id === 'SOURCE'), 'SOURCE did not hold the AustLII link');
  assert.equal(cand(id).status, 'blocked');
  assert.equal(engine.startDraft(id, editor, { ai, now: clock }).ok, false);
  assert.equal(calls.length, 0);

  // Under its own source, on its own site, the same judgment is accepted.
  const ok = engine.intakeManual(fields({ source_key: 'au-fca', url: fcaLink(1001) }), editor, { ai, now: clock });
  assert.equal(ok.ok, true, JSON.stringify(ok.problems));
  assert.equal(ruleIds(cand(ok.candidate.id)).includes('SOURCE'), false);
  if (ok.background) await ok.background;
});

test('F15: a candidate released from NO_TEXT is scored by the rules only and drafted as a skeleton, with no AI call', async () => {
  allowFca();
  const link = fcaLink(1005);
  const f = fakeFetch({
    [FEED_URL]: () => new Response(rss([{ title: 'Tenant v Landlord Pty Ltd [2026] FCA 1005', link, desc: 'Summary: the tenant sued the landlord over a rental deposit.' }]), { status: 200 }),
    [link]: () => new Response('%PDF-1.7 binary', { status: 200, headers: { 'content-type': 'application/pdf' } }),
  });
  await engine.collectFeeds({ edition: 'AU', fetchImpl: f.impl, now: clock });
  const c0 = q.get('SELECT * FROM candidates WHERE citation = ?', '[2026] FCA 1005');
  assert.ok(c0);
  assert.equal(c0.status, 'blocked');
  assert.ok(ruleIds(c0).includes('NO_TEXT'));
  const rel = engine.releaseCandidate(c0.id, { note: 'Write it up from the judgment by hand.', may_not_publish: 'Nothing further' }, owner, { now: NOW });
  assert.equal(rel.ok, true, JSON.stringify(rel.problems));
  const { calls, ai } = fakeAi();
  const run = await engine.runEngine({ edition: 'AU', ai, fetchImpl: f.impl, now: clock });
  assert.equal(run.ok, true, JSON.stringify(run.errors));
  assert.equal(calls.length, 0, 'the feed summary of a released NO_TEXT candidate went to the AI');
  const c = cand(c0.id);
  assert.equal(engine.storedScores(c).by, 'rules');
  assert.equal(await engine.scoreAi(c, { ai, now: clock }).then((x) => x.ok), false, 'scoreAi refuses it too');
  assert.equal(calls.length, 0);
});

test('F22: after a release, every finding copied to the article is for a lawyer; an editor cannot resolve a former warn', async () => {
  allowManual();
  const { ai } = fakeAi();
  const r = engine.intakeManual(
    { ...intakeFields({ citation: '[2026] FCA 1001', case_name: 'Example Retail Pty Ltd v Sample Holdings Pty Ltd', restriction_notice: 'A non-publication order under section 37AF covers the name of one witness.' }), text: judgment() },
    editor, { ai, now: clock },
  );
  assert.equal(r.blocked, true);
  const warns = findings(cand(r.candidate.id)).filter((f) => f.severity === 'warn');
  assert.ok(warns.length, 'the candidate has warn findings');
  const d = await draftedFrom(r, ai, 'The witness');
  assert.equal(d.ok, true, d.error);
  const flags = repo.getFlags(d.article.id);
  for (const w of warns) {
    const flag = flags.find((x) => x.rule_id === `cand:${w.rule_id}` && x.cond_key === w.cond_key);
    assert.ok(flag, `cand:${w.rule_id} was not copied`);
    assert.equal(flag.severity, 'lawyer', `cand:${w.rule_id} stayed ${flag.severity}`);
    const res = repo.resolveFlag(d.article.id, flag.id, 'Looked at it.', editor, { now: NOW });
    assert.equal(res.ok, false);
    assert.equal(res.forbidden, true);
  }
});
