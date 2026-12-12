import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/*
 * The public site under the legal gate: the AI-assisted label on the page and in the RSS item, the case name
 * the public may see (A23), the stage note by edition (A34), retired addresses (410, DECISIONS 9), and
 * nothing of another edition on any public route, the sitemap or the feed (A39).
 */

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-public-'));
const libraryFixture = path.join(dir, 'library-index.json');
fs.writeFileSync(libraryFixture, JSON.stringify([
  { t: 'Example Holdings Sdn Bhd v Sample Bhd', h: 'Library entry headline for the test', c: 'High Court, Shah Alam', d: '1 November 2099', p: '2099-11-20', o: 'Claim dismissed', a: ['Contract'], u: '/court-updates/2099-11-20/example-v-sample/' },
]));
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', DEMO_MODE: '0', MAIL_PROVIDER: 'none', SITE_EDITION: 'MY',
  ADMIN_EMAIL: 'owner@site.test', ADMIN_PASSWORD: 'a-long-test-password', ADMIN_NAME: 'Test Owner', ANTHROPIC_API_KEY: '',
  LIBRARY_URL: 'https://library.test/court-updates/', LIBRARY_INDEX_FILE: libraryFixture,
});

const { openDb, q } = await import('../src/db.js');
const { config } = await import('../src/config.js');
const { esc } = await import('../src/html.js');
const { bootstrapAdmin } = await import('../src/auth.js');
const { createApp } = await import('../src/app.js');
const { refreshLibrary } = await import('../src/library.js');
const users = await import('../src/users.js');
const repo = await import('../src/repo.js');
const view = await import('../src/views/public.js');

let server;
let base;
let owner;
let lawyer;
let editor;

