import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/*
 * The registers: the restrictions register and the complaints log, and the legal gate on social drafts, the
 * library and the AI brief (A1 point 4, A23, A26, A29, A30, A37).
 */

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-registers-'));
const libraryFixture = path.join(dir, 'library-index.json');
fs.writeFileSync(libraryFixture, JSON.stringify([
  { t: 'Alpha Sdn Bhd v Beta', h: 'Claim dismissed with costs', c: 'High Court, Shah Alam', d: '1 November 2026', p: '2026-11-20', o: 'Claim dismissed', a: ['Contract'], u: '/court-updates/2026-11-20/alpha-v-beta/' },
  { t: 'Omega Ventures Sdn Bhd v Sigma Trading', h: 'Lease ended early', c: 'High Court, Kuala Lumpur', d: '3 November 2026', p: '2026-11-25', o: 'Claim allowed', a: ['Land and property'], u: '/court-updates/2026-11-25/omega-v-sigma/' },
  { t: 'Kappa Holdings v Lambda Bhd', h: 'Deposit returned', c: 'High Court, Kuala Lumpur', d: '2 November 2026', p: '2026-11-24', o: 'Claim allowed', a: ['Contract'], n: 'WA-22NCC-456-07/2026', u: '/court-updates/2026-11-24/kappa-v-lambda/' },
]));
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', DEMO_MODE: '0', MAIL_PROVIDER: 'none', SITE_EDITION: 'MY',
  ADMIN_EMAIL: 'owner@site.test', ADMIN_PASSWORD: 'a-long-test-password', ADMIN_NAME: 'Test Owner', ANTHROPIC_API_KEY: '',
  LIBRARY_URL: 'https://library.test/court-updates/', LIBRARY_INDEX_FILE: libraryFixture,
});

const { openDb, q, inTx, tx } = await import('../src/db.js');
const { bootstrapAdmin } = await import('../src/auth.js');
const { createApp } = await import('../src/app.js');
const users = await import('../src/users.js');
const repo = await import('../src/repo.js');
const registers = await import('../src/registers.js');
const social = await import('../src/social.js');
const library = await import('../src/library.js');
const ai = await import('../src/ai.js');
const engine = await import('../src/engine/index.js');

/** The test clock. */
const T = new Date('2026-12-06T02:00:00Z');
const hours = (n) => new Date(T.getTime() + n * 3600 * 1000);
let owner;
let lawyer;
let editor;
let server;
let base;

