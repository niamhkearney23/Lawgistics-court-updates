import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

/*
 * The admin pages for the legal gate and the engine (DESIGN.md "Admin pages"): roles answer 403, every new POST
 * needs the CSRF token, evidence is escaped, and every new page renders for a user allowed to see it.
 */

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-admin-test-'));
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', DEMO_MODE: '0', MAIL_PROVIDER: 'none',
  ADMIN_EMAIL: 'owner@site.test', ADMIN_PASSWORD: 'a-long-owner-password', ADMIN_NAME: 'Owner Person', ANTHROPIC_API_KEY: '',
  LIBRARY_INDEX_URL: 'off', SITE_EDITION: 'MY', ENGINE_EDITIONS: 'MY',
});

const { openDb, q } = await import('../src/db.js');
const { bootstrapAdmin } = await import('../src/auth.js');
const { createApp } = await import('../src/app.js');
const repo = await import('../src/repo.js');
const users = await import('../src/users.js');
const registers = await import('../src/registers.js');
const { config } = await import('../src/config.js');
const engine = await import('../src/engine/index.js');

let server;
let base;
let owner;
let editorUser;
let lawyerUser;
const as = {};
const UA = 'Mozilla/5.0 (test browser)';
const XSS = '<script>alert(1)</script>';

async function signIn(email, password) {
  const body = new URLSearchParams({ email, password });
  const res = await fetch(`${base}/admin/login`, { method: 'POST', redirect: 'manual', body, headers: { 'user-agent': UA, origin: base } });
  assert.equal(res.status, 303, `sign in as ${email}`);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const dash = await fetch(`${base}/admin`, { headers: { 'user-agent': UA, cookie } });
  const csrf = /name="_csrf" value="([^"]+)"/.exec(await dash.text())[1];
  return makeClient(cookie, csrf);
}

function makeClient(cookie, csrf) {
  return {
    cookie,
    csrf,
    async get(p) {
      const res = await fetch(base + p, { redirect: 'manual', headers: { 'user-agent': UA, cookie } });
      return { status: res.status, text: await res.text(), location: res.headers.get('location') };
    },
    async post(p, data = {}, { token = csrf, origin = base } = {}) {
      const body = new URLSearchParams();
      for (const [k, v] of Object.entries(token === null ? data : { _csrf: token, ...data })) for (const x of [].concat(v)) body.append(k, x);
      const res = await fetch(base + p, { method: 'POST', redirect: 'manual', body, headers: { 'user-agent': UA, origin, cookie } });
      return { status: res.status, text: await res.text(), location: res.headers.get('location') };
    },
  };
}

/** An article written by hand, then put at a status directly (the workflow itself is tested elsewhere). */
function makeArticle({ kind = 'court_update', title, status = 'draft', published = false, fields = {}, options = {} } = {}) {
  const a = repo.createArticle({
    kind, title, slug: title, dek: 'A short summary of the decision.', author: 'Desk', topic: 'work', court: 'Industrial Court',
    case_name: 'Alpha Workers Union v Beta Sdn Bhd', case_ref: 'Award 9 of 2026', decision_date: '2026-03-01',
    what_happened: 'An employee said wages were unpaid.', decision: 'The court ordered payment.', why_it_matters: 'It shows how wage claims work.',
    ...fields,
  }, owner, { edition: 'MY', ...options });
  const at = new Date().toISOString();
  q.run('UPDATE articles SET status = ?, published_at = ? WHERE id = ?', status, published ? at : null, a.id);
  return repo.getArticle(a.id);
}

let candidateNo = 0;
function makeCandidate({ status = 'blocked', gate = [] } = {}) {
  const t = new Date().toISOString();
  candidateNo += 1;
  const res = q.run(
    `INSERT INTO candidates(edition, source_key, citation, case_name, court, status, gate, text_status, created_at, updated_at)
     VALUES('MY', 'manual', ?, 'Gamma v Delta', 'High Court', ?, ?, 'full', ?, ?)`,
    `[2026] MLJU ${900 + candidateNo}`, status, JSON.stringify(gate), t, t,
  );
  return Number(res.lastInsertRowid);
}