before(async () => {
  openDb(path.join(dir, 'test.db'));
  bootstrapAdmin();
  owner = users.getUser(q.get('SELECT id FROM users WHERE email = ?', 'owner@site.test').id);
  lawyer = users.createUser({ email: 'lawyer@site.test', name: 'Test Lawyer', password: 'a-long-test-password', role: 'editor' }, owner).user;
  assert.equal(users.changeOwnPassword(lawyer.id, { current: 'a-long-test-password', next: 'the-lawyers-own-password', repeat: 'the-lawyers-own-password' }).ok, true); // review F21: lawyer status counts once they choose their own password
  lawyer = users.setLawyer(lawyer.id, true, 'Test account for the public site tests.', owner).user;
  editor = users.createUser({ email: 'editor@site.test', name: 'Test Editor', password: 'a-long-test-password', role: 'editor' }, owner).user;
  await refreshLibrary();
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function get(p) {
  const res = await fetch(base + p, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (test browser)' } });
  return { status: res.status, text: await res.text(), headers: res.headers };
}

/** The label as it appears in HTML and XML: the apostrophe is escaped. */
const LABEL = esc(view.AI_LABEL);

/** A court update with every field filled and its judgment read. Two organisations, so no private person is named. */
function courtUpdate(fields = {}, options = {}) {
  const a = repo.createArticle(
    {
      kind: 'court_update', topic: 'business', title: 'Court rules on a supply contract', dek: 'A supplier was paid late.',
      author: 'Test Reporter', court: 'High Court', court_place: 'Kuala Lumpur', case_name: 'Example Holdings Sdn Bhd v Sample Bhd',
      case_ref: '[2099] MLJU 1', decision_date: '2099-01-10', procedural_stage: 'decided_first',
      what_happened: 'A supplier said an invoice was paid late.', decision: 'The court ordered the buyer to pay interest.',
      record: 'Allegation: The supplier said the invoice was paid late.\nOrder: The buyer was ordered to pay interest.',
      why_it_matters: 'Late payment terms are common.', limits: 'The decision turns on its own contract.',
      ...fields,
    },
    editor,
    options,
  );
  repo.addSource(a.id, { title: 'Judgment', source_type: 'judgment', url: 'https://judgments.test/1' }, editor);
  repo.setSourceChecked(a.id, repo.getSources(a.id)[0].id, true, editor);
  return repo.getArticle(a.id);
}

const openFlags = (id) => repo.getFlags(id).filter((f) => !f.resolved);
function resolveAll(id) {
  for (const f of openFlags(id)) assert.equal(repo.resolveFlag(id, f.id, 'Read and checked by a lawyer.', lawyer).ok, true, `resolve ${f.rule_id || f.flag_type}`);
}
/** Each move re-runs the gate, which may raise a check; a lawyer resolves it and the move is tried again. */
function move(id, to, input, actor) {
  let r;
  for (let i = 0; i < 4; i++) {
    resolveAll(id);
    r = repo.transitionArticle(id, to, input, actor);
    if (r.ok) return r;
  }
  assert.fail(`${to}: ${(r.problems || []).join(' ')}`);
}
function publish(id) {
  move(id, 'source_checked', {}, editor);
  move(id, 'reviewed', { note: 'Read against the judgment.' }, editor);
  move(id, 'published', { approve: true }, owner);
  const a = repo.getArticle(id);
  assert.equal(a.status, 'published');
  return a;
}
/** An article of another edition made live in the database itself, as if brought over in a copied database. */
function forceLive(id) {
  const t = new Date().toISOString();
  q.run("UPDATE articles SET status = 'published', published_at = ?, approved_by = 'Test Owner', approved_at = ? WHERE id = ?", t, t, id);
  return repo.getArticle(id);
}
/** The RSS item that links to this slug. */
function feedItem(xml, slug) {
  return xml.split('<item>').slice(1).find((x) => x.includes(`/${slug}</link>`)) || '';
}

let aiArticle;
let plainArticle;

test('an AI-assisted article carries the label in the case file and in its RSS item; other articles do not', async () => {
  aiArticle = publish(courtUpdate({ title: 'Court orders a buyer to pay interest on a late invoice' }, { ai_assisted: true }).id);
  plainArticle = publish(courtUpdate({ title: 'Court refuses to set aside a supply award', case_ref: '[2099] MLJU 2' }).id);
  assert.equal(aiArticle.ai_assisted, 1);
  assert.equal(plainArticle.ai_assisted, 0);

  const page = await get(`/explained/${aiArticle.slug}`);
  assert.equal(page.status, 200);
  const casefile = page.text.slice(page.text.indexOf('<div class="casefile">'), page.text.indexOf('<nav class="toc"'));
  assert.ok(casefile.includes(LABEL), 'the label is in the case file panel, word for word');
  assert.equal(page.text.split(LABEL).length - 1, 1, 'once on the page');
  assert.doesNotMatch(page.text, /creativeWorkStatus/, 'the JSON-LD is left alone');

  const other = await get(`/explained/${plainArticle.slug}`);
  assert.equal(other.status, 200);
  assert.doesNotMatch(other.text, /AI-assisted summary/);

  const feed = (await get('/feed.xml')).text;
  const aiItem = feedItem(feed, aiArticle.slug);
  const plainItem = feedItem(feed, plainArticle.slug);
  assert.ok(aiItem && plainItem, 'both articles are in the feed');
  assert.ok(aiItem.includes(`<description>${esc('A supplier was paid late.')} ${LABEL}</description>`), 'the label ends the description');
  assert.doesNotMatch(plainItem, /AI-assisted/);

  // The same line on an explainer drafted with AI (view only: the engine drafts court updates).
  const explainer = view.articlePage({
    article: { id: 0, kind: 'explainer', slug: 'x', title: 'Q', dek: 'D', topic: 'work', ai_assisted: 1, status: 'draft' },
    sources: [], revisions: [], related: [], preview: 'Preview', flags: [],
  }).s;
  assert.ok(explainer.includes(LABEL));
});

test('the About page keeps its promise, says how AI-assisted summaries are labelled, and never claims independence', async () => {
  const about = (await get('/about')).text;
  assert.match(about, /A named person approves every article<\/strong> after its sources have been checked/);
  assert.ok(about.includes(`<strong>AI-assisted summaries are labelled.</strong> When a first draft was written with AI from the court's published judgment, the article says so.`));
  for (const p of ['/', '/about', '/for-lawyers', '/explained', '/newsletter', `/explained/${aiArticle.slug}`, '/feed.xml']) {
    assert.doesNotMatch((await get(p)).text, /independen/i, p);
  }
});

test('the case file shows no case name when it is blank, only the neutral citation (A23)', async () => {
  const blank = publish(courtUpdate({ title: 'Court decides a claim on a hidden name', case_name: '', case_ref: '[2099] MLJU 3' }).id);
  const page = (await get(`/explained/${blank.slug}`)).text;
  assert.doesNotMatch(page, /<dt>Case<\/dt>/);
  assert.match(page, /<dt>Reference<\/dt><dd>\[2099\] MLJU 3<\/dd>/);

  // An organisation case name is shown as before.
  const named = (await get(`/explained/${plainArticle.slug}`)).text;
  assert.match(named, /<dt>Case<\/dt><dd><i>Example Holdings Sdn Bhd v Sample Bhd<\/i><\/dd>/);
});

test('a case name is left out of the case file while the article has a child, family or private-person check, even resolved', async () => {
  const a = courtUpdate({ title: 'Court rules on a school fees contract', case_ref: '[2099] MLJU 4' });
  assert.equal(repo.addFlag(a.id, 'child', 'A child is described in the judgment.', lawyer, { severity: 'lawyer' }).ok, true);
  const live = publish(a.id);
  assert.equal(live.case_name, 'Example Holdings Sdn Bhd v Sample Bhd', 'the stored name is kept for the editors');
  assert.ok(repo.getFlags(a.id).some((f) => f.flag_type === 'child' && f.resolved));
  const page = (await get(`/explained/${live.slug}`)).text;
  assert.doesNotMatch(page, /<dt>Case<\/dt>/);
  assert.doesNotMatch(page, /Example Holdings Sdn Bhd v Sample Bhd/);
  assert.match(page, /\[2099\] MLJU 4/);

  // In the view: flags that cannot be read leave the name out; a pseudonym or a private person does too.
  const art = { id: 0, kind: 'court_update', case_name: 'Tan Ah Kow v Example Sdn Bhd' };
  assert.equal(view.publicCaseName(art, null), '');
  assert.equal(view.publicCaseName(art, [{ rule_id: 'PRIVATE_PARTY', flag_type: 'private_names', resolved: 1 }]), '');
  assert.equal(view.publicCaseName(art, [{ rule_id: 'cand:PSEUDONYM', flag_type: 'private_names', resolved: 1 }]), '');
  assert.equal(view.publicCaseName(art, [{ rule_id: '', flag_type: 'family_matter', resolved: 0 }]), '');
  assert.equal(view.publicCaseName(art, [{ rule_id: 'FIRST_INSTANCE', flag_type: 'pending_appeal', resolved: 1 }]), art.case_name);
  assert.equal(view.publicCaseName({ ...art, case_name: '' }, []), '');
});

test('the stage note depends on the edition (A34)', async () => {
  const final = publish(courtUpdate({ title: 'Highest court settles a supply dispute', court: 'Federal Court', court_place: 'Putrajaya', procedural_stage: 'final', case_ref: '[2099] MLJU 5' }).id);
  const page = (await get(`/explained/${final.slug}`)).text;
  assert.match(page, /Decided by the Federal Court, the highest court in Malaysia\./);
  assert.doesNotMatch(page, /High Court of Australia/);

  // An Australian article seen in a preview on this site names the High Court of Australia.
  const preview = view.articlePage({
    article: { ...final, id: 0, edition: 'AU', court: 'High Court of Australia', court_place: 'Canberra' },
    sources: [], revisions: [], related: [], preview: 'Preview', flags: [],
  }).s;
  assert.match(preview, /Decided by the High Court of Australia, the highest court in Australia\./);
  assert.doesNotMatch(preview, /highest court in Malaysia/);
});

test('a retired address answers 410 with noindex and a short removed page (DECISIONS 9)', async () => {
  const a = publish(courtUpdate({ title: 'Court rules on a warehouse lease', case_ref: '[2099] MLJU 6' }).id);
  const old = a.slug;
  assert.equal((await get(`/explained/${old}`)).status, 200);
  assert.equal(repo.takeDown(a.id, editor, 'A complaint is being checked.').ok, true);
  const moved = repo.reslugArticle(a.id, lawyer, { slug: 'court-rules-on-a-lease' });
  assert.equal(moved.ok, true, (moved.problems || []).join(' '));
  assert.ok(repo.slugGone(old));

  for (const p of [`/explained/${old}`, `/can-they-do-that/${old}`]) {
    const res = await get(p);
    assert.equal(res.status, 410, p);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex');
    assert.match(res.text, /This page has been removed\./);
    assert.match(res.text, /<meta name="robots" content="noindex, nofollow">/);
    assert.doesNotMatch(res.text, /warehouse lease/, 'the removed page says nothing about what was there');
  }
  const redirect = await get(`/court-updates/${old}`);
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.get('location'), `/explained/${old}`);

  assert.equal((await get('/explained/court-rules-on-a-lease')).status, 404, 'the new address is not live until it is published again');
  assert.equal((await get('/explained/no-such-article')).status, 404, 'an address never used is still a 404');
  for (const p of ['/sitemap.xml', '/feed.xml', '/', '/explained']) assert.ok(!(await get(p)).text.includes(old), p);
});

test('an Australian article never appears on a Malaysian site, on any public route, the sitemap or the feed (A39)', async () => {
  const au = courtUpdate(
    { title: 'Federal Court rules on an Australian freight contract', topic: 'consumers', court: 'Federal Court of Australia', court_place: 'Sydney', case_ref: '[2099] FCA 1', procedural_stage: 'final' },
    { edition: 'AU' },
  );
  assert.equal(au.edition, 'AU');
  // The workflow refuses to publish it here, so it is made live in the database, as from a copied database.
  const live = forceLive(au.id);
  q.run('INSERT INTO revisions(article_id, kind, note, created_by, created_at) VALUES(?,?,?,?,?)', au.id, 'correction', 'Australian freight correction note.', 'Test Editor', new Date().toISOString());

  const leaks = (text) => text.includes(live.slug) || text.includes('Australian freight');
  const checks = [
    ['/', 200], ['/explained', 200], ['/topics/business', 200], ['/corrections', 200], ['/sitemap.xml', 200], ['/feed.xml', 200],
    [`/explained/${plainArticle.slug}`, 200], ['/for-lawyers', 200],
  ];
  for (const [p, status] of checks) {
    const res = await get(p);
    assert.equal(res.status, status, p);
    assert.ok(!leaks(res.text), `nothing of the AU edition on ${p}`);
  }
  assert.equal((await get(`/explained/${live.slug}`)).status, 404, 'its own address is not served');
  assert.equal((await get('/topics/consumers')).status, 404, 'a topic only the AU article has stays hidden');
  // The Court Edit (the Malaysian case library) is shown on this Malaysian site.
  assert.match((await get('/court-edit')).text, /Library entry headline for the test/);

  // On an Australian site the opposite holds, and the Malaysian case library is not shown at all.
  const was = config.siteEdition;
  config.siteEdition = 'AU';
  try {
    const page = await get(`/explained/${live.slug}`);
    assert.equal(page.status, 200);
    assert.match(page.text, /Decided by the High Court of Australia, the highest court in Australia\./);
    assert.equal((await get(`/explained/${plainArticle.slug}`)).status, 404);
    for (const p of ['/', '/explained', '/sitemap.xml', '/feed.xml', '/corrections', '/for-lawyers', `/explained/${live.slug}`]) {
      const t = (await get(p)).text;
      assert.ok(!t.includes(plainArticle.slug) && !t.includes(aiArticle.slug), `no MY article on ${p} of an AU site`);
      assert.ok(!t.includes('Library entry headline for the test'), `no Court Edit entry on ${p}`);
      assert.ok(!t.includes('href="/court-edit"'), `no Court Edit link on ${p}`);
    }
    assert.equal((await get('/court-edit')).status, 404);
    assert.ok(!(await get('/sitemap.xml')).text.includes('/court-edit'));
  } finally {
    config.siteEdition = was;
  }
  assert.equal((await get('/court-edit')).status, 200, 'back on the Malaysian site');
});