before(async () => {
  openDb(path.join(dir, 'test.db'));
  bootstrapAdmin();
  owner = users.getUser(q.get('SELECT id FROM users WHERE email = ?', 'owner@site.test').id);
  lawyer = users.createUser({ email: 'lawyer@site.test', name: 'Test Lawyer', password: 'a-long-test-password', role: 'editor' }, owner).user;
  assert.equal(users.changeOwnPassword(lawyer.id, { current: 'a-long-test-password', next: 'the-lawyers-own-password', repeat: 'the-lawyers-own-password' }).ok, true); // review F21: lawyer status counts once they choose their own password
  lawyer = users.setLawyer(lawyer.id, true, 'Test account: practising certificate seen.', owner).user;
  editor = users.createUser({ email: 'editor@site.test', name: 'Test Editor', password: 'a-long-test-password', role: 'editor' }, owner).user;
  await library.refreshLibrary({ now: T });
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = async (p) => (await fetch(base + p, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (test browser)' } })).text();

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
  return repo.getArticle(id);
}
/** Clean drafts saved and marked reviewed by an editor. */
function reviewedDrafts(id, drafts = { caption: 'A buyer got a deposit back.', newsletter: 'A buyer got a deposit back after the sale fell through.' }) {
  const saved = social.saveSocialDrafts(id, 'en', drafts, { origin: 'template' }, { now: T });
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.held, []);
  for (const [format, text] of Object.entries(drafts)) {
    const r = social.editSocialDraft(id, 'en', format, text, { markReviewed: true }, editor, { now: T });
    assert.equal(r.ok, true, (r.problems || []).join(' '));
    assert.equal(r.status, 'reviewed');
  }
}
const restrictionCount = () => q.get('SELECT COUNT(*) AS n FROM restrictions').n;
const lift = (id) => assert.equal(registers.removeRestriction(id, 'Test entry lifted.', lawyer, { now: T }).ok, true);

test('the preview counts the live articles an entry would take down, and nothing is saved without both ticks (A1 point 4)', () => {
  const a = publish(explainer({ title: 'Can a developer keep a booking fee?', what_happened: 'A buyer paid Seri Mutiara Holdings a booking fee.' }).id);
  const b = publish(explainer({ title: 'Can a developer keep a deposit?', why_it_matters: 'Seri Mutiara Holdings sells many units.' }).id);
  const c = explainer({ title: 'Can a developer keep a cancellation fee?', what_happened: 'A buyer paid Seri Mutiara Holdings a fee.' });
  const d = publish(explainer({ title: 'Can a gym keep a joining fee?' }).id);
  const input = { edition: 'MY', court: 'High Court, Kuala Lumpur', terms: 'Seri Mutiara Holdings', order_text: 'No publication of the names of the parties.', source: 'Court media list' };

  // Before the gate is applied to existing articles, the preview says nothing comes down now.
  const early = registers.previewRestriction(input, { now: T });
  assert.equal(early.ok, true);
  assert.equal(early.regateNow, false);
  assert.equal(early.count, 2);
  assert.match(early.message, /^The legal gate has not been applied to existing articles yet, so this takes nothing down now\. It matches 2 live articles/);

  assert.equal(repo.applyGateToExisting(owner, { now: T }).ok, true);
  const flagsBefore = q.all('SELECT * FROM flags ORDER BY id');
  const preview = registers.previewRestriction(input, { now: T });
  assert.equal(preview.ok, true);
  assert.equal(preview.regateNow, true);
  assert.equal(preview.count, 2);
  assert.deepEqual(preview.articles.map((x) => x.id), [a.id, b.id], 'live articles only: not the draft, not the one that does not match');
  assert.ok(preview.articles.every((x) => x.findings.some((f) => f.severity === 'block')));
  assert.equal(preview.message, `This takes down 2 live articles: "${a.title}"; "${b.title}".`);
  assert.equal(preview.needsShortConfirm, false);
  // The preview writes nothing.
  assert.equal(restrictionCount(), 0);
  assert.deepEqual(q.all('SELECT * FROM flags ORDER BY id'), flagsBefore);
  for (const x of [a, b, d]) assert.equal(repo.getArticle(x.id).status, 'published');
  assert.equal(repo.getArticle(c.id).status, 'draft');

  // A single short word needs a second confirmation.
  const short = registers.previewRestriction({ ...input, terms: 'Seri Mutiara Holdings\nTan\nAli\nRahman' }, { now: T });
  assert.deepEqual(short.shortTerms, ['Tan', 'Ali']);
  assert.equal(short.needsShortConfirm, true);
  assert.match(short.shortMessage, /one short word, which can match many articles: Tan, Ali\./);

  // Nothing is saved without the confirmation tick, nor without the second tick for a short word.
  const unticked = registers.addRestriction(input, editor, { now: T });
  assert.equal(unticked.ok, false);
  assert.equal(unticked.needsConfirm, true);
  assert.match(unticked.problems[0], /^This takes down 2 live articles: .* Tick the box to confirm\.$/);
  const noSecond = registers.addRestriction({ ...input, terms: 'Seri Mutiara Holdings\nTan' }, editor, { confirmed: true, now: T });
  assert.equal(noSecond.ok, false);
  assert.equal(noSecond.needsShortConfirm, true);
  assert.equal(restrictionCount(), 0);
  for (const x of [a, b]) assert.equal(repo.getArticle(x.id).status, 'published');

  // An entry that matches nothing is refused; a name that is no account cannot add one.
  assert.match(registers.previewRestriction({ edition: 'MY', terms: '', case_ref: 'no numbers here' }, { now: T }).problems[0], /^Give the case reference/);
  assert.equal(registers.addRestriction(input, '', { confirmed: true, now: T }).forbidden, true);

  // With both ticks the entry is saved and the two articles come down at once.
  const added = registers.addRestriction({ ...input, terms: 'Seri Mutiara Holdings\nTan' }, editor, { confirmed: true, confirmedShort: true, now: T });
  assert.equal(added.ok, true, (added.problems || []).join(' '));
  assert.deepEqual([...added.takenDown].sort(), [a.id, b.id].sort());
  assert.equal(added.restriction.added_by, 'Test Editor');
  assert.equal(added.restriction.added_by_user_id, editor.id);
  assert.equal(added.restriction.expires_at, null);
  assert.deepEqual(added.restriction.terms_list, ['Seri Mutiara Holdings', 'Tan']);
  assert.equal(added.restriction.received_at, '2026-12-06');
  assert.equal(repo.getArticle(d.id).status, 'published');
  lift(added.restriction.id);
});

test('an editor cannot set or change an expiry, or remove an entry; a lawyer can (A26)', () => {
  const input = { edition: 'MY', terms: 'Bukit Indah Ventures', order_text: 'Interim non-publication order.' };
  const before = restrictionCount();
  for (const who of [editor, owner, 'Test Lawyer', { ...editor, is_lawyer: 1 }]) {
    const r = registers.addRestriction({ ...input, expires_at: '2027-01-31' }, who, { confirmed: true, now: T });
    assert.equal(r.ok, false);
    assert.equal(r.forbidden, true);
    assert.match(r.problems[0], /^Only a lawyer can set an expiry date\./);
  }
  assert.equal(restrictionCount(), before, 'nothing saved');

  const added = registers.addRestriction(input, editor, { confirmed: true, now: T });
  assert.equal(added.ok, true);
  const id = added.restriction.id;
  assert.equal(added.restriction.expires_at, null, "an editor's entry has no expiry");
  assert.equal(added.restriction.state, 'active');

  for (const who of [editor, owner, 'Test Lawyer', { ...editor, is_lawyer: 1 }]) {
    assert.equal(registers.setRestrictionExpiry(id, '2027-01-31', who, { now: T }).forbidden, true);
    assert.equal(registers.removeRestriction(id, 'The order was lifted.', who, { now: T }).forbidden, true);
  }
  assert.equal(registers.getRestriction(id).expires_at, null);
  assert.equal(registers.getRestriction(id).removed_at, null);

  // A lawyer sets it; a date that has passed is refused; a lawyer whose account is inactive is no lawyer.
  assert.match(registers.setRestrictionExpiry(id, '2026-12-01', lawyer, { now: T }).problems[0], /already passed/);
  const set = registers.setRestrictionExpiry(id, '2027-01-31', lawyer, { now: T });
  assert.equal(set.ok, true);
  assert.equal(set.restriction.expires_at, '2027-01-31');
  assert.equal(set.restriction.expires_set_by, 'Test Lawyer');
  assert.equal(registers.restrictionState(set.restriction, new Date('2027-02-01T00:00:00Z')), 'expired');
  users.setActive(lawyer.id, false, owner);
  assert.equal(registers.removeRestriction(id, 'Lifted.', lawyer, { now: T }).forbidden, true);
  lawyer = users.setActive(lawyer.id, true, owner).user;

  // A lawyer may give an expiry when adding.
  const withExpiry = registers.addRestriction({ ...input, terms: 'Bukit Indah Ventures Two', expires_at: '2027-03-01' }, lawyer, { confirmed: true, now: T });
  assert.equal(withExpiry.ok, true);
  assert.equal(withExpiry.restriction.expires_set_by, 'Test Lawyer');

  // Removal needs a note, and only a lawyer.
  assert.match(registers.removeRestriction(id, '  ', lawyer, { now: T }).problems[0], /^Say why/);
  const removed = registers.removeRestriction(id, 'The order was set aside on appeal.', lawyer, { now: T });
  assert.equal(removed.ok, true);
  assert.equal(removed.restriction.state, 'removed');
  assert.equal(removed.restriction.removed_by, 'Test Lawyer');
  assert.equal(removed.restriction.removed_note, 'The order was set aside on appeal.');
  assert.equal(registers.removeRestriction(id, 'Again.', lawyer, { now: T }).ok, false);
  assert.equal(registers.listRestrictions({ edition: 'MY', state: 'active', now: T }).some((r) => r.id === id), false);
  assert.equal(repo.listActiveRestrictions('MY', T).some((r) => r.id === id), false);
  lift(withExpiry.restriction.id);
});

test('adding an entry takes down a matching live article, and a resolved REGISTER flag from another entry with the same term does not hide it (A26)', () => {
  const a = publish(explainer({ title: 'Can a seller keep a booking deposit?', what_happened: 'A buyer paid Taman Damai Properties a deposit.' }).id);
  reviewedDrafts(a.id);
  const first = registers.addRestriction({ edition: 'MY', terms: 'Taman Damai Properties', order_text: 'First order.' }, editor, { confirmed: true, now: T });
  assert.equal(first.ok, true);
  assert.deepEqual(first.takenDown, [a.id]);
  assert.equal(inTx(), false);
  assert.equal(repo.getArticle(a.id).status, 'reviewed');
  const flag1 = openFlags(a.id).find((f) => f.rule_id === 'REGISTER');
  assert.equal(flag1.severity, 'block');
  assert.ok(repo.getSocialDrafts(a.id).every((s) => s.review_status === 'unreviewed'), 'the takedown unreviewed the social drafts');

  // A lawyer reads the first order, decides it does not cover the article, and it goes back up.
  resolveAll(a.id, 'The first order is about another sale.');
  assert.equal(repo.transitionArticle(a.id, 'published', { approve: true }, owner, { now: T }).ok, true);
  assert.equal(repo.getArticle(a.id).status, 'published');

  // A second entry with the same term is a new condition: it takes the article down again.
  const preview = registers.previewRestriction({ edition: 'MY', terms: 'Taman Damai Properties', order_text: 'Second order.' }, { now: T });
  assert.deepEqual(preview.articles.map((x) => x.id), [a.id]);
  const second = registers.addRestriction({ edition: 'MY', terms: 'Taman Damai Properties', order_text: 'Second order.' }, editor, { confirmed: true, now: T });
  assert.equal(second.ok, true);
  assert.deepEqual(second.takenDown, [a.id]);
  assert.equal(repo.getArticle(a.id).status, 'reviewed');
  const open = openFlags(a.id).filter((f) => f.rule_id === 'REGISTER');
  assert.equal(open.length, 1);
  assert.notEqual(open[0].cond_key, flag1.cond_key);
  assert.equal(repo.getFlags(a.id).find((f) => f.id === flag1.id).resolved, 1, 'the first stays resolved');
  lift(first.restriction.id);
  lift(second.restriction.id);
});

test("a lawyer's letter takes the article down, raises a lawyer check that survives an edit, and fills in a register entry (A37)", () => {
  const a = publish(explainer({ title: 'Can a landlord keep a renovation deposit?' }).id);
  reviewedDrafts(a.id);
  const entries = restrictionCount();
  const logged = registers.logComplaint(
    { article_id: a.id, kind: 'lawyer_letter', from_name: 'Solicitors for the landlord', summary: 'The letter says the article identifies their client.', received_at: '2026-12-05' },
    editor,
    { now: T },
  );
  assert.equal(logged.ok, true, (logged.problems || []).join(' '));
  assert.equal(logged.takenDown, true);
  assert.equal(inTx(), false);
  assert.notEqual(repo.getArticle(a.id).status, 'published');
  assert.equal(repo.publicArticleBySlug('explainer', a.slug), undefined);
  assert.equal(logged.complaint.took_down, 1);
  assert.equal(logged.complaint.status, 'open');
  assert.equal(logged.complaint.logged_by_user_id, editor.id);
  const flag = repo.getFlags(a.id).find((f) => f.id === logged.flag_id);
  assert.equal(flag.flag_type, 'complaint');
  assert.equal(flag.severity, 'lawyer');
  assert.ok(repo.getSocialDrafts(a.id).every((s) => s.review_status === 'unreviewed'));
  assert.ok(repo.getHistory(a.id).some((h) => h.action === 'taken down'));

  // The flag survives an edit, and an editor cannot resolve it.
  assert.equal(repo.updateArticle(a.id, { dek: 'Sometimes, if the lease allows.' }, editor, { now: T }).ok, true);
  const kept = repo.getFlags(a.id).find((f) => f.id === logged.flag_id);
  assert.equal(kept.resolved, 0);
  assert.equal(repo.resolveFlag(a.id, kept.id, 'Answered.', editor, { now: T }).forbidden, true);

  // The register entry is filled in from the complaint for a person to complete; saving it links the two.
  const draft = logged.restrictionDraft;
  assert.equal(draft.complaint_id, logged.complaint.id);
  assert.equal(draft.edition, 'MY');
  assert.equal(draft.order_text, 'The letter says the article identifies their client.');
  assert.equal(draft.terms, '');
  assert.equal(draft.received_at, '2026-12-05');
  assert.match(draft.source, /^Lawyer's letter from Solicitors for the landlord, received 2026-12-05$/);
  assert.equal(restrictionCount(), entries, 'nothing saved by itself');
  const entry = registers.addRestriction({ ...draft, terms: 'Puchong Jaya Lettings' }, editor, { confirmed: true, now: T });
  assert.equal(entry.ok, true);
  assert.equal(registers.getComplaint(logged.complaint.id).restriction_id, entry.restriction.id);
  assert.equal(entry.restriction.complaint_id, logged.complaint.id);

  // Closing the complaint needs a note and leaves the check for a lawyer.
  assert.equal(registers.closeComplaint(logged.complaint.id, '', editor, { now: T }).ok, false);
  const closed = registers.closeComplaint(logged.complaint.id, 'Replied to the letter.', editor, { now: T });
  assert.equal(closed.ok, true);
  assert.equal(closed.complaint.status, 'closed');
  assert.equal(closed.complaint.handled_by, 'Test Editor');
  assert.equal(repo.getFlags(a.id).find((f) => f.id === logged.flag_id).resolved, 0);
  assert.equal(registers.listComplaints({ status: 'open', articleId: a.id }).length, 0);
  assert.equal(registers.listComplaints({ articleId: a.id })[0].article_title, a.title);
  lift(entry.restriction.id);
});

test('a correction request raises a warn check; a complaint against a scheduled article unschedules it (A37)', () => {
  const a = publish(explainer({ title: 'Can a shop refuse a refund?' }).id);
  const correction = registers.logComplaint({ article_id: a.id, kind: 'correction_request', summary: 'A reader says the date is wrong.' }, editor, { now: T });
  assert.equal(correction.ok, true);
  assert.equal(correction.takenDown, false);
  assert.equal(correction.restrictionDraft, null);
  assert.equal(repo.getFlags(a.id).find((f) => f.id === correction.flag_id).severity, 'warn');
  assert.equal(repo.getArticle(a.id).status, 'published');

  const s = schedule(explainer({ title: 'Can a shop keep a layby payment?' }).id);
  reviewedDrafts(s.id);
  const takedown = registers.logComplaint({ article_id: s.id, kind: 'takedown_request', from_name: 'A reader', summary: 'Please take this down.' }, editor, { now: T });
  assert.equal(takedown.ok, true);
  assert.equal(takedown.unscheduled, true);
  const after = repo.getArticle(s.id);
  assert.equal(after.status, 'source_checked');
  assert.equal(after.scheduled_for, null);
  assert.equal(repo.getFlags(s.id).find((f) => f.id === takedown.flag_id).severity, 'lawyer');
  assert.ok(repo.getSocialDrafts(s.id).every((x) => x.review_status === 'unreviewed'));
  assert.equal(registers.getComplaint(takedown.complaint.id).took_down, 1);

  // A draft article gets the same check and stays a draft.
  const d = explainer({ title: 'Can a shop charge a restocking fee?' });
  const onDraft = registers.logComplaint({ article_id: d.id, kind: 'court_order', summary: 'An order covers this case.' }, editor, { now: T });
  assert.equal(onDraft.ok, true);
  assert.equal(repo.getArticle(d.id).status, 'draft');
  assert.equal(repo.getFlags(d.id).find((f) => f.id === onDraft.flag_id).severity, 'lawyer');
  assert.ok(onDraft.restrictionDraft);

  // Unknown kinds and empty summaries are refused, and nothing is logged.
  const n = q.get('SELECT COUNT(*) AS n FROM complaints').n;
  assert.equal(registers.logComplaint({ article_id: a.id, kind: 'toString', summary: 'x' }, editor).ok, false);
  assert.equal(registers.logComplaint({ article_id: a.id, kind: 'other', summary: ' ' }, editor).ok, false);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM complaints').n, n);
});

test('a social draft with a party name cannot be marked reviewed (A29)', () => {
  const a = publish(explainer({ title: 'Can a seller keep a deposit after a sale falls through?' }, { party_terms: ['Tan Ah Kow'] }).id);
  const saved = social.saveSocialDrafts(a.id, 'en', { caption: 'Tan Ah Kow got his deposit back.', newsletter: 'A buyer got his deposit back.' }, { origin: 'template' }, { now: T });
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.held, ['caption']);
  assert.ok(saved.findings.caption.some((f) => f.rule_id === 'NAME_IN_DRAFT'));
  assert.deepEqual(saved.findings.newsletter, []);
  const stored = repo.getSocialDraft(a.id, 'en', 'caption');
  assert.ok(social.socialDraftFindings(stored).some((f) => f.rule_id === 'NAME_IN_DRAFT'), 'the findings are stored on the draft');
  assert.equal(social.socialDraftHeld(stored), true);

  for (const who of [editor, lawyer, owner]) {
    const r = social.editSocialDraft(a.id, 'en', 'caption', 'Tan Ah Kow got his deposit back.', { markReviewed: true }, who, { now: T });
    assert.equal(r.ok, false);
    assert.equal(r.status, 'unreviewed');
    assert.match(r.problems[0], /^This draft cannot be marked reviewed until the legal gate passes it\./);
  }
  const row = repo.getSocialDraft(a.id, 'en', 'caption');
  assert.equal(row.review_status, 'unreviewed');
  assert.equal(social.usableSocialDraft(row), false);

  // Once the name is gone it can be.
  const fixed = social.editSocialDraft(a.id, 'en', 'caption', 'The buyer got his deposit back.', { markReviewed: true }, editor, { now: T });
  assert.equal(fixed.ok, true, (fixed.problems || []).join(' '));
  assert.equal(fixed.status, 'reviewed');
  assert.equal(social.usableSocialDraft(repo.getSocialDraft(a.id, 'en', 'caption')), true);
  // An edit that puts the name back takes the review mark off.
  const back = social.editSocialDraft(a.id, 'en', 'caption', 'Tan Ah Kow, the buyer, got his deposit back.', {}, editor, { now: T });
  assert.equal(back.status, 'unreviewed');

  // A draft never gated is held; a draft of an article with an open lawyer check cannot be marked reviewed.
  assert.equal(social.socialDraftHeld({ gate: '' }), true);
  assert.equal(social.socialDraftHeld({ gate: 'not json' }), true);
  const b = publish(explainer({ title: 'Can a seller keep a holding deposit?' }).id);
  reviewedDrafts(b.id);
  repo.addFlag(b.id, 'other', 'A lawyer should look at this.', editor, { severity: 'lawyer', now: T });
  const refused = social.editSocialDraft(b.id, 'en', 'caption', 'A buyer got a deposit back.', { markReviewed: true }, editor, { now: T });
  assert.equal(refused.ok, false);
  assert.ok(refused.problems.some((p) => /open check that only a lawyer can resolve/.test(p)));
});

test('a takedown, a send-back and a register entry that matches a draft all unreview social drafts (A29)', () => {
  const a = publish(explainer({ title: 'Can a club keep a membership deposit?' }).id);
  reviewedDrafts(a.id);
  assert.equal(repo.takeDown(a.id, editor, 'A reader wrote in.', { now: T }).ok, true);
  assert.ok(repo.getSocialDrafts(a.id).every((s) => s.review_status === 'unreviewed'));

  const b = explainer({ title: 'Can a club keep a locker deposit?' });
  toReviewed(b.id);
  reviewedDrafts(b.id);
  const sent = repo.transitionArticle(b.id, 'draft', { note: 'Needs another look.' }, editor, { now: T });
  assert.equal(sent.ok, true, (sent.problems || []).join(' '));
  assert.equal(repo.getArticle(b.id).status, 'draft');
  assert.ok(repo.getSocialDrafts(b.id).every((s) => s.review_status === 'unreviewed'));

  // An entry that matches only the caption leaves the article up and unreviews the caption.
  const c = publish(explainer({ title: 'Can a club keep a key deposit?' }).id);
  reviewedDrafts(c.id, { caption: 'A member at Kenanga Bayu Residences got a deposit back.', newsletter: 'A member got a deposit back.' });
  const caption = repo.getSocialDraft(c.id, 'en', 'caption');
  const added = registers.addRestriction({ edition: 'MY', terms: 'Kenanga Bayu Residences', order_text: 'Names not to be published.' }, editor, { confirmed: true, now: T });
  assert.equal(added.ok, true);
  assert.deepEqual(added.takenDown, []);
  assert.equal(repo.getArticle(c.id).status, 'published');
  assert.ok(added.social.unreviewed.includes(caption.id));
  const after = repo.getSocialDraft(c.id, 'en', 'caption');
  assert.equal(after.review_status, 'unreviewed');
  assert.ok(social.socialDraftFindings(after).some((f) => f.rule_id === 'REGISTER'));
  assert.equal(repo.getSocialDraft(c.id, 'en', 'newsletter').review_status, 'reviewed', 'the clean draft keeps its review');
  lift(added.restriction.id);
});

test('a library entry that matches a register entry is dropped from every surface (A29)', async () => {
  const omega = 'https://library.test/court-updates/2026-11-25/omega-v-sigma/';
  const kappa = 'https://library.test/court-updates/2026-11-24/kappa-v-lambda/';
  const surfaces = ['/', '/court-edit', '/for-lawyers'];
  assert.ok(library.courtEdit(40).some((x) => x.url === omega));
  for (const p of surfaces) assert.ok((await get(p)).includes(omega), `${p} shows the entry first`);

  const added = registers.addRestriction({ edition: 'MY', terms: 'Omega Ventures', order_text: 'Names not to be published.' }, editor, { confirmed: true, now: T });
  assert.equal(added.ok, true);
  assert.equal(added.library.dropped, 1);
  assert.equal(library.courtEdit(40).some((x) => x.url === omega), false);
  for (const p of surfaces) assert.equal((await get(p)).includes(omega), false, `${p} no longer shows it`);
  assert.ok(library.courtEdit(40).every((x) => !('findings' in x)), 'no findings on a public surface');
  const dropped = library.libraryDropped();
  assert.equal(dropped.length, 1);
  assert.equal(dropped[0].url, omega);
  assert.ok(dropped[0].findings.some((f) => f.rule_id === 'REGISTER' && f.severity === 'block'));
  assert.equal(library.libraryStats().dropped, 1);

  // The case number `n` is matched too.
  const byNumber = registers.addRestriction({ edition: 'MY', case_ref: 'WA-22NCC-456-07/2026', order_text: 'No publication.' }, editor, { confirmed: true, now: T });
  assert.equal(byNumber.ok, true);
  assert.equal(library.courtEdit(40).some((x) => x.url === kappa), false);
  assert.equal((await get('/court-edit')).includes(kappa), false);

  // A refresh keeps the gate; removing the entries brings them back.
  await library.refreshLibrary({ now: T });
  assert.equal(library.courtEdit(40).some((x) => x.url === omega), false);
  lift(added.restriction.id);
  lift(byNumber.restriction.id);
  assert.ok(library.courtEdit(40).some((x) => x.url === omega));
  assert.ok(library.courtEdit(40).some((x) => x.url === kappa));
  assert.ok((await get('/court-edit')).includes(omega));
});

test('the case name is left out of the AI brief when a private_names flag exists, resolved or not (A23)', async () => {
  const caseName = 'Harmoni Properties Sdn Bhd v Lembaga Perumahan';
  const a = repo.createArticle({ kind: 'court_update', title: 'A tenant gets a deposit back', case_name: caseName, court: 'High Court' }, editor, { now: T });
  const shown = JSON.parse(ai.articleBrief(a, { flags: [] }));
  assert.equal(shown.case_name, caseName);

  const open = [{ flag_type: 'private_names', rule_id: null, severity: 'lawyer', resolved: 0 }];
  const resolved = [{ ...open[0], resolved: 1 }];
  for (const flags of [open, resolved]) {
    const brief = ai.articleBrief(a, { flags });
    assert.equal('case_name' in JSON.parse(brief), false);
    assert.equal(brief.includes(caseName), false);
  }
  // From the database: a private_names check raised by hand, then resolved by a lawyer.
  const raised = repo.addFlag(a.id, 'private_names', 'One party is a private person.', editor, { now: T });
  assert.equal(raised.ok, true);
  assert.equal(ai.articleBrief(repo.getArticle(a.id)).includes(caseName), false);
  assert.equal(repo.resolveFlag(a.id, raised.flag_id, 'Checked.', lawyer, { now: T }).ok, true);
  assert.equal(ai.articleBrief(repo.getArticle(a.id)).includes(caseName), false);
  // Flags that cannot be read count as hiding it.
  assert.equal(ai.briefHidesCaseName(null), true);

  // What is sent to the drafting service leaves it out too. AI copy is only drafted once no check is open (F1).
  repo.syncAutoFlags(a.id, { now: T });
  resolveAll(a.id);
  let sent = '';
  const client = {
    messages: {
      create: async (req) => {
        sent = req.messages[0].content;
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ carousel: [{ heading: 'A deposit', body: 'Back.' }], reel: 'r', caption: 'c', newsletter: 'n' }) }] };
      },
    },
  };
  const res = await ai.generateAiDrafts(repo.getArticle(a.id), 'en', 'https://site.test/x', { client });
  assert.equal(res.ok, true);
  assert.ok(sent.length > 0);
  assert.equal(sent.includes(caseName), false);
  assert.doesNotMatch(ai.SYSTEM, /independent/i);
});