before(async () => {
  openDb(path.join(dir, 'test.db'));
  bootstrapAdmin();
  owner = users.getUser(q.get('SELECT id FROM users WHERE email = ?', 'owner@site.test').id);
  editorUser = users.createUser({ email: 'editor@site.test', name: 'Editor Person', password: 'a-long-editor-password', role: 'editor' }, owner).user;
  lawyerUser = users.createUser({ email: 'lawyer@site.test', name: 'Lawyer Person', password: 'a-long-lawyer-password', role: 'editor' }, owner).user;
  // Review F21: a password an owner sets is temporary; each person has chosen their own before these tests.
  assert.equal(users.changeOwnPassword(editorUser.id, { current: 'a-long-editor-password', next: 'editor-own-password', repeat: 'editor-own-password' }).ok, true);
  assert.equal(users.changeOwnPassword(lawyerUser.id, { current: 'a-long-lawyer-password', next: 'lawyer-own-password', repeat: 'lawyer-own-password' }).ok, true);
  assert.ok(users.setLawyer(lawyerUser.id, true, 'Advocate and solicitor, practising certificate seen for the tests.', owner).ok);
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  as.owner = await signIn('owner@site.test', 'a-long-owner-password');
  as.editor = await signIn('editor@site.test', 'editor-own-password');
  as.lawyer = await signIn('lawyer@site.test', 'lawyer-own-password');
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('each new page renders for a user allowed to see it', async () => {
  const cand = makeCandidate({ status: 'triaged' });
  const a = makeArticle({ title: 'Pages render for allowed users' });
  const pages = ['/admin/engine', '/admin/engine?status=triaged&edition=MY', '/admin/engine/intake', '/admin/engine/sources', '/admin/engine/rules',
    `/admin/engine/candidates/${cand}`, '/admin/restrictions', '/admin/restrictions?state=all', '/admin/complaints', '/admin/complaints?status=all',
    '/admin/settings', `/admin/articles/${a.id}`, '/admin'];
  for (const p of pages) {
    assert.equal((await as.editor.get(p)).status, 200, `editor reads ${p}`);
    assert.equal((await as.lawyer.get(p)).status, 200, `lawyer reads ${p}`);
    assert.equal((await as.owner.get(p)).status, 200, `owner reads ${p}`);
  }
  const usersPage = await as.owner.get('/admin/users');
  assert.equal(usersPage.status, 200);
  assert.match(usersPage.text, /Lawyer Person/);
  assert.match(usersPage.text, /practising certificate seen for the tests/);
  const rules = await as.editor.get('/admin/engine/rules');
  assert.match(rules.text, /NAME_IN_DRAFT/);
  assert.match(rules.text, /Basis:/);
  // The engine page lists readiness, including the gate and source permissions.
  const engine = await as.editor.get('/admin/engine');
  assert.match(engine.text, /The legal gate applied to existing articles/);
  assert.match(engine.text, /Source permissions recorded/);
  assert.match(engine.text, /Live court updates never checked against the judgment/);
  // Only owners see the Users tab.
  assert.doesNotMatch((await as.editor.get('/admin')).text, /href="\/admin\/users"/);
  assert.match((await as.owner.get('/admin')).text, /href="\/admin\/users"/);
});

test('with no lawyer account the dashboard and the engine say so', async () => {
  assert.ok(users.setLawyer(lawyerUser.id, false, '', owner).ok);
  try {
    for (const p of ['/admin', '/admin/engine']) {
      assert.match((await as.owner.get(p)).text, /No lawyer account\. Stories held for a lawyer cannot move on\./, p);
    }
  } finally {
    assert.ok(users.setLawyer(lawyerUser.id, true, 'Advocate and solicitor, practising certificate seen for the tests.', owner).ok);
  }
  assert.doesNotMatch((await as.owner.get('/admin/engine')).text, /No lawyer account\./);
});

test('an editor gets 403 on lawyer and owner routes, and nothing changes', async () => {
  const a = makeArticle({ title: 'Editor is refused here', status: 'reviewed', published: true });
  const cand = makeCandidate({ status: 'blocked', gate: [{ rule_id: 'CHILD', severity: 'block', flag_type: 'child', message: 'A child.', evidence: 'the child' }] });
  const entry = registers.addRestriction({ edition: 'MY', terms: 'Zebedee Quux', source: 'Court list' }, owner, { confirmed: true }).restriction;
  const before = { users: q.get('SELECT COUNT(*) AS n FROM users').n, org: repo.getSetting('org_name', '') };

  const refused = [
    ['get', '/admin/users'],
    ['post', '/admin/users', { name: 'New Person', email: 'new@site.test', password: 'a-long-new-password', role: 'owner' }],
    ['post', `/admin/users/${editorUser.id}/role`, { role: 'owner' }],
    ['post', `/admin/users/${editorUser.id}/lawyer`, { is_lawyer: '1', lawyer_note: 'I say so.' }],
    ['post', `/admin/users/${owner.id}/active`, { active: '0' }],
    ['post', '/admin/settings', { org_name: 'Changed by an editor' }],
    ['post', '/admin/settings/engine', { engine_daily_limit: '20' }],
    ['post', '/admin/engine/sources/manual', { permission: 'person_only', note: 'Editor says so.' }],
    ['post', '/admin/engine/apply-gate', { confirm: '1', seen: 'x' }],
    ['post', `/admin/engine/candidates/${cand}/release`, { note: 'Fine.', may_not_publish: 'Nothing further' }],
    ['post', `/admin/restrictions/${entry.id}/expiry`, { expires_at: '2099-01-01' }],
    ['post', `/admin/restrictions/${entry.id}/remove`, { note: 'Editor removes it.' }],
    ['post', '/admin/restrictions/preview', { edition: 'MY', terms: 'Someone Else', expires_at: '2099-01-01' }],
    ['post', '/admin/restrictions', { edition: 'MY', terms: 'Someone Else', expires_at: '2099-01-01', confirm: '1' }],
    ['post', `/admin/articles/${a.id}/reslug`, { slug: 'a-new-address' }],
  ];
  for (const [method, p, data] of refused) {
    const res = method === 'get' ? await as.editor.get(p) : await as.editor.post(p, data);
    assert.equal(res.status, 403, `editor ${method} ${p}`);
  }
  // The same lawyer-only routes refuse an owner who is not a lawyer.
  for (const [p, data] of [
    [`/admin/engine/candidates/${cand}/release`, { note: 'Fine.', may_not_publish: 'Nothing further' }],
    [`/admin/restrictions/${entry.id}/expiry`, { expires_at: '2099-01-01' }],
    [`/admin/restrictions/${entry.id}/remove`, { note: 'Owner removes it.' }],
    [`/admin/articles/${a.id}/reslug`, { slug: 'a-new-address' }],
  ]) assert.equal((await as.owner.post(p, data)).status, 403, `owner (not a lawyer) ${p}`);
  // A lawyer who is not an owner is refused the owner routes.
  assert.equal((await as.lawyer.get('/admin/users')).status, 403);
  assert.equal((await as.lawyer.post('/admin/settings', { org_name: 'Changed by a lawyer' })).status, 403);

  assert.equal(q.get('SELECT COUNT(*) AS n FROM users').n, before.users);
  assert.equal(users.getUser(editorUser.id).role, 'editor');
  assert.equal(users.getUser(editorUser.id).is_lawyer, 0);
  assert.equal(users.getUser(owner.id).active, 1);
  assert.equal(repo.getSetting('org_name', ''), before.org);
  assert.equal(repo.getSetting('engine_daily_limit', ''), '');
  assert.equal(q.get(`SELECT permission FROM judgment_sources WHERE key = 'manual'`).permission, 'not_recorded');
  assert.equal(repo.getSetting(repo.GATE_APPLIED_SETTING, ''), '');
  assert.equal(q.get('SELECT status FROM candidates WHERE id = ?', cand).status, 'blocked');
  const after = registers.getRestriction(entry.id);
  assert.equal(after.removed_at, null);
  assert.equal(after.expires_at, null);
  assert.equal(repo.getArticle(a.id).slug, a.slug);
  assert.equal(q.get(`SELECT COUNT(*) AS n FROM restrictions WHERE terms = 'Someone Else'`).n, 0);

  // Settings stay readable to an editor, as a read-only form.
  const settings = await as.editor.get('/admin/settings');
  assert.equal(settings.status, 200);
  assert.match(settings.text, /<fieldset disabled>/);
  assert.match(settings.text, /Only an owner can change settings/);
});

test('only a lawyer resolves a lawyer-level check; anyone resolves a warn check', async () => {
  const a = makeArticle({ title: 'Checks and who resolves them' });
  const lawyerFlag = repo.addFlag(a.id, 'complaint', 'A letter arrived.', owner, { severity: 'lawyer' }).flag_id;
  const warnFlag = repo.addFlag(a.id, 'other', 'Read it again.', owner, { severity: 'warn' }).flag_id;

  let res = await as.owner.post(`/admin/articles/${a.id}/flags/${lawyerFlag}/resolve`, { note: 'Owner says fine.' });
  assert.equal(res.status, 403, 'an owner who is not a lawyer is refused');
  assert.match(res.text, /Only a lawyer can resolve this check/);
  res = await as.editor.post(`/admin/articles/${a.id}/flags/${lawyerFlag}/resolve`, { note: 'Editor says fine.' });
  assert.equal(res.status, 403);
  assert.equal(repo.getFlags(a.id).find((f) => f.id === lawyerFlag).resolved, 0);

  // The editor page shows the lawyer-only resolve form to lawyers only.
  const forEditor = await as.editor.get(`/admin/articles/${a.id}`);
  assert.match(forEditor.text, /Only a lawyer can resolve this\./);
  assert.doesNotMatch(forEditor.text, new RegExp(`flags/${lawyerFlag}/resolve`));
  assert.match(forEditor.text, new RegExp(`flags/${warnFlag}/resolve`));
  assert.match((await as.lawyer.get(`/admin/articles/${a.id}`)).text, new RegExp(`flags/${lawyerFlag}/resolve`));

  res = await as.editor.post(`/admin/articles/${a.id}/flags/${warnFlag}/resolve`, { note: 'Read again, fine.' });
  assert.equal(res.status, 303);
  res = await as.lawyer.post(`/admin/articles/${a.id}/flags/${lawyerFlag}/resolve`, { note: 'Read the letter; nothing to change.' });
  assert.equal(res.status, 303);
  const flags = repo.getFlags(a.id);
  assert.equal(flags.find((f) => f.id === lawyerFlag).resolved, 1);
  assert.equal(flags.find((f) => f.id === lawyerFlag).resolved_by, 'Lawyer Person');
  assert.equal(flags.find((f) => f.id === warnFlag).resolved, 1);
});

test('the manual check form never offers a severity below the floor, and the server holds to it', async () => {
  const a = makeArticle({ title: 'Raising checks by hand' });
  const page = (await as.editor.get(`/admin/articles/${a.id}`)).text;
  for (const type of ['child', 'complaint', 'suppression_order', 'register_match', 'image_identity']) {
    assert.match(page, new RegExp(`value="${type}:lawyer"`), `${type} is offered at lawyer level`);
    assert.doesNotMatch(page, new RegExp(`value="${type}:warn"`), `${type} is never offered as warn`);
  }
  assert.match(page, /value="other:warn"/);
  // A forged choice below the floor is raised as lawyer.
  let res = await as.editor.post(`/admin/articles/${a.id}/flags`, { flag_choice: 'child:warn', note: 'A child may be named.', evidence: 'the boy' });
  assert.equal(res.status, 303);
  let f = repo.getFlags(a.id).find((x) => !x.auto && x.flag_type === 'child');
  assert.equal(f.severity, 'lawyer');
  // An unknown severity is raised as lawyer too.
  res = await as.editor.post(`/admin/articles/${a.id}/flags`, { flag_choice: 'other:nothing', note: 'Unknown severity.' });
  assert.equal(res.status, 303);
  f = repo.getFlags(a.id).find((x) => !x.auto && x.flag_type === 'other');
  assert.equal(f.severity, 'lawyer');
});

test('evidence with markup is escaped on the article, the engine and the candidate pages', async () => {
  const a = makeArticle({ title: 'Evidence escaping' });
  let res = await as.editor.post(`/admin/articles/${a.id}/flags`, { flag_choice: 'other:warn', note: `Note ${XSS}`, evidence: `<b>bold</b>${XSS}` });
  assert.equal(res.status, 303);
  const page = (await as.editor.get(`/admin/articles/${a.id}`)).text;
  assert.match(page, /&lt;b&gt;bold&lt;\/b&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(page, /<script>alert\(1\)<\/script>/);
  assert.doesNotMatch(page, /<b>bold<\/b>/);

  const cand = makeCandidate({ status: 'blocked', gate: [{ rule_id: 'CHILD', severity: 'block', flag_type: 'child', message: `Message ${XSS}`, evidence: `<img src=x onerror=alert(1)>${XSS}` }] });
  for (const p of [`/admin/engine?status=blocked`, `/admin/engine/candidates/${cand}`]) {
    res = await as.lawyer.get(p);
    assert.equal(res.status, 200);
    assert.match(res.text, /&lt;img src=x onerror=alert\(1\)&gt;/, p);
    assert.doesNotMatch(res.text, /<img src=x/, p);
    assert.doesNotMatch(res.text, /<script>alert\(1\)<\/script>/, p);
  }
  // A candidate whose stored findings cannot be read is shown as held, not as clean.
  const broken = makeCandidate({ status: 'blocked' });
  q.run(`UPDATE candidates SET gate = '{not json' WHERE id = ?`, broken);
  assert.match((await as.editor.get(`/admin/engine/candidates/${broken}`)).text, /stored findings could not be read/);
});

test('CSRF is required on every new POST', async () => {
  const a = makeArticle({ kind: 'explainer', title: 'CSRF on every form', status: 'published', published: true });
  const flag = repo.addFlag(a.id, 'other', 'A check.', owner, { severity: 'warn' }).flag_id;
  const cand = makeCandidate({ status: 'blocked' });
  const entry = registers.addRestriction({ edition: 'MY', terms: 'Quentin Csrfson', source: 'Court list' }, owner, { confirmed: true }).restriction;
  const complaint = registers.logComplaint({ kind: 'correction_request', summary: 'A word is wrong.' }, owner).complaint;
  const posts = [
    [`/admin/articles/${a.id}/takedown`, { reason: 'Test.' }],
    [`/admin/articles/${a.id}/judgment`, { text: 'x' }],
    [`/admin/articles/${a.id}/reslug`, { slug: 'new' }],
    [`/admin/articles/${a.id}/image/apply`, { revision_kind: 'update', revision_note: 'New photograph.' }],
    [`/admin/articles/${a.id}/image/discard`, {}],
    [`/admin/articles/${a.id}/flags`, { flag_choice: 'other:warn', note: 'x' }],
    [`/admin/articles/${a.id}/flags/${flag}/resolve`, { note: 'x' }],
    ['/admin/engine/run', { edition: 'MY', dry_run: '1' }],
    ['/admin/engine/apply-gate', { confirm: '1' }],
    [`/admin/engine/candidates/${cand}/draft`, {}],
    [`/admin/engine/candidates/${cand}/dismiss`, { reason: 'x' }],
    [`/admin/engine/candidates/${cand}/release`, { note: 'x', may_not_publish: 'x' }],
    ['/admin/engine/intake', { edition: 'MY', text: 'x' }],
    ['/admin/engine/sources/manual', { permission: 'person_only', note: 'x' }],
    ['/admin/restrictions/preview', { edition: 'MY', terms: 'Someone' }],
    ['/admin/restrictions', { edition: 'MY', terms: 'Someone', confirm: '1' }],
    [`/admin/restrictions/${entry.id}/expiry`, { expires_at: '2099-01-01' }],
    [`/admin/restrictions/${entry.id}/remove`, { note: 'x' }],
    ['/admin/complaints', { kind: 'other', summary: 'x' }],
    [`/admin/complaints/${complaint.id}/close`, { action: 'x' }],
    ['/admin/users', { name: 'X', email: 'x@site.test', password: 'a-long-password-x', role: 'editor' }],
    [`/admin/users/${editorUser.id}/role`, { role: 'owner' }],
    [`/admin/users/${editorUser.id}/lawyer`, { is_lawyer: '1', lawyer_note: 'x' }],
    [`/admin/users/${editorUser.id}/active`, { active: '0' }],
    ['/admin/settings', { org_name: 'x' }],
    ['/admin/settings/engine', { engine_daily_limit: '5' }],
  ];
  for (const [p, data] of posts) {
    for (const client of [as.owner, as.lawyer]) {
      assert.equal((await client.post(p, data, { token: 'wrong' })).status, 403, `bad token: ${p}`);
      assert.equal((await client.post(p, data, { token: null })).status, 403, `no token: ${p}`);
    }
    assert.equal((await as.owner.post(p, data, { origin: 'https://evil.test' })).status, 403, `cross-site: ${p}`);
  }
  // Nothing went through.
  assert.equal(repo.getArticle(a.id).status, 'published');
  assert.equal(repo.getFlags(a.id).find((f) => f.id === flag).resolved, 0);
  assert.equal(q.get('SELECT status FROM candidates WHERE id = ?', cand).status, 'blocked');
  assert.equal(registers.getRestriction(entry.id).removed_at, null);
  assert.equal(registers.getComplaint(complaint.id).status, 'open');
  assert.equal(users.getUser(editorUser.id).role, 'editor');
  assert.equal(users.getUser(editorUser.id).active, 1);
  assert.equal(repo.getSetting('org_name', ''), '');
  assert.equal(repo.getSetting(repo.GATE_APPLIED_SETTING, ''), '');
  // The image upload takes its token in a header.
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const up = await fetch(`${base}/admin/articles/${a.id}/image`, { method: 'POST', body: png, headers: { 'user-agent': UA, origin: base, cookie: as.owner.cookie, 'content-type': 'image/png', 'x-csrf': 'wrong' } });
  assert.equal(up.status, 403);
});

test('take down, then a lawyer gives the article a new address', async () => {
  const a = makeArticle({ title: 'Taken down and given a new address', status: 'published', published: true });
  let res = await as.editor.post(`/admin/articles/${a.id}/takedown`, { reason: '' });
  assert.equal(res.status, 422);
  res = await as.editor.post(`/admin/articles/${a.id}/takedown`, { reason: 'A reader wrote in about a name.' });
  assert.equal(res.status, 303);
  assert.equal(repo.getArticle(a.id).status, 'reviewed');
  const page = (await as.lawyer.get(`/admin/articles/${a.id}`)).text;
  assert.match(page, /reslug/);
  assert.match((await as.editor.get(`/admin/articles/${a.id}`)).text, /Only a lawyer can give it a new address\./);
  res = await as.editor.post(`/admin/articles/${a.id}/reslug`, { slug: 'wage-ruling' });
  assert.equal(res.status, 403);
  res = await as.lawyer.post(`/admin/articles/${a.id}/reslug`, { slug: 'wage-ruling-explained' });
  assert.equal(res.status, 303);
  assert.equal(repo.getArticle(a.id).slug, 'wage-ruling-explained');
  assert.ok(repo.slugGone(a.slug), 'the old address answers gone');
});

test('a new photograph for a live article waits for a correction or update note', async () => {
  const a = makeArticle({ kind: 'explainer', title: 'Photograph on a live explainer', status: 'published', published: true });
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const up = await fetch(`${base}/admin/articles/${a.id}/image`, { method: 'POST', body: png, headers: { 'user-agent': UA, origin: base, cookie: as.editor.cookie, 'content-type': 'image/png', 'x-csrf': as.editor.csrf } });
  assert.equal(up.status, 200);
  assert.deepEqual(await up.json(), { ok: true, pending: true });
  assert.equal(repo.getArticle(a.id).image_path, '', 'not shown yet');
  const page = (await as.editor.get(`/admin/articles/${a.id}`)).text;
  assert.match(page, /New photograph, not shown yet/);
  let res = await as.editor.post(`/admin/articles/${a.id}/image/apply`, {});
  assert.equal(res.status, 422);
  assert.equal(repo.getArticle(a.id).image_path, '');
  res = await as.editor.post(`/admin/articles/${a.id}/image/apply`, { revision_kind: 'update', revision_note: 'The photograph has been replaced.' });
  assert.equal(res.status, 303);
  assert.match(repo.getArticle(a.id).image_path, new RegExp(`^/media/${a.id}-[0-9a-f]{12}\\.png$`));
  assert.ok(repo.getRevisions(a.id).some((r) => r.note === 'The photograph has been replaced.'));
  // Discarding when nothing waits is harmless.
  assert.equal((await as.editor.post(`/admin/articles/${a.id}/image/discard`, {})).status, 303);
});

test('F20: an uploaded photograph is public only while it is the photograph of an article readers can see', async () => {
  const a = makeArticle({ kind: 'explainer', title: 'A photograph that comes down' });
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const up = await fetch(`${base}/admin/articles/${a.id}/image`, { method: 'POST', body: png, headers: { 'user-agent': UA, origin: base, cookie: as.editor.cookie, 'content-type': 'image/png', 'x-csrf': as.editor.csrf } });
  assert.equal(up.status, 200);
  const file = repo.getArticle(a.id).image_path;
  assert.match(file, /^\/media\//);
  const media = async (headers = {}) => {
    const res = await fetch(base + file, { headers: { 'user-agent': UA, ...headers } });
    await res.arrayBuffer();
    return { status: res.status, cache: res.headers.get('cache-control'), type: res.headers.get('content-type'), etag: res.headers.get('etag') };
  };

  // A draft's photograph: signed-in users only, never stored by a cache.
  assert.equal((await media()).status, 404);
  const own = await media({ cookie: as.editor.cookie });
  assert.equal(own.status, 200);
  assert.equal(own.cache, 'private, no-store');

  // Live: public, and a cache must ask again before each use.
  q.run(`UPDATE articles SET status = 'published', published_at = ? WHERE id = ?`, new Date().toISOString(), a.id);
  const live = await media();
  assert.equal(live.status, 200);
  assert.equal(live.type, 'image/png');
  assert.equal(live.cache, 'public, no-cache');

  // Taken down: gone for readers at once, even for a cache revalidating its copy.
  assert.equal(repo.takeDown(a.id, editorUser, 'A reader asked us to check the photograph.').ok, true);
  assert.equal((await media()).status, 404);
  assert.equal((await media({ 'if-none-match': live.etag })).status, 404);
  assert.equal((await media({ cookie: as.editor.cookie })).status, 200, 'still there for the newsroom');

  // Live again, then the photograph removed: gone for readers.
  q.run(`UPDATE articles SET status = 'published' WHERE id = ?`, a.id);
  assert.equal((await media()).status, 200);
  assert.equal(repo.setArticleImage(a.id, '', editorUser).ok, true);
  assert.equal((await media()).status, 404);
});

test('F20: a new photograph waiting for its note on a live article is not public', async () => {
  const a = makeArticle({ kind: 'explainer', title: 'A photograph that waits', status: 'published', published: true });
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24)]);
  const up = await fetch(`${base}/admin/articles/${a.id}/image`, { method: 'POST', body: png, headers: { 'user-agent': UA, origin: base, cookie: as.editor.cookie, 'content-type': 'image/png', 'x-csrf': as.editor.csrf } });
  assert.deepEqual(await up.json(), { ok: true, pending: true });
  const waiting = repo.getSetting(`image_pending_${a.id}`);
  assert.match(waiting, /^\/media\//);
  const anon = await fetch(base + waiting, { headers: { 'user-agent': UA } });
  await anon.arrayBuffer();
  assert.equal(anon.status, 404);
});

test('a court update without a judgment offers the paste form, and a bad paste is refused', async () => {
  const a = makeArticle({ title: 'Paste the judgment here' });
  const page = (await as.editor.get(`/admin/articles/${a.id}`)).text;
  assert.match(page, /Run the legal gate on the judgment/);
  const res = await as.editor.post(`/admin/articles/${a.id}/judgment`, { source_key: 'manual', restriction_notice: 'None shown', file_numbers: '', parties: '', text: `Too short ${XSS}` });
  assert.equal(res.status, 422);
  assert.doesNotMatch(res.text, /<script>alert\(1\)<\/script>/, 'the pasted text is shown back escaped');
  assert.equal(repo.getArticle(a.id).candidate_id, null);
});

test('social drafts the legal gate holds cannot be marked reviewed', async () => {
  const a = makeArticle({ kind: 'explainer', title: 'Social draft held by the gate', status: 'reviewed' });
  repo.upsertSocialDraft(a.id, 'en', 'caption', 'A caption.', { origin: 'template', translated: true });
  q.run(`UPDATE social_drafts SET gate = ? WHERE article_id = ? AND format = 'caption'`,
    JSON.stringify([{ rule_id: 'NAME_IN_DRAFT', severity: 'block', flag_type: 'private_names', message: 'A name.', evidence: `<i>${XSS}</i>` }]), a.id);
  const page = await as.editor.get(`/admin/articles/${a.id}/social?lang=en`);
  assert.equal(page.status, 200);
  assert.match(page.text, /name="mark_reviewed" value="1" disabled/);
  assert.doesNotMatch(page.text, /<script>alert\(1\)<\/script>/);
  // The server gates the text again on save: text that matches the register stays unreviewed.
  assert.ok(registers.addRestriction({ edition: 'MY', terms: 'Cornelius Heldmann', source: 'Court list' }, owner, { confirmed: true }).ok);
  const res = await as.editor.post(`/admin/articles/${a.id}/social/save`, { lang: 'en', format: 'caption', content: 'A caption about Cornelius Heldmann.', mark_reviewed: '1' });
  assert.equal(res.status, 422);
  assert.notEqual(repo.getSocialDraft(a.id, 'en', 'caption').review_status, 'reviewed');
});

test('the register: preview first, then the tick, with the key of what was previewed', async () => {
  const values = { edition: 'MY', terms: 'Wilhelmina Registerova', order_text: 'Name not to be published.', source: 'Court media list', received_at: '2026-12-01' };
  let res = await as.editor.post('/admin/restrictions/preview', values);
  assert.equal(res.status, 200);
  const key = /name="preview_key" value="([^"]+)"/.exec(res.text)[1];
  assert.match(res.text, /Add to the register/);
  // Without the key, or with the entry changed after the preview, it is not saved.
  res = await as.editor.post('/admin/restrictions', { ...values, confirm: '1' });
  assert.equal(res.status, 422);
  res = await as.editor.post('/admin/restrictions', { ...values, terms: 'Somebody Different', preview_key: key, confirm: '1' });
  assert.equal(res.status, 422);
  // Without the tick, it is not saved.
  res = await as.editor.post('/admin/restrictions', { ...values, preview_key: key });
  assert.equal(res.status, 422);
  assert.equal(q.get(`SELECT COUNT(*) AS n FROM restrictions WHERE terms = 'Wilhelmina Registerova'`).n, 0);
  res = await as.editor.post('/admin/restrictions', { ...values, preview_key: key, confirm: '1' });
  assert.equal(res.status, 303);
  const row = q.get(`SELECT * FROM restrictions WHERE terms = 'Wilhelmina Registerova'`);
  assert.ok(row);
  assert.equal(row.added_by, 'Editor Person');
  // A lawyer sets an expiry and removes it.
  res = await as.lawyer.post(`/admin/restrictions/${row.id}/expiry`, { expires_at: '2099-06-30' });
  assert.equal(res.status, 303);
  assert.equal(registers.getRestriction(row.id).expires_at, '2099-06-30');
  res = await as.lawyer.post(`/admin/restrictions/${row.id}/remove`, { note: '' });
  assert.equal(res.status, 422);
  res = await as.lawyer.post(`/admin/restrictions/${row.id}/remove`, { note: 'The order was lifted.' });
  assert.equal(res.status, 303);
  assert.ok(registers.getRestriction(row.id).removed_at);
});

