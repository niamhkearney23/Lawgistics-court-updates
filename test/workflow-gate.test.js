import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/*
 * The legal gate wired into the article workflow: sticky flags, lawyer-only resolution, takedowns inside the
 * transaction, re-raising after a lawyer's clearance, the scheduler, the first application, editions, slugs.
 */

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-wfgate-'));
const libraryFixture = path.join(dir, 'library-index.json');
fs.writeFileSync(libraryFixture, '[]');
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', DEMO_MODE: '0', MAIL_PROVIDER: 'none', SITE_EDITION: 'MY',
  ADMIN_EMAIL: 'owner@site.test', ADMIN_PASSWORD: 'a-long-test-password', ADMIN_NAME: 'Test Owner', ANTHROPIC_API_KEY: '',
  LIBRARY_URL: 'https://library.test/court-updates/', LIBRARY_INDEX_FILE: libraryFixture,
});

const { openDb, q, inTx } = await import('../src/db.js');
const { bootstrapAdmin } = await import('../src/auth.js');
const users = await import('../src/users.js');
const repo = await import('../src/repo.js');
const { requiredAutoFlags } = await import('../src/workflow.js');
const { rulesHash } = await import('../src/gate/index.js');
const engine = await import('../src/engine/index.js');

/** The test clock. The gate and the flag timestamps use it; history lines use the real clock. */
const T = new Date('2026-12-06T02:00:00Z');
const hours = (n) => new Date(T.getTime() + n * 3600 * 1000);
let owner;
let lawyer;
let editor;