test('a release records what may not be published, with the citation as its case reference (A30)', () => {
  const t = T.toISOString();
  const cid = Number(q.run(
    `INSERT INTO candidates(edition, citation, case_name, court, created_at, updated_at) VALUES('MY', '[2026] MLJU 1234', 'Harmoni Properties Sdn Bhd v Lembaga Perumahan', 'High Court', ?, ?)`,
    t, t,
  ).lastInsertRowid);
  assert.equal(registers.createReleaseRestriction(cid, { terms: 'Puan Rosnah' }, editor, { now: T }).forbidden, true);
  assert.match(registers.createReleaseRestriction(cid, { terms: '' }, lawyer, { now: T }).problems[0], /^Write what may not be published/);
  // Inside the release's own transaction the entry is saved, and the re-gate waits for the commit.
  const live = publish(explainer({ title: 'Can a developer keep a cancellation deposit?', what_happened: 'A buyer at Taman Sentosa paid a deposit.' }).id);
  const r = tx(() => registers.createReleaseRestriction(cid, { terms: 'Puan Rosnah\nTaman Sentosa' }, lawyer, { now: T }));
  assert.equal(r.ok, true);
  assert.equal(r.regatePending, true);
  assert.equal(repo.getArticle(live.id).status, 'published');
  const applied = registers.applyRegisterChange('MY', lawyer, { now: T });
  assert.deepEqual(applied.takenDown, [live.id], 'the entry holds other articles that name what it covers');
  assert.equal(repo.getArticle(live.id).status, 'reviewed');
  assert.equal(r.restriction.case_ref, '[2026] MLJU 1234');
  assert.equal(r.restriction.candidate_id, cid);
  assert.equal(r.restriction.expires_at, null);
  assert.equal(r.restriction.release, true);
  assert.deepEqual(r.restriction.terms_list, ['Puan Rosnah', 'Taman Sentosa']);
  assert.match(r.restriction.order_text, /^What may not be published about \[2026\] MLJU 1234, recorded by a lawyer at release: Puan Rosnah; Taman Sentosa$/);
  lift(r.restriction.id);
});