test('complaints: a court order takes the article down and opens a register entry to complete', async () => {
  const a = makeArticle({ title: 'Complained about by order', status: 'published', published: true });
  let res = await as.editor.post('/admin/complaints', { kind: 'court_order', article_id: String(a.id), summary: `Order of 1 December ${XSS}`, from_name: 'The court', received_at: '2026-12-01' });
  assert.equal(res.status, 303);
  assert.match(res.location, /^\/admin\/restrictions\?complaint=\d+&msg=complaint_prefill#add$/);
  assert.notEqual(repo.getArticle(a.id).status, 'published', 'the article came down');
  assert.ok(repo.getFlags(a.id).some((f) => f.flag_type === 'complaint' && f.severity === 'lawyer' && !f.resolved));
  const page = await as.editor.get(res.location.replace(/#.*$/, ''));
  assert.equal(page.status, 200);
  assert.match(page.text, /Made from complaint \d+/);
  assert.match(page.text, /Order of 1 December &lt;script&gt;/);
  assert.doesNotMatch(page.text, /<script>alert\(1\)<\/script>/);
  // Every A37 kind is offered.
  const form = (await as.editor.get('/admin/complaints')).text;
  for (const k of ['court_order', 'suppression_or_nonpublication', 'lawyer_letter', 'correction_request', 'takedown_request', 'other']) assert.match(form, new RegExp(`value="${k}"`));
  // A correction request goes to the log and can be closed.
  res = await as.editor.post('/admin/complaints', { kind: 'correction_request', summary: 'A date is wrong.' });
  assert.equal(res.status, 303);
  const id = Number(/complaint-(\d+)/.exec(res.location)[1]);
  res = await as.editor.post(`/admin/complaints/${id}/close`, { action: 'Date corrected.' });
  assert.equal(res.status, 303);
  assert.equal(registers.getComplaint(id).status, 'closed');
});

test('a lawyer releases a held candidate; "What may not be published" is required', async () => {
  const cand = makeCandidate({ status: 'blocked', gate: [{ rule_id: 'CHILD', severity: 'block', flag_type: 'child', message: 'A child is named.', evidence: 'the girl', cond_key: 'child' }] });
  const page = await as.lawyer.get(`/admin/engine/candidates/${cand}`);
  assert.match(page.text, /What may not be published/);
  // The release form posts the key of each block finding the page shows (F11).
  const shownKeys = (text) => [...text.matchAll(/name="seen_key" value="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
  assert.deepEqual(shownKeys(page.text), ['CHILD:child']);
  assert.match((await as.editor.get(`/admin/engine/candidates/${cand}`)).text, /Only a lawyer can release this\./);
  let res = await as.lawyer.post(`/admin/engine/candidates/${cand}/release`, { note: 'The child is not named in what we write.', may_not_publish: '' });
  assert.equal(res.status, 422);
  assert.equal(q.get('SELECT status FROM candidates WHERE id = ?', cand).status, 'blocked');
  const release = { note: 'The child is not named in what we write.', may_not_publish: 'The girl\nHer school', instruction: '' };
  // The gate runs again at release and finds what the page never showed (this candidate has no text and its source
  // no recorded permission): the release is refused, and the page now shows those findings (F11).
  res = await as.lawyer.post(`/admin/engine/candidates/${cand}/release`, { ...release, seen_key: 'CHILD:child' });
  assert.equal(res.status, 422);
  assert.match(res.text, /found something new/);
  assert.equal(q.get('SELECT status FROM candidates WHERE id = ?', cand).status, 'blocked');
  assert.equal(q.get('SELECT released_keys FROM candidates WHERE id = ?', cand).released_keys, '[]');
  // The keys the page first showed still do not cover them; the keys the page shows now do.
  res = await as.lawyer.post(`/admin/engine/candidates/${cand}/release`, { ...release, seen_key: 'CHILD:child' });
  assert.equal(res.status, 422);
  const nowShown = shownKeys(res.text);
  // The gate ran again: the candidate has no text and its source no recorded permission, and those are what it shows.
  assert.deepEqual(nowShown.map((k) => k.split(':')[0]).sort(), ['NO_TEXT', 'SOURCE']);
  res = await as.lawyer.post(`/admin/engine/candidates/${cand}/release`, { ...release, seen_key: nowShown });
  assert.equal(res.status, 303);
  const c = q.get('SELECT * FROM candidates WHERE id = ?', cand);
  assert.equal(c.status, 'triaged');
  assert.equal(c.released_by, 'Lawyer Person');
  assert.ok(q.get('SELECT id FROM restrictions WHERE candidate_id = ?', cand), 'the release is on the register');
  // Dismissing needs a reason.
  const other = makeCandidate({ status: 'triaged' });
  assert.equal((await as.editor.post(`/admin/engine/candidates/${other}/dismiss`, { reason: '' })).status, 422);
  assert.equal((await as.editor.post(`/admin/engine/candidates/${other}/dismiss`, { reason: 'Not of interest.' })).status, 303);
  assert.equal(q.get('SELECT status FROM candidates WHERE id = ?', other).status, 'dismissed');
});

test('intake refuses a source with no recorded permission; an owner records one', async () => {
  let res = await as.editor.post('/admin/engine/intake', { edition: 'MY', source_key: 'manual', restriction_notice: 'None shown', file_numbers: 'None shown', parties: 'A v B', text: 'x'.repeat(3000) });
  assert.equal(res.status, 422);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM candidates WHERE created_by = ?', 'Editor Person').n, 0);
  res = await as.owner.post('/admin/engine/sources/manual', { permission: 'person_only', note: '' });
  assert.equal(res.status, 422);
  res = await as.owner.post('/admin/engine/sources/manual', { permission: 'person_only', note: 'Editors enter judgments they hold a copy of.' });
  assert.equal(res.status, 303);
  const src = q.get(`SELECT * FROM judgment_sources WHERE key = 'manual'`);
  assert.equal(src.permission, 'person_only');
  assert.equal(src.permission_by, 'Owner Person');
  assert.equal(src.ai_allowed, 0, 'AI stays off unless ticked');
  assert.match((await as.editor.get('/admin/engine/intake')).text, /value="manual"/);
});

test('users: an owner adds a user and records a lawyer only with a note', async () => {
  let res = await as.owner.post('/admin/users', { name: 'Third Person', email: 'third@site.test', password: 'short', role: 'editor' });
  assert.equal(res.status, 422);
  res = await as.owner.post('/admin/users', { name: 'Third Person', email: 'third@site.test', password: 'a-long-third-password', role: 'editor' });
  assert.equal(res.status, 303);
  const third = q.get(`SELECT id FROM users WHERE email = 'third@site.test'`);
  res = await as.owner.post(`/admin/users/${third.id}/lawyer`, { is_lawyer: '1', lawyer_note: '' });
  assert.equal(res.status, 422);
  assert.equal(users.getUser(third.id).is_lawyer, 0);
  res = await as.owner.post(`/admin/users/${third.id}/lawyer`, { is_lawyer: '1', lawyer_note: 'Practising certificate seen on 6 December 2026.' });
  assert.equal(res.status, 303);
  assert.equal(users.getUser(third.id).is_lawyer, 1);
  res = await as.owner.post(`/admin/users/${third.id}/active`, { active: '0' });
  assert.equal(res.status, 303);
  assert.equal(users.getUser(third.id).active, 0);
});

/** Sign in without following the redirect, and take the CSRF token from the password page (which every account may open). */
async function signInAt(email, password) {
  const body = new URLSearchParams({ email, password });
  const res = await fetch(`${base}/admin/login`, { method: 'POST', redirect: 'manual', body, headers: { 'user-agent': UA, origin: base } });
  if (res.status !== 303) return { status: res.status };
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const page = await fetch(`${base}/admin/password`, { redirect: 'manual', headers: { 'user-agent': UA, cookie } });
  const csrf = /name="_csrf" value="([^"]+)"/.exec(await page.text())[1];
  return { status: 303, ...makeClient(cookie, csrf) };
}

test('F21: an account an owner made is not a lawyer, and opens nothing but its password page, until the person chooses their own password', async () => {
  // The owner makes the account and records it as a lawyer, so the owner knows the temporary password.
  let res = await as.owner.post('/admin/users', { name: 'Fourth Lawyer', email: 'fourth@site.test', password: 'temporary-fourth-pass', role: 'editor' });
  assert.equal(res.status, 303);
  const fourth = users.getUser(q.get(`SELECT id FROM users WHERE email = 'fourth@site.test'`).id);
  res = await as.owner.post(`/admin/users/${fourth.id}/lawyer`, { is_lawyer: '1', lawyer_note: 'Practising certificate seen on 12 December 2026.' });
  assert.equal(res.status, 303);
  assert.equal(users.getUser(fourth.id).is_lawyer, 1);
  assert.equal(users.isLawyer(users.getUser(fourth.id)), false, 'recorded, but not in effect while the password is one an owner set');
  assert.match((await as.owner.get('/admin/users')).text, /not in effect yet/);
  // An owner cannot make the account again to set a new password on it.
  res = await as.owner.post('/admin/users', { name: 'Fourth Again', email: 'fourth@site.test', password: 'another-owner-pass', role: 'editor' });
  assert.equal(res.status, 422);
  assert.match(res.text, /already exists/);

  // Whoever signs in with the temporary password reaches nothing but the password page.
  const a = makeArticle({ title: 'A check only a lawyer clears, under a temporary password' });
  const fid = repo.addFlag(a.id, 'complaint', 'A letter arrived.', owner, { severity: 'lawyer' }).flag_id;
  const cand = makeCandidate();
  const temp = await signInAt('fourth@site.test', 'temporary-fourth-pass');
  assert.equal(temp.status, 303);
  for (const p of ['/admin', `/admin/articles/${a.id}`, '/admin/restrictions', `/admin/engine/candidates/${cand}`, '/admin/settings']) {
    const got = await temp.get(p);
    assert.equal(got.status, 303, p);
    assert.equal(got.location, '/admin/password', p);
  }
  const registerRows = q.get('SELECT COUNT(*) AS n FROM restrictions').n;
  for (const [p, data] of [
    [`/admin/articles/${a.id}/flags/${fid}/resolve`, { note: 'Cleared with the password an owner set.' }],
    [`/admin/engine/candidates/${cand}/release`, { note: 'Released.', may_not_publish: 'Nothing.' }],
    ['/admin/restrictions', { court: 'High Court', terms: 'Somebody', order_text: 'An order.', confirm: '1' }],
    [`/admin/articles/${a.id}/takedown`, { note: 'Down.' }],
  ]) {
    const got = await temp.post(p, data);
    assert.equal(got.status, 303, p);
    assert.equal(got.location, '/admin/password', p);
  }
  const upload = await fetch(`${base}/admin/articles/${a.id}/image`, {
    method: 'POST', body: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]), headers: { 'user-agent': UA, origin: base, cookie: temp.cookie, 'x-csrf': temp.csrf },
  });
  assert.equal(upload.status, 403);
  assert.equal(repo.getFlags(a.id).find((f) => f.id === fid).resolved, 0);
  assert.equal(engine.getCandidate(cand).status, 'blocked');
  assert.equal(q.get('SELECT COUNT(*) AS n FROM restrictions').n, registerRows);
  assert.equal(repo.getArticle(a.id).image_path || '', '');
  // The library refuses too, whoever calls it.
  const direct = repo.resolveFlag(a.id, fid, 'Cleared directly.', users.getUser(fourth.id));
  assert.equal(direct.forbidden, true);
  assert.equal(engine.releaseCandidate(cand, { note: 'Released.', may_not_publish: 'Nothing.' }, users.getUser(fourth.id)).forbidden, true);

  const page = await temp.get('/admin/password');
  assert.equal(page.status, 200);
  assert.match(page.text, /Choose your own password/);
  assert.match(page.text, /Your account is recorded as a lawyer/);
  assert.doesNotMatch(page.text, /aria-label="Workspace"/, 'no tabs while the password is temporary');
  // Signing out still works.
  res = await temp.post('/admin/logout');
  assert.equal(res.status, 303);
  assert.equal(res.location, '/admin/login');
});

test('F21: choosing a password needs the one given and a new one typed twice; then the given one stops working and other sessions end', async () => {
  const fourthId = q.get(`SELECT id FROM users WHERE email = 'fourth@site.test'`).id;
  const first = await signInAt('fourth@site.test', 'temporary-fourth-pass');
  const second = await signInAt('fourth@site.test', 'temporary-fourth-pass');
  const tries = [
    [{ current: 'not-the-password', next: 'fourths-own-password', repeat: 'fourths-own-password' }, /Your current password is not right/],
    [{ current: 'temporary-fourth-pass', next: 'short', repeat: 'short' }, /at least 12 characters/],
    [{ current: 'temporary-fourth-pass', next: 'fourths-own-password', repeat: 'fourths-other-password' }, /are not the same/],
    [{ current: 'temporary-fourth-pass', next: 'temporary-fourth-pass', repeat: 'temporary-fourth-pass' }, /different from the one you were given/],
  ];
  for (const [data, problem] of tries) {
    const res = await first.post('/admin/password', data);
    assert.equal(res.status, 422);
    assert.match(res.text, problem);
  }
  assert.equal(users.isLawyer(users.getUser(fourthId)), false);
  // Without the CSRF token nothing changes.
  assert.equal((await first.post('/admin/password', { current: 'temporary-fourth-pass', next: 'fourths-own-password', repeat: 'fourths-own-password' }, { token: null })).status, 403);

  let res = await first.post('/admin/password', { current: 'temporary-fourth-pass', next: 'fourths-own-password', repeat: 'fourths-own-password' });
  assert.equal(res.status, 303);
  assert.equal(res.location, '/admin?msg=password');
  const fresh = users.getUser(fourthId);
  assert.equal(fresh.must_change_password, 0);
  assert.ok(fresh.password_set_at);
  assert.equal(users.isLawyer(fresh), true, 'lawyer status counts from now');
  assert.equal((await first.get('/admin')).status, 200, 'this session goes on');
  assert.equal((await second.get('/admin')).location, '/admin/login', 'the other session opened with the temporary password is ended');
  assert.equal((await signInAt('fourth@site.test', 'temporary-fourth-pass')).status, 401, 'the temporary password no longer signs in');
  assert.equal((await signInAt('fourth@site.test', 'fourths-own-password')).status, 303);

  // Now a lawyer, they clear a lawyer-level check in their own name.
  const a = makeArticle({ title: 'A check cleared after choosing a password' });
  const fid = repo.addFlag(a.id, 'complaint', 'A letter arrived.', owner, { severity: 'lawyer' }).flag_id;
  res = await first.post(`/admin/articles/${a.id}/flags/${fid}/resolve`, { note: 'Read the letter; nothing to change.' });
  assert.equal(res.status, 303);
  assert.equal(repo.getFlags(a.id).find((f) => f.id === fid).resolved_by, 'Fourth Lawyer');
});

test('F21 near miss: the server-set owner is never sent to the password page, and someone who chose their own password changes it again and stays a lawyer', async () => {
  // The owner named by ADMIN_EMAIL takes the password from the server, so it is never temporary.
  const dash = await as.owner.get('/admin');
  assert.equal(dash.status, 200);
  assert.match(dash.text, /Change password/);
  assert.match(dash.text, /aria-label="Workspace"/);
  const ownerPage = await as.owner.post('/admin/password', { current: 'a-long-owner-password', next: 'owner-picks-another', repeat: 'owner-picks-another' });
  assert.equal(ownerPage.status, 422);
  assert.match(ownerPage.text, /ADMIN_PASSWORD/);
  bootstrapAdmin();
  assert.equal(users.getUser(owner.id).must_change_password, 0);
  // The lawyer and the editor used through this file chose their own passwords, and work as before.
  assert.equal((await as.editor.get('/admin/articles')).status, 200);
  assert.equal((await as.lawyer.get('/admin/restrictions')).status, 200);
  const lawyerPage = await as.lawyer.get('/admin/password');
  assert.match(lawyerPage.text, /Change your password/);
  assert.doesNotMatch(lawyerPage.text, /Choose your own password/);
  // A second change keeps lawyer status: the person chose it, not an owner.
  const fourthId = q.get(`SELECT id FROM users WHERE email = 'fourth@site.test'`).id;
  const again = await signInAt('fourth@site.test', 'fourths-own-password');
  const res = await again.post('/admin/password', { current: 'fourths-own-password', next: 'fourths-newer-password', repeat: 'fourths-newer-password' });
  assert.equal(res.status, 303);
  assert.equal(users.isLawyer(users.getUser(fourthId)), true);
  assert.equal((await again.get('/admin')).status, 200);
});

let f23 = 0;
const addUser = (name) => users.createUser({ email: `f23-${(f23 += 1)}@site.test`, name, password: 'temporary-name-pass' }, owner);

test('F23: a name with hidden or direction characters, lookalike letters, a name the software uses, or one that looks like another account\'s is refused', async () => {
  const { RESERVED_NAMES } = await import('../src/auth.js');
  for (const actor of [engine.ENGINE_ACTOR, repo.GATE_ACTOR, 'scheduler']) assert.ok(RESERVED_NAMES.includes(actor), `${actor} is reserved`);
  assert.equal(addUser('Ayesha Rahman').ok, true);
  assert.equal(addUser('José Ramos').ok, true);
  const refused = [
    // Hidden, format and direction characters.
    ['Lawyer​Person', /hidden or control character/],
    ['Ali ‮nosrep', /hidden or control character/],
    ['⁦Ali Tan⁩', /hidden or control character/],
    ['Ali­ce Wong', /hidden or control character/],
    ['Ali⁠ce Wong', /hidden or control character/],
    ['Ali﻿ce Wong', /hidden or control character/],
    ['Ali‍ce Wong', /hidden or control character/],
    ['LawyerㅤPerson', /hidden or control character/],
    ['Lawyer\tPerson', /hidden or control character/],
    // Letters from a lookalike alphabet mixed in.
    ['Lаwyer Person', /alphabets that can look alike/],
    ['Αli Tan', /alphabets that can look alike/],
    // The software's own names, in any case or spelling that looks the same.
    ['Engine', /used by the software/],
    ['ENGINE', /used by the software/],
    ['The Legal Gate.', /used by the software/],
    ['the   legal gate', /used by the software/],
    ['Scheduler', /used by the software/],
    ['Unknown', /used by the software/],
    ['Ｅｎｇｉｎｅ', /used by the software/],
    // Another account's name, or one that looks the same.
    ['lawyer person', /already uses that name, or one that looks the same/],
    ['Lawyer  Person.', /already uses that name, or one that looks the same/],
    ['LAWYER PERSON', /already uses that name, or one that looks the same/],
    ['Edit0r Person', /already uses that name, or one that looks the same/],
    ['Lawyer Persón', /already uses that name, or one that looks the same/],
    ['José Ramos', /already uses that name, or one that looks the same/],
    ['Ауеѕһа Rahman', /alphabets that can look alike/],
    ['Ауеѕһа', /already uses that name|looks the same/],
  ];
  assert.equal(addUser('Ayesha').ok, true, 'a different name from "Ayesha Rahman"');
  const before = q.get('SELECT COUNT(*) AS n FROM users').n;
  for (const [name, pattern] of refused) {
    const res = addUser(name);
    assert.equal(res.ok, false, JSON.stringify(name));
    assert.ok(res.problems.some((p) => pattern.test(p)), `${JSON.stringify(name)}: ${res.problems.join(' ')}`);
  }
  assert.equal(q.get('SELECT COUNT(*) AS n FROM users').n, before);

  // Through the page, too.
  const res = await as.owner.post('/admin/users', { name: 'Owner​Person', email: 'hidden@site.test', password: 'a-long-hidden-password', role: 'editor' });
  assert.equal(res.status, 422);
  assert.match(res.text, /hidden or control character/);
  assert.equal(q.get(`SELECT id FROM users WHERE email = 'hidden@site.test'`), undefined);

  // ADMIN_NAME is held to the same rules: a name that fails them leaves the account's name as it was.
  const saved = config.admin.name;
  try {
    for (const name of ['The Legal Gate', 'Owner​Person', 'Lawyer Person', 'Ownеr Person']) {
      config.admin.name = name;
      bootstrapAdmin();
      assert.equal(users.getUser(owner.id).name, 'Owner Person', JSON.stringify(name));
    }
  } finally {
    config.admin.name = saved;
    bootstrapAdmin();
  }
});

test('F23 near miss: ordinary Malay, Chinese, Tamil, Indian, Arabic, Cyrillic and accented names are accepted, and kept as typed in NFC', () => {
  const names = [
    'Nur Aisyah binti Ahmad',
    'Muhammad Hafiz bin Abdullah',
    'Ahmad bin Ali @ Ah Seng',
    'Tan Mei Ling 陈美玲',
    '李志明',
    'முத்து குமார்',
    'Ramasamy a/l Muthu',
    'Kavitha d/o Subramaniam',
    'عائشة',
    'Siti Aishah عائشة',
    'Иван Петров',
    'Chloé Martin',
    "Zoë O'Brien",
    'Ngô Bảo Châu',
    'Jean-Luc Lim',
    'Engineer Lim',
    'Gate Keeper',
    'Lee',
    'Lee Ann',
  ];
  for (const name of names) {
    const res = addUser(name);
    assert.equal(res.ok, true, `${name}: ${(res.problems || []).join(' ')}`);
    assert.equal(res.user.name, name.normalize('NFC'));
  }
  // A decomposed accent is stored composed.
  const res = addUser('René Ong');
  assert.equal(res.ok, true);
  assert.equal(res.user.name, 'René Ong');
});

test('engine settings: owner only, and an empty number stores the default', async () => {
  let res = await as.owner.post('/admin/settings/engine', { known_brands: 'Big Brand\n\nOther Brand', engine_daily_limit: '', engine_min_score: '' });
  assert.equal(res.status, 303);
  assert.equal(repo.getSetting('engine_daily_limit', ''), '3');
  assert.equal(repo.getSetting('engine_min_score', ''), '16');
  assert.equal(repo.getSetting('known_brands', ''), 'Big Brand\nOther Brand');
  // Known bodies (A36): one per line, blank lines and repeats dropped; the gate then reads the party as an organisation.
  res = await as.owner.post('/admin/settings/engine', { known_bodies: 'Hartanah Maju\n\nHartanah Maju\nLHDN', engine_daily_limit: '', engine_min_score: '' });
  assert.equal(res.status, 303);
  assert.equal(repo.getSetting('known_bodies', ''), 'Hartanah Maju\nLHDN');
  assert.match((await as.owner.get('/admin/settings')).text, /name="known_bodies"[^>]*>Hartanah Maju\nLHDN</);
  res = await as.editor.post('/admin/settings/engine', { known_bodies: 'Anyone At All' });
  assert.equal(res.status, 403, 'only an owner changes what the gate counts as an organisation');
  assert.equal(repo.getSetting('known_bodies', ''), 'Hartanah Maju\nLHDN');
  res = await as.owner.post('/admin/settings/engine', { known_bodies: 'x'.repeat(121) });
  assert.equal(res.status, 422);
  assert.equal(repo.getSetting('known_bodies', ''), 'Hartanah Maju\nLHDN');
  res = await as.owner.post('/admin/settings/engine', { engine_daily_limit: '99', engine_min_score: '-1' });
  assert.equal(res.status, 422);
  assert.equal(repo.getSetting('engine_daily_limit', ''), '3');
  res = await as.owner.post('/admin/settings', { org_name: 'Lawgistics Test Publisher' });
  assert.equal(res.status, 303);
  assert.equal(repo.getSetting('org_name', ''), 'Lawgistics Test Publisher');
});

test('the engine: a dry run works first; a real run waits for the gate; the owner applies the gate from the dry run', async () => {
  let res = await as.editor.post('/admin/engine/run', { edition: 'MY', dry_run: '1' });
  assert.equal(res.status, 200);
  assert.match(res.text, /<h3>Dry run<\/h3>/);
  res = await as.editor.post('/admin/engine/run', { edition: 'MY' });
  assert.equal(res.status, 422);
  assert.match(res.text, /legal gate has not been applied/);
  res = await as.editor.post('/admin/engine/run', { edition: 'XX' });
  assert.equal(res.status, 422);
  assert.equal(q.get(`SELECT COUNT(*) AS n FROM engine_runs`).n, 0, 'no run started');

  const page = (await as.owner.get('/admin/engine')).text;
  assert.match(page, /Apply the legal gate to existing articles/);
  const seen = /name="seen" value="([^"]+)"/.exec(page)[1];
  res = await as.owner.post('/admin/engine/apply-gate', { seen });
  assert.equal(res.status, 422, 'the tick is required');
  res = await as.owner.post('/admin/engine/apply-gate', { seen: 'stale', confirm: '1' });
  assert.equal(res.status, 422, 'a list the owner did not see is not confirmed');
  assert.equal(repo.getSetting(repo.GATE_APPLIED_SETTING, ''), '');
  res = await as.owner.post('/admin/engine/apply-gate', { seen, confirm: '1' });
  assert.equal(res.status, 303);
  assert.ok(repo.getSetting(repo.GATE_APPLIED_SETTING, ''));
  assert.match((await as.owner.get('/admin/engine')).text, /Applied on/);
});