before(() => {
  openDb(path.join(dir, 'test.db'));
  bootstrapAdmin();
  owner = users.getUser(q.get('SELECT id FROM users WHERE email = ?', 'owner@site.test').id);
  lawyer = users.createUser({ email: 'lawyer@site.test', name: 'Test Lawyer', password: 'a-long-test-password', role: 'editor' }, owner).user;
  assert.equal(users.changeOwnPassword(lawyer.id, { current: 'a-long-test-password', next: 'the-lawyers-own-password', repeat: 'the-lawyers-own-password' }).ok, true); // review F21: lawyer status counts once they choose their own password
  lawyer = users.setLawyer(lawyer.id, true, 'Test account: practising certificate seen.', owner).user;
  editor = users.createUser({ email: 'editor@site.test', name: 'Test Editor', password: 'a-long-test-password', role: 'editor' }, owner).user;
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

/** An explainer with every field filled and its source read, so it can move through the workflow. */
function explainer(fields = {}, options = {}) {
  const a = repo.createArticle(
    {
      kind: 'explainer', title: 'Can a landlord keep a deposit?', dek: 'Sometimes.', what_happened: 'A tenant moved out.',
      decision: 'A landlord may keep only what the lease allows.', why_it_matters: 'Deposits are often disputed.',
      limits: 'Each lease differs.', author: 'R', topic: 'consumers', ...fields,
    },
    editor,
    { now: T, ...options },
  );
  repo.addSource(a.id, { title: 'Contracts Act 1950', source_type: 'legislation', url: 'https://law.test/act' }, editor, { now: T });
  repo.setSourceChecked(a.id, repo.getSources(a.id)[0].id, true, editor, { now: T });
  return repo.getArticle(a.id);
}
const openFlags = (id) => repo.getFlags(id).filter((f) => !f.resolved);
function resolveAll(id, note = 'Read and checked by a lawyer.') {
  for (const f of openFlags(id)) assert.equal(repo.resolveFlag(id, f.id, note, lawyer, { now: T }).ok, true, `resolve ${f.rule_id || f.flag_type}`);
}
function toReviewed(id) {
  assert.equal(repo.transitionArticle(id, 'source_checked', {}, editor, { now: T }).ok, true);
  resolveAll(id);
  const r = repo.transitionArticle(id, 'reviewed', { note: 'Reviewed against the sources.' }, editor, { now: T });
  assert.equal(r.ok, true, (r.problems || []).join(' '));
}
function publish(id) {
  toReviewed(id);
  const r = repo.transitionArticle(id, 'published', { approve: true }, owner, { now: T });
  assert.equal(r.ok, true, (r.problems || []).join(' '));
  return repo.getArticle(id);
}
function schedule(id, at = hours(1)) {
  toReviewed(id);
  const r = repo.transitionArticle(id, 'scheduled', { approve: true, scheduledFor: at.toISOString(), now: T }, owner, { now: T });
  assert.equal(r.ok, true, (r.problems || []).join(' '));
}
function addRestriction(terms, edition = 'MY', fields = {}) {
  const t = T.toISOString();
  const cols = { edition, terms, order_text: 'Not to be published.', received_at: t, created_at: t, added_by: 'Test Lawyer', ...fields };
  return Number(q.run(`INSERT INTO restrictions(${Object.keys(cols).join(',')}) VALUES(${Object.keys(cols).map(() => '?').join(',')})`, ...Object.values(cols)).lastInsertRowid);
}
const removeRestriction = (id) => q.run('UPDATE restrictions SET removed_at = ? WHERE id = ?', T.toISOString(), id);
const historyOf = (id, action) => repo.getHistory(id).filter((h) => h.action === action);

test('before the gate is applied to existing articles, nothing re-gates live articles (DECISIONS 8, A1)', () => {
  const a = publish(explainer({ title: 'Can a developer keep a booking fee?', what_happened: 'A buyer paid Kampung Baru Holdings a booking fee.' }).id);
  assert.equal(a.status, 'published');
  const rid = addRestriction('Kampung Baru Holdings');

  for (const r of [repo.regateLive('MY', { now: T }), repo.regateAllLive({ now: T }), repo.bootGateCheck({ now: T })]) assert.equal(r.ran, false);
  assert.equal(repo.getArticle(a.id).status, 'published', 'still live');
  assert.equal(repo.getSetting(repo.GATE_APPLIED_SETTING), '');

  // The dry run lists what applying would do, and writes nothing.
  const flagsBefore = q.all('SELECT * FROM flags ORDER BY id');
  const settingsBefore = q.all('SELECT * FROM settings ORDER BY key');
  const report = repo.gateReport({ now: T });
  const row = report.articles.find((x) => x.id === a.id);
  assert.equal(row.wouldComeDown, true);
  assert.ok(row.wouldRaise.some((f) => f.rule_id === 'REGISTER' && f.severity === 'block'));
  assert.ok(report.comeDown.some((x) => x.id === a.id));
  assert.equal(report.rulesHash, rulesHash());
  assert.deepEqual(q.all('SELECT * FROM flags ORDER BY id'), flagsBefore);
  assert.deepEqual(q.all('SELECT * FROM settings ORDER BY key'), settingsBefore);

  // Only an owner applies it; a lawyer who is not an owner cannot.
  assert.equal(repo.applyGateToExisting(editor, { now: T }).forbidden, true);
  assert.equal(repo.applyGateToExisting(lawyer, { now: T }).forbidden, true);
  assert.equal(repo.applyGateToExisting('Test Editor', { now: T }).forbidden, true);
  const applied = repo.applyGateToExisting(owner, { now: T });
  assert.equal(applied.ok, true);
  assert.deepEqual(applied.takenDown, [a.id]);
  assert.equal(repo.getSetting(repo.GATE_APPLIED_SETTING), T.toISOString());
  assert.equal(repo.getSetting(repo.RULES_HASH_SETTING), rulesHash());
  assert.equal(repo.getArticle(a.id).status, 'reviewed');
  assert.match(historyOf(a.id, 'taken down')[0].note, /^Taken down by the legal gate: /);

  // Applying again never moves the date forward.
  repo.applyGateToExisting(owner, { now: hours(48) });
  assert.equal(repo.getSetting(repo.GATE_APPLIED_SETTING), T.toISOString());

  // From now on the boot check re-gates live articles when the rules change, and only then.
  assert.equal(repo.bootGateCheck({ now: T }).ran, false);
  repo.setSetting(repo.RULES_HASH_SETTING, 'an older rule set');
  const boot = repo.bootGateCheck({ now: T });
  assert.equal(boot.ran, true);
  assert.equal(repo.getSetting(repo.RULES_HASH_SETTING), rulesHash());
  removeRestriction(rid);
});

test('a sticky flag survives rewording, and only a lawyer can resolve it (A15, A21)', () => {
  const a = explainer({ title: 'Who keeps the family home?', decision: 'The court gave the mother custody of the children.', dek: 'Call 012-345 6789 for help.' });
  const family = openFlags(a.id).find((f) => f.rule_id === 'FAMILY');
  assert.equal(family.severity, 'block');
  assert.ok(openFlags(a.id).some((f) => f.rule_id === 'PII_DRAFT'));

  const res = repo.updateArticle(a.id, { decision: 'The court decided where the two boys would live.', dek: 'Sometimes.' }, editor, { now: T });
  assert.equal(res.ok, true);
  const kept = repo.getFlags(a.id).find((f) => f.id === family.id);
  assert.equal(kept.resolved, 0, 'still open');
  assert.ok(kept.cleared_at, 'marked as no longer detected');
  assert.match(kept.note, /No longer detected in the text; a lawyer confirms\./);
  assert.equal(repo.getFlags(a.id).some((f) => f.rule_id === 'PII_DRAFT'), false, 'a non-sticky finding goes with its words');

  // Review is refused while it is open.
  assert.equal(repo.transitionArticle(a.id, 'source_checked', {}, editor, { now: T }).ok, true);
  assert.ok(repo.transitionArticle(a.id, 'reviewed', { note: 'ok' }, editor, { now: T }).problems.some((p) => /Unresolved check/.test(p)));

  // An editor, an owner who is not a lawyer, and a name that is no account are all refused.
  for (const who of [editor, owner, 'Test Editor', 'Nobody']) {
    const r = repo.resolveFlag(a.id, family.id, 'Wording error: no family proceedings.', who, { now: T });
    assert.equal(r.ok, false);
    assert.equal(r.forbidden, true);
  }
  assert.equal(repo.getFlags(a.id).find((f) => f.id === family.id).resolved, 0);
  // A role on the object passed in is not trusted: the account is read again.
  assert.equal(repo.resolveFlag(a.id, family.id, 'x', { ...editor, is_lawyer: 1 }, { now: T }).forbidden, true);

  const ok = repo.resolveFlag(a.id, family.id, 'Wording error: no family proceedings.', lawyer, { now: T });
  assert.equal(ok.ok, true);
  const done = repo.getFlags(a.id).find((f) => f.id === family.id);
  assert.equal(done.resolved_by, 'Test Lawyer');
  assert.equal(done.resolved_by_user_id, lawyer.id);
  assert.equal(repo.storedSurfaceHash(done.resolved_surface_hash).h.length, 16);
  assert.equal(repo.resolveFlag(a.id, family.id, 'again', lawyer).ok, false, 'a resolved check cannot be resolved twice');

  // A lawyer whose account is deactivated is no longer a lawyer.
  const other = openFlags(a.id)[0];
  users.setActive(lawyer.id, false, owner);
  assert.equal(repo.resolveFlag(a.id, other.id, 'Checked.', lawyer).forbidden, true);
  lawyer = users.setActive(lawyer.id, true, owner).user;
});

test('a complaint flag raised by hand survives an edit and needs a lawyer (A5, A37)', () => {
  const a = publish(explainer({ title: 'Can a gym keep a membership fee?' }).id);
  const raised = repo.addFlag(a.id, 'complaint', 'A letter says the article is wrong.', editor, { severity: 'warn', now: T });
  assert.equal(raised.ok, true);
  assert.equal(raised.severity, 'lawyer', 'raised to the floor for its type');
  assert.equal(raised.takenDown, true);
  assert.equal(repo.getArticle(a.id).status, 'reviewed');
  assert.equal(historyOf(a.id, 'taken down').length, 1);

  const edit = repo.updateArticle(a.id, { dek: 'Sometimes, if the contract says so.' }, editor, { now: T });
  assert.equal(edit.ok, true);
  const f = repo.getFlags(a.id).find((x) => x.id === raised.flag_id);
  assert.equal(f.auto, 0);
  assert.equal(f.resolved, 0, 'the edit did not remove it');
  assert.equal(repo.resolveFlag(a.id, f.id, 'Answered.', editor).forbidden, true);
  assert.equal(repo.resolveFlag(a.id, f.id, 'Letter answered; no change needed.', lawyer).ok, true);

  // A missing or unknown severity is lawyer level; a type whose floor is warn may be warn when chosen.
  assert.equal(repo.addFlag(a.id, 'other', 'n', editor).severity, 'lawyer');
  assert.equal(repo.addFlag(a.id, 'other', 'n', editor, { severity: 'bogus' }).severity, 'lawyer');
  assert.equal(repo.addFlag(a.id, 'other', 'n', editor, { severity: 'warn' }).severity, 'warn');
  assert.equal(repo.addFlag(a.id, 'reporting_restriction', 'n', editor, { severity: 'warn' }).severity, 'lawyer');
});

test('a correction that adds a block finding takes the live article down in the same transaction, and the edit is kept (A4)', () => {
  const a = publish(explainer({ title: 'Can a seller keep a booking fee?' }).id);
  q.run(`INSERT INTO social_drafts(article_id, lang, format, content, review_status, reviewed_by, reviewed_at, updated_at) VALUES(?, 'en', 'caption', 'A caption.', 'reviewed', 'Test Editor', ?, ?)`, a.id, T.toISOString(), T.toISOString());

  const res = repo.updateArticle(a.id, { decision: 'The court made a suppression order over the names.' }, editor, { revisionKind: 'correction', revisionNote: 'We added the order the court made.', now: T });
  assert.equal(res.ok, true);
  assert.equal(res.takenDown, true);
  assert.equal(inTx(), false);
  const after = repo.getArticle(a.id);
  assert.equal(after.status, 'reviewed');
  assert.equal(after.approved_by, null);
  assert.equal(after.decision, 'The court made a suppression order over the names.', 'the edit is kept');
  assert.equal(repo.getRevisions(a.id).length, 1, 'and so is its note');
  assert.ok(openFlags(a.id).some((f) => f.rule_id === 'SUPPRESSION' && f.severity === 'block'));
  const down = historyOf(a.id, 'taken down');
  assert.equal(down.length, 1);
  assert.equal(down[0].actor, repo.GATE_ACTOR);
  assert.match(down[0].note, /^Taken down by the legal gate: .*Triggered by Test Editor\.$/);
  assert.equal(repo.publicArticleBySlug('explainer', a.slug), undefined, 'no longer public');
  assert.equal(repo.getSocialDraft(a.id, 'en', 'caption').review_status, 'unreviewed');

  // A correction note is gated before it is saved: one that names a party is refused and nothing is saved.
  const b = publish(explainer({ title: 'Can a buyer get a deposit back?' }, { party_terms: ['Tan Ah Kow'] }).id);
  const refused = repo.updateArticle(b.id, { dek: 'Sometimes, if the seller agrees.' }, editor, { revisionKind: 'correction', revisionNote: 'We removed the name of the buyer, Tan Ah Kow.', now: T });
  assert.equal(refused.ok, false);
  assert.match(refused.problems[0], /^The correction or update note cannot be saved as written\./);
  assert.equal(repo.getArticle(b.id).dek, 'Sometimes.');
  assert.equal(repo.getRevisions(b.id).length, 0);
  assert.equal(repo.getArticle(b.id).status, 'published');
});

test('a flag a lawyer cleared is raised again when the public text changes (A24)', () => {
  const a = publish(explainer({ title: 'Who keeps the children after a divorce?', decision: 'The court gave the mother custody of the children.' }).id);
  assert.ok(repo.getFlags(a.id).some((f) => f.rule_id === 'FAMILY' && f.resolved && f.resolved_by_user_id === lawyer.id));
  assert.deepEqual(repo.syncAutoFlags(a.id, { now: T }).inserted, [], 'nothing changed, nothing raised');

  const res = repo.updateArticle(
    a.id,
    { decision: 'The court gave the mother custody of the children. The student is in Year 9 at a Subang Jaya school.' },
    editor,
    { revisionKind: 'update', revisionNote: 'Added the school year.', now: T },
  );
  assert.equal(res.ok, true);
  assert.equal(res.takenDown, true);
  const again = openFlags(a.id).filter((f) => f.rule_id === 'FAMILY');
  assert.equal(again.length, 1);
  assert.equal(again[0].severity, 'block');
  assert.match(again[0].cond_key, /~[0-9a-f]{16}$/);
  assert.match(again[0].note, /^Changed since a lawyer cleared it on 6 December 2026: The decision, Correction or update note\. /);
  assert.equal(repo.getArticle(a.id).status, 'reviewed');

  // A lawyer clears it again and it can go back up with a fresh approval.
  resolveAll(a.id);
  assert.equal(repo.transitionArticle(a.id, 'published', { approve: true }, owner, { now: T }).ok, true);

  // A warn flag keeps today's behaviour: an editor's resolution stands after later edits.
  const b = explainer({ title: 'Can a seller insult a buyer?', dek: 'The man was a fraudster.' });
  assert.equal(openFlags(b.id).filter((f) => f.rule_id === 'GUILT_WORDS').length, 1);
  const guilt = openFlags(b.id).find((f) => f.rule_id === 'GUILT_WORDS');
  assert.equal(guilt.severity, 'warn');
  assert.equal(repo.resolveFlag(b.id, guilt.id, 'Quoted from the finding.', editor).ok, true);
  repo.updateArticle(b.id, { why_it_matters: 'Words like these can be defamatory.' }, editor, { now: T });
  assert.equal(repo.getFlags(b.id).filter((f) => f.rule_id === 'GUILT_WORDS').length, 1);
  assert.equal(openFlags(b.id).filter((f) => f.rule_id === 'GUILT_WORDS').length, 0);
});

test('publishDue re-gates each due article and moves a newly flagged one to reviewed, once (A16)', () => {
  const a = explainer({ title: 'Can a club change its fees?' });
  schedule(a.id);
  // A deploy brings a rule that finds something the gate passed before; simulated by text written straight to the database.
  q.run(`UPDATE articles SET dek = 'The owner was a fraudster.' WHERE id = ?`, a.id);
  assert.deepEqual(repo.publishDue(hours(2)), { published: 0, skipped: 1 });
  const after = repo.getArticle(a.id);
  assert.equal(after.status, 'reviewed');
  assert.equal(after.approved_by, null);
  assert.equal(after.scheduled_for, null);
  const lines = repo.getHistory(a.id).filter((h) => /^Not published at the scheduled time: /.test(h.note));
  assert.equal(lines.length, 1);
  assert.deepEqual(repo.publishDue(hours(3)), { published: 0, skipped: 0 }, 'it is not tried again');
  assert.equal(repo.getHistory(a.id).filter((h) => /^Not published at the scheduled time: /.test(h.note)).length, 1);

  // A block finding at publication time takes it down instead.
  const b = explainer({ title: 'Can a tutor keep a deposit?', what_happened: 'A parent paid Zanthor Learning Centre a deposit.' });
  schedule(b.id);
  const rid = addRestriction('Zanthor Learning Centre');
  assert.deepEqual(repo.publishDue(hours(2)), { published: 0, skipped: 1 });
  assert.equal(repo.getArticle(b.id).status, 'reviewed');
  assert.equal(historyOf(b.id, 'taken down').length, 1);
  removeRestriction(rid);

  // One with nothing new is published on its earlier approval.
  const c = explainer({ title: 'Can a shop refuse a refund?' });
  schedule(c.id);
  assert.deepEqual(repo.publishDue(hours(2)), { published: 1, skipped: 0 });
  assert.equal(repo.getArticle(c.id).status, 'published');
  assert.equal(repo.getArticle(c.id).approved_by, 'Test Owner');

  // Another edition's scheduled article is never published here.
  const d = explainer({ title: 'Can a landlord in Sydney keep a bond?' }, { edition: 'AU' });
  q.run(`UPDATE articles SET status = 'scheduled', scheduled_for = ?, approved_by = 'Test Owner', approved_at = ? WHERE id = ?`, hours(1).toISOString(), T.toISOString(), d.id);
  assert.deepEqual(repo.publishDue(hours(2)), { published: 0, skipped: 0 });
  assert.equal(repo.getArticle(d.id).status, 'scheduled');
  q.run(`UPDATE articles SET status = 'reviewed', scheduled_for = NULL WHERE id = ?`, d.id);
});

test('a person publishing a scheduled article is refused when the gate takes it down first (A4)', () => {
  const a = explainer({ title: 'Can a school keep a fee?', what_happened: 'A parent paid Quorvex Academy a fee.' });
  schedule(a.id);
  const rid = addRestriction('Quorvex Academy');
  const r = repo.transitionArticle(a.id, 'published', {}, owner, { now: T });
  assert.equal(r.ok, false);
  assert.equal(r.takenDown, true);
  assert.match(r.problems[0], /^Taken down by the legal gate: /);
  assert.equal(repo.getArticle(a.id).status, 'reviewed');
  removeRestriction(rid);
});

test('the backfill gives pre-gate automatic flags their keys once, and resolved ones stay resolved (A3)', () => {
  q.run('DELETE FROM settings WHERE key = ?', repo.AUTO_FLAG_KEYS_SETTING);
  const t = T.toISOString();
  const id = Number(
    q.run(
      `INSERT INTO articles(slug, kind, status, title, court, procedural_stage, created_at, updated_at, edition) VALUES('a-legacy-story', 'court_update', 'draft', 'A legacy story', 'High Court', 'appeal_pending', ?, ?, 'MY')`,
      t, t,
    ).lastInsertRowid,
  );
  q.run(`INSERT INTO sources(article_id, url, title, source_type, checked, created_at) VALUES(?, 'https://news.test/a', 'News report', 'secondary_news', 1, ?)`, id, t);
  const legacy = (type, resolved, condKey = '') =>
    Number(
      q.run(
        `INSERT INTO flags(article_id, flag_type, note, auto, resolved, resolution_note, resolved_by, resolved_at, created_at, cond_key) VALUES(?, ?, 'Legacy note.', 1, ?, ?, ?, ?, ?, ?)`,
        id, type, resolved, resolved ? 'Checked.' : '', resolved ? 'Test Editor' : null, resolved ? t : null, t, condKey,
      ).lastInsertRowid,
    );
  const resolvedId = legacy('ongoing_proceedings', 1);
  const openId = legacy('secondary_only', 0);
  const dupId = legacy('secondary_only', 1, 'legacy-dup');

  // The dry run already counts the resolved row as covering its condition, and writes nothing.
  const row = repo.gateReport({ now: T }).articles.find((x) => x.id === id);
  assert.equal(row.wouldRaise.some((f) => f.flag_type === 'ongoing_proceedings' || f.flag_type === 'secondary_only'), false);
  assert.equal(q.get('SELECT rule_id FROM flags WHERE id = ?', resolvedId).rule_id, '');

  repo.syncAutoFlags(id, { now: T });
  const want = Object.fromEntries(requiredAutoFlags(repo.getArticle(id), repo.getSources(id)).map((w) => [w.flag_type, w]));
  const r1 = q.get('SELECT * FROM flags WHERE id = ?', resolvedId);
  assert.equal(r1.rule_id, 'WORKFLOW_OPEN_STAGE');
  assert.equal(r1.cond_key, want.ongoing_proceedings.cond_key);
  assert.equal(r1.resolved, 1, 'still resolved');
  assert.equal(openFlags(id).filter((f) => f.flag_type === 'ongoing_proceedings').length, 0, 'no new open copy beside it');
  const r2 = q.get('SELECT * FROM flags WHERE id = ?', openId);
  assert.equal(r2.rule_id, 'WORKFLOW_SECONDARY');
  assert.equal(r2.cond_key, want.secondary_only.cond_key);
  assert.equal(openFlags(id).filter((f) => f.flag_type === 'secondary_only').length, 1, 'the open one stays, once');
  const r3 = q.get('SELECT * FROM flags WHERE id = ?', dupId);
  assert.equal(r3.rule_id, 'WORKFLOW_SECONDARY');
  assert.match(r3.cond_key, /^legacy-/);
  assert.equal(r3.resolved, 1);
  assert.ok(repo.getSetting(repo.AUTO_FLAG_KEYS_SETTING));
  assert.equal(repo.backfillAutoFlagKeys({ now: T }).ran, false, 'it runs once');
});

test('an article of another edition is invisible to every public query, and cannot be published here (A39)', async () => {
  const before = repo.editionNumber();
  const au = explainer({ title: 'Can a landlord in Perth keep a bond?', topic: 'family' }, { edition: 'AU' });
  assert.equal(au.edition, 'AU');
  toReviewed(au.id);
  const refused = repo.transitionArticle(au.id, 'published', { approve: true }, owner, { now: T });
  assert.equal(refused.ok, false);
  assert.match(refused.problems[0], /AU edition\. This site publishes MY stories only\./);

  // Made live by hand, as in a copied database: still not shown anywhere.
  q.run(`UPDATE articles SET status = 'published', published_at = ? WHERE id = ?`, T.toISOString(), au.id);
  q.run(`INSERT INTO revisions(article_id, kind, note, created_by, created_at) VALUES(?, 'correction', 'An Australian correction note.', 'Test Editor', ?)`, au.id, T.toISOString());
  assert.equal(repo.publicArticles({ limit: 200 }).some((x) => x.id === au.id), false);
  assert.equal(repo.publicArticles({ kind: 'explainer', limit: 200 }).some((x) => x.id === au.id), false);
  assert.equal(repo.publicArticles({ topic: 'family' }).length, 0);
  assert.equal(repo.publicArticleBySlug('explainer', au.slug), undefined);
  assert.equal(repo.populatedTopics().includes('family'), false);
  assert.equal('family' in repo.topicCounts(), false);
  assert.equal(repo.publicRevisions().some((r) => r.article_id === au.id), false);
  assert.equal(repo.editionNumber(), before);
  // This edition's live articles are still shown.
  assert.ok(repo.publicArticles({ limit: 200 }).length > 0);
  assert.ok(repo.populatedTopics().includes('consumers'));

  const { createApp } = await import('../src/app.js');
  const server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (p) => {
    const res = await fetch(base + p, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (test browser)' } });
    return { status: res.status, text: await res.text() };
  };
  try {
    assert.equal((await get(`/can-they-do-that/${au.slug}`)).status, 404);
    for (const p of ['/', '/sitemap.xml', '/feed.xml', '/corrections', '/can-they-do-that']) {
      const page = await get(p);
      assert.doesNotMatch(page.text, new RegExp(au.slug), p);
      assert.doesNotMatch(page.text, /Perth|An Australian correction note/, p);
    }
    assert.equal((await get('/topics/family')).status, 404);
  } finally {
    server.close();
  }
  q.run(`UPDATE articles SET status = 'reviewed' WHERE id = ?`, au.id);
});

test('SOURCE reads only articles linked to a candidate, whose address starts as a placeholder (A1, A17, A23)', () => {
  const t = T.toISOString();
  const source = (key, permission) =>
    q.run(`INSERT INTO judgment_sources(key, edition, name, kind, permission, created_at, updated_at) VALUES(?, 'MY', ?, 'manual', ?, ?, ?)`, key, `Test source ${key}`, permission, t, t);
  source('test-person', 'person_only');
  source('test-unrecorded', 'not_recorded');
  const text = 'The plaintiff company claimed the price of goods delivered. '.repeat(60);
  const candidate = (sourceKey, citation) =>
    Number(
      q.run(
        `INSERT INTO candidates(edition, source_key, citation, case_name, court, decision_date, text, text_status, text_length, created_at, updated_at) VALUES('MY', ?, ?, 'Alpha Trading Sdn Bhd v Beta Supplies Sdn Bhd', 'High Court', '2026-11-02', ?, 'full', ?, ?, ?)`,
        sourceKey, citation, text, text.length, t, t,
      ).lastInsertRowid,
    );
  const fields = {
    kind: 'court_update', title: 'Supplier wins the price of goods it delivered', dek: 'A sale of goods claim.', what_happened: 'Goods were delivered and not paid for.',
    decision: 'The court ordered payment.', why_it_matters: 'It shows how price claims are proved.', limits: 'An appeal may follow.',
    record: 'Order: The buyer was ordered to pay.', author: 'R', topic: 'business', court: 'High Court', procedural_stage: 'decided_first', decision_date: '2026-11-02',
  };
  const ok = repo.createArticle(fields, editor, { candidate_id: candidate('test-person', 'WA-22NCC-1-01/2026'), ai_assisted: true, now: T });
  assert.match(ok.slug, /^draft-[0-9a-f]{6}$/);
  assert.equal(repo.getFlags(ok.id).some((f) => f.rule_id === 'SOURCE' || f.rule_id === 'NO_JUDGMENT_GATE'), false);
  assert.ok(repo.getFlags(ok.id).some((f) => f.rule_id === 'AI_DRAFT'));

  const held = repo.createArticle({ ...fields, title: 'Another supplier wins' }, editor, { candidate_id: candidate('test-unrecorded', 'WA-22NCC-2-01/2026'), now: T });
  assert.ok(openFlags(held.id).some((f) => f.rule_id === 'SOURCE' && f.severity === 'block'));
  // A hand-written article has no source row to check, and SOURCE never fires on it.
  const hand = explainer({ title: 'Can a supplier charge interest?' });
  assert.equal(repo.getFlags(hand.id).some((f) => f.rule_id === 'SOURCE'), false);

  // At its first publication the placeholder address is replaced by the headline's.
  repo.addSource(ok.id, { title: 'Judgment, WA-22NCC-1-01/2026', source_type: 'judgment', url: 'https://law.test/j1' }, editor, { now: T });
  repo.setSourceChecked(ok.id, repo.getSources(ok.id)[0].id, true, editor, { now: T });
  const live = publish(ok.id);
  assert.equal(live.slug, 'supplier-wins-the-price-of-goods-it-delivered');
  assert.equal(historyOf(ok.id, 'address set').length, 1);
});

test('a lawyer can give a taken-down article a new address; the old one is retired for good (A28, DECISIONS 9)', () => {
  const a = publish(
    explainer({ title: 'Who keeps the car after a divorce?', decision: 'The court gave the mother custody of the children.' }, { party_terms: ['Tan Ah Kow'] }).id,
  );
  const old = a.slug;
  assert.ok(repo.getFlags(a.id).some((f) => f.rule_id === 'FAMILY' && f.resolved && f.resolved_by_user_id === lawyer.id));
  assert.equal(repo.reslugArticle(a.id, lawyer, { slug: 'car-loan-rules' }).ok, false, 'only after it is taken down');

  // Any signed-in user can take an article down, with a reason, which leaves a check behind.
  assert.equal(repo.takeDown(a.id, editor, '').ok, false);
  const down = repo.takeDown(a.id, editor, 'A reader says the facts are wrong.', { now: T });
  assert.equal(down.ok, true);
  assert.equal(down.article.status, 'reviewed');
  assert.ok(openFlags(a.id).some((f) => f.auto === 0 && f.severity === 'warn' && /A reader says the facts are wrong\./.test(f.note)));
  assert.equal(repo.takeDown(a.id, editor, 'Again.').ok, false, 'it is already down');

  assert.equal(repo.reslugArticle(a.id, editor, { slug: 'car-loan-rules' }).forbidden, true);
  const named = repo.reslugArticle(a.id, lawyer, { slug: 'tan-ah-kow-car-loan' });
  assert.equal(named.ok, false);
  assert.match(named.problems[0], /^The new address cannot be used\./);
  assert.equal(repo.reslugArticle(a.id, lawyer, { slug: old }).ok, false, 'the same address');

  const moved = repo.reslugArticle(a.id, lawyer, { slug: 'car-loan-rules', now: T });
  assert.equal(moved.ok, true);
  assert.equal(repo.getArticle(a.id).slug, 'car-loan-rules');
  assert.equal(repo.slugGone(old).article_id, a.id);
  // The retired address is never handed out again.
  const twin = repo.createArticle({ kind: 'explainer', title: 'Who keeps the car after a divorce?' }, editor, { now: T });
  assert.notEqual(twin.slug, old);
  // The address is part of the public text, so the lawyer's earlier clearances are asked again (A24).
  const asked = openFlags(a.id).filter((f) => f.rule_id === 'FAMILY');
  assert.equal(asked.length, 1);
  assert.match(asked[0].note, /^Changed since a lawyer cleared it on 6 December 2026: Web address\. /);
});

test('a new image on a story about children needs a note on a live article and raises IMAGE_IDENTITY (A28)', () => {
  const a = publish(explainer({ title: 'Who decides where children live?', decision: 'The court gave the mother custody of the children.' }).id);
  const refused = repo.setArticleImage(a.id, '/media/example.jpg', editor, { now: T });
  assert.equal(refused.ok, false);
  assert.equal(repo.getArticle(a.id).image_path, '');

  const r = repo.setArticleImage(a.id, '/media/example.jpg', editor, { revisionKind: 'update', revisionNote: 'Added an illustration.', now: T });
  assert.equal(r.ok, true);
  assert.equal(r.takenDown, true);
  const img = openFlags(a.id).find((f) => f.rule_id === 'IMAGE_IDENTITY');
  assert.equal(img.flag_type, 'image_identity');
  assert.equal(img.severity, 'lawyer');
  assert.equal(repo.getArticle(a.id).status, 'reviewed');

  // Removing an image needs no note; on a reviewed article it sends the article back to draft.
  const removed = repo.setArticleImage(a.id, '', editor, { now: T });
  assert.equal(removed.ok, true);
  assert.equal(removed.sentBack, true);
  assert.equal(repo.getArticle(a.id).status, 'draft');
});

test('F7: the image licence and the byline are public text, so the gate reads them on a live article', () => {
  const rid = addRestriction('Lim Bee Hong');
  const a = publish(explainer({ title: 'Can a gym keep a joining fee?', image_credit: 'A staff photographer', image_licence: 'CC BY 4.0' }).id);
  const licence = repo.updateArticle(a.id, { image_licence: 'Courtesy of the family of Lim Bee Hong' }, editor, { now: T });
  assert.equal(licence.ok, true);
  assert.equal(licence.takenDown, true, 'a restricted name in the licence takes the article down');
  assert.equal(repo.getArticle(a.id).status, 'reviewed');
  assert.ok(openFlags(a.id).some((f) => f.rule_id === 'REGISTER' && f.severity === 'block'));

  const b = publish(explainer({ title: 'Can a spa keep a joining fee?' }).id);
  const byline = repo.updateArticle(b.id, { author: 'Lim Bee Hong' }, editor, { now: T });
  assert.equal(byline.takenDown, true, 'and so does one in the byline');
  assert.ok(openFlags(b.id).some((f) => f.rule_id === 'REGISTER' && /Found in the byline\./.test(f.note)));

  // A party's name in the byline is caught too.
  const c = publish(explainer({ title: 'Can a florist keep a deposit?' }, { party_terms: ['Wong Siew Mei'] }).id);
  assert.equal(repo.updateArticle(c.id, { author: 'Wong Siew Mei' }, editor, { now: T }).takenDown, true);
  assert.ok(openFlags(c.id).some((f) => f.rule_id === 'NAME_IN_DRAFT'));
  removeRestriction(rid);
});

test('F7 near miss: an ordinary byline with a title or a Malay or Indian name form, and an ordinary licence, raise nothing', () => {
  const a = publish(explainer({ title: 'Can a caterer keep a deposit?', image_credit: 'A staff photographer', image_licence: 'CC BY-SA 4.0' }).id);
  for (const author of ['Nur Aisyah binti Ahmad', 'Dr Kavitha a/p Raman', 'Encik Farid']) {
    const r = repo.updateArticle(a.id, { author }, editor, { now: T });
    assert.equal(r.ok, true);
    assert.equal(r.takenDown, false, author);
    assert.equal(openFlags(a.id).filter((f) => f.rule_id === 'HONORIFIC_NAME').length, 0, author);
  }
  assert.equal(repo.updateArticle(a.id, { image_licence: 'Public domain' }, editor, { now: T }).takenDown, false);
  assert.equal(repo.getArticle(a.id).status, 'published');
  // A titled name in the article's own text is still a lawyer's check.
  const b = explainer({ title: 'Can a caterer keep a booking fee?', dek: 'Encik Farid paid a booking fee.' });
  assert.ok(openFlags(b.id).some((f) => f.rule_id === 'HONORIFIC_NAME'));
});

/** A High Court judgment with a non-publication direction in it, linked to a hand-written article (DECISIONS 3). */
function linkJudgment(id, ref) {
  engine.ensureSources();
  assert.equal(engine.recordPermission('manual', { permission: 'person_only', ai_allowed: 0, note: 'Copies held by the owner.' }, owner).ok, true);
  const para = 'The plaintiff company supplied industrial pumps to the defendant company under a written supply agreement. The defendant refused to pay the final invoice, saying the pumps were late. ';
  const text = `IN THE HIGH COURT OF MALAYA AT KUALA LUMPUR\nCIVIL SUIT NO ${ref}\nBETWEEN\nALPHA PUMPS SDN BHD ... PLAINTIFF\nAND\nBETA ENGINEERING SDN BHD ... DEFENDANT\n\nJUDGMENT\n${para.repeat(14)}\nParagraphs 40 to 52 of this judgment, which set out the pricing in the confidential annexure, are not to be published.\nThe claim is allowed with costs.`;
  const j = engine.runGateOnJudgment(id, text, { source_key: 'manual', restriction_notice: 'None shown', file_numbers: ref, parties: 'Alpha Pumps Sdn Bhd; Beta Engineering Sdn Bhd', citation: ref }, editor, { now: () => T });
  assert.equal(j.ok, true, (j.problems || []).join(' '));
}

test("F16: a lawyer's clearance of a finding from the judgment is asked again when the public text changes", () => {
  const a = explainer({ title: 'Can a buyer refuse to pay for late pumps?', what_happened: 'A supplier of pumps was not paid its last invoice.' });
  linkJudgment(a.id, 'WA-22NCC-9-01/2026');
  assert.ok(openFlags(a.id).some((f) => f.rule_id === 'cand:SUPPRESSION' && f.severity === 'block'));
  publish(a.id);
  assert.deepEqual(repo.syncAutoFlags(a.id, { now: T }).inserted, [], 'nothing changed, nothing asked again');

  // A correction puts the material the judgment says may not be published on the live page.
  const res = repo.updateArticle(
    a.id,
    { what_happened: 'A supplier of pumps was not paid its last invoice. The confidential annexure priced each pump at RM48,000.' },
    editor,
    { revisionKind: 'update', revisionNote: 'We added the price per pump.', now: T },
  );
  assert.equal(res.ok, true);
  assert.equal(res.takenDown, true);
  assert.equal(repo.getArticle(a.id).status, 'reviewed');
  const again = openFlags(a.id).filter((f) => f.rule_id === 'cand:SUPPRESSION');
  assert.equal(again.length, 1);
  assert.equal(again[0].severity, 'block');
  assert.match(again[0].cond_key, /~[0-9a-f]{16}$/);
  assert.match(again[0].note, /^Changed since a lawyer cleared it on 6 December 2026: Correction or update note, What happened\. /);
  assert.equal(repo.resolveFlag(a.id, again[0].id, 'Seen.', editor, { now: T }).forbidden, true, 'only a lawyer clears it');

  // The lawyer clears it again; it stays cleared until the text changes once more.
  resolveAll(a.id);
  assert.equal(repo.transitionArticle(a.id, 'published', { approve: true }, owner, { now: T }).ok, true);
  assert.deepEqual(repo.syncAutoFlags(a.id, { now: T }).inserted, []);
  assert.equal(repo.getArticle(a.id).status, 'published');
});

test('F16 near miss: a warn finding from the judgment that an editor cleared stays cleared after an edit', () => {
  const a = explainer({ title: 'Can a buyer refuse to pay for slow pumps?', what_happened: 'A supplier of pumps was not paid.' });
  linkJudgment(a.id, 'WA-22NCC-10-01/2026');
  const warn = openFlags(a.id).find((f) => f.rule_id === 'cand:FIRST_INSTANCE');
  assert.equal(warn.severity, 'warn');
  assert.equal(repo.resolveFlag(a.id, warn.id, 'Said in the limits.', editor, { now: T }).ok, true);
  assert.equal(repo.updateArticle(a.id, { why_it_matters: 'A buyer who causes the delay still pays.' }, editor, { now: T }).ok, true);
  assert.equal(openFlags(a.id).filter((f) => f.rule_id === 'cand:FIRST_INSTANCE').length, 0);
  assert.equal(repo.getFlags(a.id).filter((f) => f.rule_id === 'cand:FIRST_INSTANCE').length, 1);
});

test("F18: setting the address at publication keeps a lawyer's clearances, and a refused move keeps the old address", () => {
  const a = explainer({ slug: repo.placeholderSlug(), title: 'Who keeps the children after a separation?', decision: 'The court gave the mother custody of the children.' });
  linkJudgment(a.id, 'WA-22NCC-11-01/2026');
  const placeholder = a.slug;
  assert.match(placeholder, /^draft-[0-9a-f]{6}$/);
  toReviewed(a.id);
  const cleared = repo.getFlags(a.id).filter((f) => f.resolved && f.resolved_by_user_id === lawyer.id).map((f) => f.rule_id);
  assert.ok(cleared.includes('FAMILY') && cleared.includes('cand:SUPPRESSION'), cleared.join(' '));

  // A move refused for another reason (no approval) leaves the address as it was.
  const refused = repo.transitionArticle(a.id, 'published', {}, owner, { now: T });
  assert.equal(refused.ok, false);
  assert.equal(repo.getArticle(a.id).slug, placeholder);
  assert.equal(historyOf(a.id, 'address set').length, 0);
  assert.deepEqual(openFlags(a.id), []);

  // Published: the address follows the headline, and nothing the lawyer cleared is asked again.
  const r = repo.transitionArticle(a.id, 'published', { approve: true }, owner, { now: T });
  assert.equal(r.ok, true, (r.problems || []).join(' '));
  const live = repo.getArticle(a.id);
  assert.equal(live.status, 'published');
  assert.equal(live.slug, 'who-keeps-the-children-after-a-separation');
  assert.equal(historyOf(a.id, 'address set').length, 1);
  assert.deepEqual(openFlags(a.id), []);
  assert.deepEqual(repo.syncAutoFlags(a.id, { now: T }).inserted, [], 'the clearances hold on the new address');
});

test('F18 near miss: a change to the text after the clearance is still asked again at publication, and the address is not set', () => {
  const a = explainer({ slug: repo.placeholderSlug(), title: 'Who keeps the children after a divorce in Ipoh?', decision: 'The court gave the mother custody of the children.' });
  toReviewed(a.id);
  // Changed by a route that skips the usual send-back, as a rule change or a copied database would.
  q.run('UPDATE articles SET decision = ? WHERE id = ?', 'The court gave the mother custody of the two children.', a.id);
  const r = repo.transitionArticle(a.id, 'published', { approve: true }, owner, { now: T });
  assert.equal(r.ok, false);
  assert.ok(openFlags(a.id).some((f) => /^Changed since a lawyer cleared it on 6 December 2026: The decision\. /.test(f.note)));
  assert.equal(repo.getArticle(a.id).slug, a.slug, 'the address waits for a move that passes');
  assert.equal(historyOf(a.id, 'address set').length, 0);
});

test('F19: a known body that matches a party never makes an open lawyer check go without a lawyer', () => {
  const a = explainer({ title: 'Can Ros Lim get her deposit back?', what_happened: 'Ros Lim paid a deposit to the society.', case_name: 'Ros Lim v Pendaftar Pertubuhan' });
  const names = () => openFlags(a.id).filter((f) => f.rule_id === 'NAME_IN_DRAFT');
  const before = names().length;
  assert.ok(before > 0 && names().every((f) => f.severity === 'block'));

  // An owner enters the person's full name as a known body, and the article is saved.
  repo.setSetting('known_bodies', 'Ros Lim');
  try {
    assert.equal(repo.updateArticle(a.id, { why_it_matters: 'Deposits are often disputed by societies.' }, editor, { now: T }).ok, true);
    const kept = names();
    assert.equal(kept.length, before, 'still open');
    for (const f of kept) {
      assert.ok(f.cleared_at);
      assert.match(f.note, /No longer detected because of the known bodies setting, not the text; a lawyer confirms\.$/);
    }
    assert.equal(repo.resolveFlag(a.id, kept[0].id, 'It is a body.', owner, { now: T }).forbidden, true, 'an owner who is not a lawyer cannot clear it');
    assert.equal(repo.resolveFlag(a.id, kept[0].id, 'Checked: the name may not be used.', lawyer, { now: T }).ok, true);
  } finally {
    repo.setSetting('known_bodies', '');
  }
});

test('F19 near miss: with a known body set, taking the name out of the text still removes the check', () => {
  repo.setSetting('known_bodies', 'Ros Lim');
  try {
    const a = explainer({ title: 'Can Ros Lim keep her deposit?', what_happened: 'Ros Lim paid a deposit.', case_name: 'Ros Lim v Pendaftar Pertubuhan' });
    // Made before the setting can hide it: the name is found as a person's when the setting is empty.
    repo.setSetting('known_bodies', '');
    repo.syncAutoFlags(a.id, { now: T });
    assert.ok(openFlags(a.id).some((f) => f.rule_id === 'NAME_IN_DRAFT'));
    repo.setSetting('known_bodies', 'Ros Lim');
    const r = repo.updateArticle(a.id, { title: 'Can a buyer keep a deposit?', what_happened: 'A buyer paid a deposit.', case_name: '' }, editor, { now: T });
    assert.equal(r.ok, true);
    assert.equal(repo.getFlags(a.id).filter((f) => f.rule_id === 'NAME_IN_DRAFT').length, 0);
  } finally {
    repo.setSetting('known_bodies', '');
  }
});

test('withdrawing a source check after source check sends the article back to draft (fix a)', () => {
  const a = explainer({ title: 'Can a bank freeze an account?' });
  assert.equal(repo.transitionArticle(a.id, 'source_checked', {}, editor, { now: T }).ok, true);
  q.run(`INSERT INTO social_drafts(article_id, lang, format, content, review_status, updated_at) VALUES(?, 'en', 'caption', 'A caption.', 'reviewed', ?)`, a.id, T.toISOString());
  assert.equal(repo.setSourceChecked(a.id, repo.getSources(a.id)[0].id, false, editor, { now: T }).ok, true);
  assert.equal(repo.getArticle(a.id).status, 'draft');
  assert.equal(repo.getSocialDraft(a.id, 'en', 'caption').review_status, 'unreviewed');
});

test('register entries in force: by edition, removal and expiry', () => {
  const ids = [
    addRestriction('Term one'),
    addRestriction('Term two', 'MY', { expires_at: '2026-12-05' }),
    addRestriction('Term three', 'MY', { expires_at: '2026-12-06' }),
    addRestriction('Term four', '*'),
    addRestriction('Term five', 'AU'),
    addRestriction('Term six', 'MY', { expires_at: 'not a date' }),
    addRestriction('Term seven', 'MY', { expires_at: '2026-12-06T01:00:00Z' }),
  ];
  q.run('UPDATE restrictions SET removed_at = ? WHERE id = ?', T.toISOString(), ids[0]);
  const active = repo.listActiveRestrictions('MY', T).map((r) => r.terms);
  assert.deepEqual(active.filter((x) => x.startsWith('Term ')), ['Term three', 'Term four', 'Term six']);
  assert.deepEqual(repo.listActiveRestrictions('AU', T).map((r) => r.terms).filter((x) => x.startsWith('Term ')), ['Term four', 'Term five']);
  // A date-only expiry lasts to the end of that day.
  assert.equal(repo.listActiveRestrictions('MY', new Date('2026-12-07T00:00:00Z')).some((r) => r.terms === 'Term three'), false);
  for (const id of ids) removeRestriction(id);
});