test('copy in the registers module has no dashes and never calls the publication independent', () => {
  for (const f of ['src/registers.js', 'src/social.js', 'src/library.js', 'src/ai.js']) {
    const text = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /[\u2013\u2014]/, `${f} has a dash`);
    assert.doesNotMatch(text, /\bindependent\b/i, `${f} calls the publication independent`);
  }
});

/* ---------- review findings F1, F9, F14: what AI social copy may be given ---------- */

test('F1, F9, F14: AI social copy sends nothing while a check is open, against a new register entry, or from a source that does not allow AI', async () => {
  const calls = [];
  const client = {
    messages: {
      create: async (req) => {
        calls.push(req);
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ carousel: [{ heading: 'A deposit', body: 'Back.' }], reel: 'r', caption: 'c', newsletter: 'n' }) }] };
      },
    },
  };
  const draft = (id, extra = {}) => ai.generateAiDrafts(repo.getArticle(id), 'en', 'https://site.test/x', { client, now: T, ...extra });
  const sentAll = () => calls.map((c) => `${c.system}\n${JSON.stringify(c.messages)}`).join('\n');

  // The control: a clean reviewed explainer is drafted with one call.
  const clean = explainer({ title: 'Can a gym keep a joining fee after a move?' });
  toReviewed(clean.id);
  const ok = await draft(clean.id);
  assert.equal(ok.ok, true, ok.error);
  assert.equal(calls.length, 1);

  // F1: a register entry takes a live article down to reviewed, with an open REGISTER check. Passing no flags changes nothing.
  const live = publish(explainer({ title: 'Can a developer keep a booking deposit?', what_happened: 'A buyer at Kampung Rahsia Indah paid a deposit.' }).id);
  const added = registers.addRestriction({ edition: 'MY', terms: 'Kampung Rahsia Indah', order_text: 'Suppression order over the location.' }, editor, { confirmed: true, now: T });
  assert.equal(added.ok, true);
  assert.equal(repo.getArticle(live.id).status, 'reviewed');
  for (const extra of [{}, { flags: [] }]) {
    const res = await draft(live.id, extra);
    assert.equal(res.ok, false, 'an article the gate took down was sent to the AI');
    assert.equal(res.refused, true);
  }
  assert.equal(calls.length, 1);
  // No brief is made for it either, whatever flags a caller passes.
  assert.throws(() => ai.articleBrief(repo.getArticle(live.id), { flags: [] }), /open check/);

  // F9: a reviewed article that was never live is not re-gated when an entry is added; the AI path checks it first.
  const kept = explainer({ title: 'Can a developer keep a cancellation fee?', what_happened: 'A buyer at Bukit Sembunyi Jaya paid a fee.' });
  toReviewed(kept.id);
  const added2 = registers.addRestriction({ edition: 'MY', terms: 'Bukit Sembunyi Jaya', order_text: 'Suppression order over the location.' }, editor, { confirmed: true, now: T });
  assert.equal(added2.ok, true);
  const res9 = await draft(kept.id);
  assert.equal(res9.ok, false, 'an article never checked against the new entry was sent to the AI');
  assert.equal(calls.length, 1);
  assert.ok(openFlags(kept.id).some((f) => f.rule_id === 'REGISTER'), 'the check is now on the article');
  assert.equal(sentAll().includes('Kampung Rahsia Indah') || sentAll().includes('Bukit Sembunyi Jaya'), false);

  // F14: an article linked to a judgment from a source that a person may use but whose text may not go to the AI.
  assert.equal(engine.recordPermission('manual', { permission: 'person_only', ai_allowed: 0, note: 'Editors may enter judgments by hand. No AI use.' }, owner).ok, true);
  const judgmentText = `${'The buyer of a condominium unit paid a booking deposit to the developer, which later cancelled the sale. '.repeat(30)}\nThe court ordered the developer to refund the deposit.`;
  const cid = Number(q.run(
    `INSERT INTO candidates(edition, source_key, citation, case_name, court, text, text_status, text_length, status, created_by, created_at, updated_at)
     VALUES('MY', 'manual', '[2026] MLJU 7777', 'Alpha Homes Sdn Bhd v Beta Developments Sdn Bhd', 'High Court', ?, 'full', ?, 'drafted', 'Test Editor', ?, ?)`,
    judgmentText, judgmentText.length, T.toISOString(), T.toISOString(),
  ).lastInsertRowid);
  const quote = 'The buyer of a condominium unit paid a booking deposit to the developer, which later cancelled the sale.';
  const linked = explainer({ title: 'Can a developer cancel a sale and keep the deposit?', record: `Finding: ${quote}` }, { candidate_id: cid });
  repo.syncAutoFlags(linked.id, { now: T });
  toReviewed(linked.id);
  const res14 = await draft(linked.id);
  assert.equal(res14.ok, false, 'text from a source without AI permission was sent to the AI');
  assert.match(res14.problems.join(' '), /does not allow AI/);
  assert.equal(calls.length, 1);
  // Once the owner records that AI may be used, the same article is drafted.
  assert.equal(engine.recordPermission('manual', { permission: 'auto_allowed', ai_allowed: 1, note: 'AI use agreed for the tests.' }, owner).ok, true);
  const ok14 = await draft(linked.id);
  assert.equal(ok14.ok, true, ok14.error);
  assert.equal(calls.length, 2);
  assert.equal(engine.recordPermission('manual', { permission: 'not_recorded', note: 'Back to the default.' }, owner).ok, true);
  lift(added.restriction.id);
  lift(added2.restriction.id);
});