/* ---------- review findings F1, F9, F14: the AI social route, end to end ---------- */

test('F1, F9, F14: the AI social route sends nothing after a takedown, against a new register entry, or from a source that does not allow AI', async () => {
  // A stand-in for the AI service: the real route and SDK send to it, and it records every request.
  const sent = [];
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      sent.push({ url: req.url, body });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        id: 'msg_test', type: 'message', role: 'assistant', model: 'test', stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: 'text', text: JSON.stringify({ carousel: [{ heading: 'A heading', body: 'A body.' }], reel: 'A reel.', caption: 'A caption.', newsletter: 'A paragraph.' }) }],
      }));
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  const saved = { key: process.env.ANTHROPIC_API_KEY, url: process.env.ANTHROPIC_BASE_URL, enabled: config.ai.enabled, gate: repo.getSetting(repo.GATE_APPLIED_SETTING, '') };
  Object.assign(process.env, { ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: `http://127.0.0.1:${fake.address().port}` });
  config.ai.enabled = true;
  if (!saved.gate) repo.setSetting(repo.GATE_APPLIED_SETTING, new Date().toISOString());
  const generate = (id) => as.editor.post(`/admin/articles/${id}/social/generate`, { lang: 'en', engine: 'ai' });
  const clear = (id) => {
    for (const f of repo.getFlags(id).filter((x) => !x.resolved)) assert.ok(repo.resolveFlag(id, f.id, 'Checked for the tests.', lawyerUser).ok);
  };
  try {
    // The control: a clean reviewed explainer is drafted with one request.
    const control = makeArticle({ kind: 'explainer', title: 'Social control explainer', status: 'reviewed' });
    clear(control.id);
    let res = await generate(control.id);
    assert.equal(res.status, 303, res.text.slice(0, 400));
    assert.equal(sent.length, 1, 'the stand-in for the AI service was not reached');

    // F1: a register entry takes a live article down to reviewed with an open REGISTER check.
    const live = makeArticle({ kind: 'explainer', title: 'Social after a register takedown', status: 'published', published: true, fields: { what_happened: 'A buyer at Lorong Senyap Rahsia paid a deposit.' } });
    clear(live.id);
    assert.ok(registers.addRestriction({ edition: 'MY', terms: 'Lorong Senyap Rahsia', order_text: 'Suppression order over the location.', source: 'Court list' }, owner, { confirmed: true }).ok);
    assert.equal(repo.getArticle(live.id).status, 'reviewed');
    res = await generate(live.id);
    assert.equal(res.status, 422);
    assert.match(res.text, /open check/);
    assert.equal(sent.length, 1, 'an article the gate took down was sent to the AI');

    // F9: a reviewed article (never live) is not re-gated by the entry; the route checks it before any request.
    const kept = makeArticle({ kind: 'explainer', title: 'Social on a reviewed article', status: 'reviewed', fields: { what_happened: 'A buyer at Jalan Tersembunyi Indah paid a fee.' } });
    clear(kept.id);
    assert.ok(registers.addRestriction({ edition: 'MY', terms: 'Jalan Tersembunyi Indah', order_text: 'Suppression order over the location.', source: 'Court list' }, owner, { confirmed: true }).ok);
    assert.equal(repo.getFlags(kept.id).some((f) => !f.resolved), false, 'the register does not re-gate a reviewed article');
    res = await generate(kept.id);
    assert.equal(res.status, 422);
    assert.equal(sent.length, 1, 'an article never checked against the new entry was sent to the AI');
    assert.ok(repo.getFlags(kept.id).some((f) => !f.resolved && f.rule_id === 'REGISTER'));
    assert.equal(sent.some((x) => /Lorong Senyap Rahsia|Jalan Tersembunyi Indah/.test(x.body)), false);

    // F14: an article linked to a judgment from a source whose text may not go to the AI.
    assert.ok(engine.recordPermission('manual', { permission: 'person_only', ai_allowed: 0, note: 'Editors may enter judgments by hand. No AI use.' }, owner).ok);
    const text = `${'The worker was dismissed after asking for unpaid overtime, and the employer said the role had ended. '.repeat(30)}\nThe court ordered the employer to pay the wages.`;
    const t = new Date().toISOString();
    const cid = Number(q.run(
      `INSERT INTO candidates(edition, source_key, citation, case_name, court, text, text_status, text_length, status, created_by, created_at, updated_at)
       VALUES('MY', 'manual', '[2026] MLJU 8888', 'Gamma Workers Union v Delta Sdn Bhd', 'Industrial Court', ?, 'full', ?, 'drafted', 'Editor Person', ?, ?)`,
      text, text.length, t, t,
    ).lastInsertRowid);
    const linked = makeArticle({ kind: 'explainer', title: 'Social from a judgment without AI permission', status: 'reviewed', options: { candidate_id: cid } });
    repo.syncAutoFlags(linked.id);
    clear(linked.id);
    res = await generate(linked.id);
    assert.equal(res.status, 422);
    assert.match(res.text, /does not allow AI/);
    assert.equal(sent.length, 1, 'text from a source without AI permission was sent to the AI');
    // The template drafts stay available.
    res = await as.editor.post(`/admin/articles/${linked.id}/social/generate`, { lang: 'en', engine: 'template' });
    assert.equal(res.status, 303);
    assert.equal(sent.length, 1);
  } finally {
    config.ai.enabled = saved.enabled;
    if (saved.key === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = saved.key;
    if (saved.url === undefined) delete process.env.ANTHROPIC_BASE_URL;
    else process.env.ANTHROPIC_BASE_URL = saved.url;
    if (!saved.gate) q.run('DELETE FROM settings WHERE key = ?', repo.GATE_APPLIED_SETTING);
    engine.recordPermission('manual', { permission: 'not_recorded', note: 'Back to the default.' }, owner);
    await new Promise((r) => fake.close(r));
  }
});