/* ---------- review finding F13: a register entry holds a judgment whatever edition it is entered under ---------- */

const F13_PARA =
  'The plaintiff, a supplier of building materials, sued the defendant for the unpaid price of goods delivered to a site. ' +
  'The defendant said the goods were defective and that it had paid what was owed. The court heard evidence from both sides. ';
const nswJudgment = (title, fileNo) =>
  `SUPREME COURT OF NEW SOUTH WALES\n${title}\nFile number: ${fileNo}\nJudgment of: JUSTICE EXAMPLE\nDate of judgment: 1 December 2026\n\nREASONS FOR JUDGMENT\n${F13_PARA.repeat(12)}\nThe Court finds for the plaintiff.\n\nORDERS\n1. The defendant pay the plaintiff the price of the goods.\n2. The defendant pay the plaintiff's costs.`;
function fakeAiClient() {
  const calls = [];
  return {
    calls,
    ai: {
      enabled: true,
      create: async (params) => {
        calls.push(params);
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ hook: 'h', title: 'A supplier wins its price', dek: 'd', what_happened: 'w', decision: 'dc', why_it_matters: 'y', limits: 'l', record: 'Finding: x', topic: 'business', procedural_stage: 'decided_first', court_place: 'Sydney' }) }] };
      },
    },
  };
}

test('F13: an Australian order holds the same judgment entered under the MY edition, before any AI call', async () => {
  assert.equal(engine.recordPermission('manual', { permission: 'auto_allowed', ai_allowed: 1, note: 'AI use agreed for the tests.' }, owner).ok, true);
  const added = registers.addRestriction(
    { edition: 'AU', court: 'Supreme Court of NSW', case_ref: '[2026] NSWSC 77', terms: 'Peter Example', order_text: 'Non-publication order: the name of the second defendant.', source: 'Court media list', received_at: '2026-12-01' },
    editor, { confirmed: true, now: T },
  );
  assert.equal(added.ok, true, (added.problems || []).join(' '));
  for (const edition of ['AU', 'MY']) {
    const f = fakeAiClient();
    const text = nswJudgment(`Alpha Pty Ltd v Peter Example [2026] NSWSC 77 (${edition})`, `2026/000${edition === 'AU' ? '77' : '78'}`);
    const res = engine.intakeManual(
      { edition, source_key: 'manual', text, restriction_notice: 'None shown', file_numbers: '2026/00077', parties: 'Alpha Pty Ltd and Peter Example', citation: '[2026] NSWSC 77', case_name: 'Alpha Pty Ltd v Peter Example' },
      editor, { ai: f.ai, now: () => T },
    );
    assert.equal(res.ok, true, (res.problems || []).join(' '));
    if (res.background) await res.background;
    assert.equal(res.blocked, true, `held when entered as ${edition}`);
    const found = JSON.parse(engine.getCandidate(res.candidate.id).gate);
    assert.ok(found.some((x) => x.rule_id === 'REGISTER' && x.severity === 'block'), edition);
    assert.equal(f.calls.length, 0, `nothing went to the AI for ${edition}`);
  }
  lift(added.restriction.id);
  assert.equal(engine.recordPermission('manual', { permission: 'not_recorded', note: 'Back to the default.' }, owner).ok, true);
});

test('F13 near miss: a judgment that matches no entry of any edition is not held, and an article keeps to its own edition', async () => {
  assert.equal(engine.recordPermission('manual', { permission: 'auto_allowed', ai_allowed: 1, note: 'AI use agreed for the tests.' }, owner).ok, true);
  const added = registers.addRestriction(
    { edition: 'AU', court: 'Supreme Court of NSW', case_ref: '[2026] NSWSC 91', terms: 'Quentin Sample', order_text: 'Non-publication order over a witness.', source: 'Court media list', received_at: '2026-12-01' },
    editor, { confirmed: true, now: T },
  );
  assert.equal(added.ok, true);
  const f = fakeAiClient();
  const res = engine.intakeManual(
    { edition: 'MY', source_key: 'manual', text: nswJudgment('Gamma Pty Ltd v Delta Pty Ltd [2026] NSWSC 92', '2026/00092'), restriction_notice: 'None shown', file_numbers: '2026/00092', parties: 'Gamma Pty Ltd and Delta Pty Ltd', citation: '[2026] NSWSC 92', case_name: 'Gamma Pty Ltd v Delta Pty Ltd' },
    editor, { ai: f.ai, now: () => T },
  );
  assert.equal(res.ok, true, (res.problems || []).join(' '));
  if (res.background) await res.background;
  assert.equal(res.blocked, false);
  assert.equal(JSON.parse(engine.getCandidate(res.candidate.id).gate).some((x) => x.rule_id === 'REGISTER'), false);
  // An MY explainer that happens to use the AU entry's words is checked against its own edition's entries only.
  const a = explainer({ title: 'Can a witness be named?', dek: 'Quentin Sample asked.' });
  assert.equal(repo.getFlags(a.id).some((x) => x.rule_id === 'REGISTER'), false);
  lift(added.restriction.id);
  assert.equal(engine.recordPermission('manual', { permission: 'not_recorded', note: 'Back to the default.' }, owner).ok, true);
});

test('F13: the judgment intake form makes the editor choose the edition', async () => {
  const { intakePage } = await import('../src/views/admin-engine.js');
  const page = String(intakePage({ user: editor, csrf: 'x', sources: [{ key: 'manual', name: 'Entered by hand', edition: '*', permission: 'person_only' }], siteEdition: 'MY' }));
  const select = page.match(/<select name="edition"[^>]*>([\s\S]*?)<\/select>/)[1];
  assert.match(select, /^<option value="">Choose<\/option>/);
  assert.doesNotMatch(select, /selected/);
  // A choice made before a refused submission is kept.
  const again = String(intakePage({ user: editor, csrf: 'x', values: { edition: 'AU' }, sources: [], siteEdition: 'MY' }));
  assert.match(again.match(/<select name="edition"[^>]*>([\s\S]*?)<\/select>/)[1], /<option value="AU" selected>/);
});
