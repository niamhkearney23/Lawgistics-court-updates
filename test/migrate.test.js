import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

/*
 * The foundation of the legal gate: the upgrade of an existing database, re-entrant transactions,
 * roles and accounts, the edition and engine settings, and the shared constants.
 */

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgistics-migrate-'));
Object.assign(process.env, {
  NODE_ENV: 'test', DATA_DIR: dir, SITE_URL: 'http://site.test', DEMO_MODE: '0', MAIL_PROVIDER: 'none',
  ADMIN_EMAIL: 'owner@site.test', ADMIN_PASSWORD: 'a-long-test-password', ADMIN_NAME: 'Site Owner', ANTHROPIC_API_KEY: '',
  SITE_EDITION: '', ENGINE_ENABLED: '', ENGINE_EDITIONS: '', ENGINE_RUN_AT: '',
});

const { openDb, q, tx, inTx, now, DB_VERSION, dbVersion } = await import('../src/db.js');
const { bootstrapAdmin, login, sessionFromToken, hashPassword, verifyPassword } = await import('../src/auth.js');
const users = await import('../src/users.js');
const { config, validateConfig, parseSiteEdition, parseEngineEnabled, parseEngineEditions, parseRunAt } = await import('../src/config.js');
const C = await import('../src/constants.js');

after(() => fs.rmSync(dir, { recursive: true, force: true }));

/* ---------- the database as it was before the legal gate ---------- */

// The commit before the legal gate. HEAD is used while it still has the old schema; once this work is
// committed, HEAD has the new schema, so the test falls back to this commit.
const PRE_GATE_COMMIT = 'c6e1d901e8f5e612a31d32d256bbea40516ee656';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gitShow = (spec) => execFileSync('git', ['show', spec], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

let oldModule = null;
let noGit = '';
before(async () => {
  try {
    let rev = 'HEAD';
    if (gitShow('HEAD:src/db.js').includes('PRAGMA user_version')) rev = PRE_GATE_COMMIT;
    const oldDir = path.join(dir, 'old', 'src');
    fs.mkdirSync(oldDir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'old', 'package.json'), '{"type":"module"}');
    fs.writeFileSync(path.join(oldDir, 'db.js'), gitShow(`${rev}:src/db.js`));
    fs.writeFileSync(path.join(oldDir, 'config.js'), gitShow(`${rev}:src/config.js`));
    oldModule = await import(pathToFileURL(path.join(oldDir, 'db.js')).href);
  } catch (err) {
    noGit = `The schema before the legal gate could not be read from git: ${err.message}`;
  }
});

const T = '2026-11-01T00:00:00.000Z';
const FUTURE = '2099-01-01T00:00:00.000Z';

/** Build a database with the old code and fill it. Returns a copy of every row, by table. */
function buildOldDatabase(file, { duplicateAutoFlags = false } = {}) {
  const old = oldModule.openDb(file);
  const run = (sql, ...p) => old.prepare(sql).run(...p);
  run('INSERT INTO users(id, email, name, password_hash, created_at) VALUES(1,?,?,?,?)', 'owner@site.test', 'Site Owner', hashPassword('a-long-test-password'), T);
  run('INSERT INTO users(id, email, name, password_hash, created_at) VALUES(2,?,?,?,?)', 'aisyah@site.test', 'Aisyah', hashPassword('aisyah-password-1'), T);
  run('INSERT INTO sessions(token_hash, user_id, csrf, expires_at) VALUES(?,?,?,?)', 'hash-one', 1, 'csrf-one', FUTURE);
  run('INSERT INTO sessions(token_hash, user_id, csrf, expires_at) VALUES(?,?,?,?)', 'hash-two', 2, 'csrf-two', FUTURE);
  run(
    `INSERT INTO articles(id, slug, kind, status, hook, title, dek, what_happened, decision, why_it_matters, limits, record, topic, court, court_place,
      case_name, case_ref, decision_date, procedural_stage, author, published_at, updated_at, created_at, approved_by, approved_at)
     VALUES(1,'workers-win-back-pay','court_update','published','Back pay ordered','Workers win back pay','A short dek','What happened.','The decision.',
      'Why it matters.','Limits.','Finding: wages were owed.','work','High Court','Shah Alam','Alpha Workers Union v Beta Sdn Bhd','[2026] MLJU 1',
      '2026-10-01','decided_first','Site Owner',?,?,?,'Site Owner',?)`,
    T, T, T, T,
  );
  run(`INSERT INTO articles(id, slug, kind, status, title, updated_at, created_at) VALUES(2,'draft-abc123','explainer','draft','Can a landlord keep a deposit?',?,?)`, T, T);
  run(`INSERT INTO sources(article_id, url, title, source_type, checked, checked_by, checked_at, created_at) VALUES(1,'https://example.test/judgment','Judgment','judgment',1,'Site Owner',?,?)`, T, T);
  const flag = (article, type, note, auto, resolved) =>
    run(
      'INSERT INTO flags(article_id, flag_type, note, auto, resolved, resolution_note, resolved_by, resolved_at, created_at) VALUES(?,?,?,?,?,?,?,?,?)',
      article, type, note, auto, resolved, resolved ? 'Checked.' : '', resolved ? 'Site Owner' : null, resolved ? T : null, T,
    );
  flag(1, 'other', 'First other check', 0, 0);
  flag(1, 'other', 'Second other check', 0, 0);
  flag(1, 'reporting_restriction', 'Possible order: check the court file', 0, 0);
  flag(1, 'reporting_restriction', 'An older check, already resolved', 0, 1);
  flag(1, 'anonymisation', 'A child may be identifiable', 0, 0);
  flag(1, 'uncertain_status', 'The procedural stage of this case has not been confirmed.', 1, 0);
  flag(1, 'ongoing_proceedings', 'Stage is open.', 1, 1);
  flag(2, 'secondary_only', 'No primary source yet.', 1, 0);
  if (duplicateAutoFlags) flag(2, 'secondary_only', 'The same check, raised twice by a race.', 1, 0);
  run(`INSERT INTO history(article_id, actor, action, note, created_at) VALUES(1,'Site Owner','created','',?)`, T);
  run(`INSERT INTO revisions(article_id, kind, note, created_by, created_at) VALUES(1,'correction','We corrected the date.','Site Owner',?)`, T);
  run(`INSERT INTO social_drafts(article_id, lang, format, content, origin, review_status, updated_at) VALUES(1,'en','caption','A caption.','template','reviewed',?)`, T);
  run(`INSERT INTO settings(key, value) VALUES('publisher_name','Example Publisher')`);
  run(`INSERT INTO subscribers(email, status, token, created_at) VALUES('reader@site.test','subscribed','tok-1',?)`, T);
  const snapshot = {};
  for (const { name } of old.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all()) {
    snapshot[name] = old.prepare(`SELECT * FROM ${name} ORDER BY rowid`).all().map((r) => ({ ...r }));
  }
  assert.equal(old.prepare('PRAGMA user_version').get().user_version, 0);
  old.close();
  return snapshot;
}

const columns = (table) => q.all(`PRAGMA table_info(${table})`).map((c) => c.name);
const indexInfo = (name) => q.get(`SELECT * FROM sqlite_master WHERE type = 'index' AND name = ?`, name);

function shape(file) {
  const raw = new DatabaseSync(file);
  try {
    const out = {};
    for (const { name } of raw.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all()) {
      const cols = raw.prepare(`PRAGMA table_info(${name})`).all()
        .map((c) => `${c.name} ${c.type} notnull=${c.notnull} default=${c.dflt_value} pk=${c.pk}`).sort();
      const idx = raw.prepare(`PRAGMA index_list(${name})`).all().map((i) => `${i.name} unique=${i.unique} partial=${i.partial}`).sort();
      out[name] = { cols, idx };
    }
    return out;
  } finally {
    raw.close();
  }
}

test('an existing database upgrades in place, and nothing is lost', (t) => {
  if (!oldModule) return t.skip(noGit);
  const file = path.join(dir, 'upgrade.db');
  const before = buildOldDatabase(file);
  openDb(file);
  bootstrapAdmin();

  // The new columns.
  for (const c of ['role', 'is_lawyer', 'active', 'lawyer_note', 'lawyer_set_by', 'lawyer_set_at']) assert.ok(columns('users').includes(c), `users.${c}`);
  for (const c of ['edition', 'ai_assisted', 'candidate_id', 'court_code', 'party_terms']) assert.ok(columns('articles').includes(c), `articles.${c}`);
  for (const c of ['severity', 'rule_id', 'evidence', 'cond_key', 'cleared_at', 'resolved_by_user_id', 'resolved_surface_hash']) assert.ok(columns('flags').includes(c), `flags.${c}`);
  for (const c of ['gate', 'gate_at']) assert.ok(columns('social_drafts').includes(c), `social_drafts.${c}`);
  // The new tables.
  for (const c of ['key', 'edition', 'name', 'url', 'kind', 'feed_url', 'allowed_hosts', 'permission', 'ai_allowed', 'permission_note', 'permission_by', 'permission_at', 'research_note', 'enabled']) {
    assert.ok(columns('judgment_sources').includes(c), `judgment_sources.${c}`);
  }
  for (const c of ['edition', 'source_key', 'url', 'citation', 'case_name', 'court', 'court_code', 'decision_date', 'title', 'text', 'text_hash', 'text_status',
    'status', 'scores', 'gate', 'reason', 'article_id', 'released_by', 'released_at', 'release_note', 'released_keys', 'release_instruction',
    'party_terms', 'file_numbers', 'practice_area', 'created_at', 'updated_at']) {
    assert.ok(columns('candidates').includes(c), `candidates.${c}`);
  }
  for (const c of ['edition', 'court', 'case_ref', 'terms', 'order_text', 'source', 'received_at', 'expires_at', 'added_by', 'created_at', 'removed_by', 'removed_at', 'removed_note']) {
    assert.ok(columns('restrictions').includes(c), `restrictions.${c}`);
  }
  for (const c of ['article_id', 'received_at', 'from_name', 'kind', 'summary', 'status', 'action', 'handled_by', 'closed_at', 'created_at']) {
    assert.ok(columns('complaints').includes(c), `complaints.${c}`);
  }
  for (const c of ['edition', 'started_at', 'finished_at', 'trigger', 'status', 'collected', 'blocked', 'triaged', 'drafted', 'errors', 'report']) {
    assert.ok(columns('engine_runs').includes(c), `engine_runs.${c}`);
  }
  assert.deepEqual(columns('slug_gone').sort(), ['article_id', 'gone_at', 'slug']);

  // The indexes, made by the versioned step.
  assert.equal(dbVersion(), DB_VERSION);
  const flagsKey = indexInfo('flags_auto_key');
  assert.ok(flagsKey, 'flags_auto_key exists');
  assert.match(flagsKey.sql, /UNIQUE INDEX/);
  assert.match(flagsKey.sql, /\(article_id, flag_type, rule_id, cond_key\) WHERE auto = 1/);
  const articlesCandidate = indexInfo('articles_candidate');
  assert.ok(articlesCandidate, 'articles_candidate exists');
  assert.match(articlesCandidate.sql, /UNIQUE INDEX[\s\S]*\(candidate_id\) WHERE candidate_id IS NOT NULL/);
  for (const name of ['articles_edition', 'candidates_citation', 'candidates_url', 'candidates_status', 'restrictions_edition', 'complaints_status', 'engine_runs_edition']) {
    assert.ok(indexInfo(name), `${name} exists`);
  }

  // Backfills.
  const flags = q.all('SELECT * FROM flags ORDER BY id');
  const byNote = (note) => flags.find((f) => f.note === note);
  assert.equal(byNote('Possible order: check the court file').severity, 'lawyer');
  assert.equal(byNote('A child may be identifiable').severity, 'lawyer');
  assert.equal(byNote('An older check, already resolved').severity, 'warn', 'a resolved manual flag keeps its record as it was');
  assert.equal(byNote('First other check').severity, 'warn');
  assert.equal(byNote('Second other check').severity, 'warn');
  for (const f of flags.filter((x) => x.auto === 1)) {
    assert.equal(f.severity, 'warn');
    assert.equal(f.rule_id, '', 'rule_id of automatic flags is left for the workflow code to fill in');
    assert.equal(f.cond_key, '');
  }

  // Accounts: the ADMIN_EMAIL account is the owner; everyone else stays an editor; nobody became a lawyer.
  const owner = q.get('SELECT * FROM users WHERE email = ?', 'owner@site.test');
  assert.equal(owner.role, 'owner');
  assert.equal(owner.active, 1);
  assert.equal(owner.is_lawyer, 0);
  const aisyah = q.get('SELECT * FROM users WHERE email = ?', 'aisyah@site.test');
  assert.equal(aisyah.role, 'editor');
  assert.equal(aisyah.active, 1);
  assert.equal(aisyah.is_lawyer, 0);

  // New article columns take their defaults.
  for (const a of q.all('SELECT * FROM articles')) {
    assert.equal(a.edition, 'MY');
    assert.equal(a.ai_assisted, 0);
    assert.equal(a.candidate_id, null);
    assert.equal(a.party_terms, '[]');
  }
  assert.equal(q.get('SELECT gate FROM social_drafts').gate, '', 'an old social draft counts as never gated');

  // Nothing lost: every old row is still there with every old value unchanged.
  for (const [table, rows] of Object.entries(before)) {
    const rowsNow = q.all(`SELECT * FROM ${table} ORDER BY rowid`);
    assert.equal(rowsNow.length, rows.length, `${table} keeps its ${rows.length} rows`);
    rows.forEach((row, i) => {
      for (const [k, v] of Object.entries(row)) assert.deepEqual(rowsNow[i][k], v, `${table}.${k} of row ${i + 1}`);
    });
  }
  assert.ok(verifyPassword('aisyah-password-1', q.get('SELECT password_hash FROM users WHERE id = 2').password_hash));

  // The partial unique index stops a second copy of the same automatic flag, and never touches manual flags.
  const dup = q.run(
    'INSERT OR IGNORE INTO flags(article_id, flag_type, note, auto, rule_id, cond_key, created_at) VALUES(1,?,?,1,?,?,?)',
    'uncertain_status', 'again', '', '', now(),
  );
  assert.equal(Number(dup.changes), 0);
  q.run(`INSERT INTO flags(article_id, flag_type, note, auto, created_at) VALUES(1,'other','A third other check',0,?)`, now());
  assert.equal(q.get(`SELECT COUNT(*) AS n FROM flags WHERE article_id = 1 AND flag_type = 'other' AND auto = 0`).n, 3);
  // One article per candidate.
  q.run('UPDATE articles SET candidate_id = 7 WHERE id = 1');
  assert.throws(() => q.run('UPDATE articles SET candidate_id = 7 WHERE id = 2'), /UNIQUE/);

  // Opening again changes nothing.
  const counts = Object.fromEntries(Object.keys(before).map((tname) => [tname, q.get(`SELECT COUNT(*) AS n FROM ${tname}`).n]));
  openDb(file);
  assert.equal(dbVersion(), DB_VERSION);
  for (const [tname, n] of Object.entries(counts)) assert.equal(q.get(`SELECT COUNT(*) AS n FROM ${tname}`).n, n);
});

test('a new database and an upgraded one have the same tables, columns and indexes', (t) => {
  if (!oldModule) return t.skip(noGit);
  const upgraded = path.join(dir, 'upgraded-shape.db');
  buildOldDatabase(upgraded);
  openDb(upgraded);
  const fresh = path.join(dir, 'fresh-shape.db');
  openDb(fresh);
  assert.equal(dbVersion(), DB_VERSION);
  assert.deepEqual(shape(upgraded), shape(fresh));
  // The CHECK constraints hold on both.
  for (const file of [upgraded, fresh]) {
    const raw = new DatabaseSync(file);
    try {
      assert.throws(() => raw.prepare(`INSERT INTO users(email, name, password_hash, created_at, role) VALUES('x@site.test','X','h',?, 'lawyer')`).run(T), /CHECK/);
      assert.throws(() => raw.prepare(`INSERT INTO flags(article_id, flag_type, created_at, severity) VALUES(1,'other',?, 'high')`).run(T), /CHECK/);
    } finally {
      raw.close();
    }
  }
});

test('two automatic flags of one type left by a race do not stop the upgrade', (t) => {
  if (!oldModule) return t.skip(noGit);
  const file = path.join(dir, 'duplicates.db');
  buildOldDatabase(file, { duplicateAutoFlags: true });
  openDb(file);
  const rows = q.all(`SELECT id, cond_key FROM flags WHERE article_id = 2 AND flag_type = 'secondary_only' ORDER BY id`);
  assert.equal(rows.length, 2, 'both flags are kept');
  assert.equal(rows[0].cond_key, '');
  assert.equal(rows[1].cond_key, `legacy-${rows[1].id}`);
  assert.ok(indexInfo('flags_auto_key'));
});

test('a new database: engine tables, defaults and constraints', () => {
  openDb(path.join(dir, 'engine-tables.db'));
  const t = now();
  q.run(`INSERT INTO candidates(edition, citation, url, created_at, updated_at) VALUES('MY','[2026] MLJU 9','https://example.test/a',?,?)`, t, t);
  const c = q.get('SELECT * FROM candidates');
  assert.equal(c.status, 'new');
  assert.equal(c.text_status, 'none', 'a candidate counts as having no text until the text is read');
  assert.equal(c.gate, '', 'never gated');
  assert.equal(c.released_keys, '[]');
  assert.throws(() => q.run(`INSERT INTO candidates(edition, citation, created_at, updated_at) VALUES('MY','[2026] MLJU 9',?,?)`, t, t), /UNIQUE/);
  q.run(`INSERT INTO candidates(edition, citation, created_at, updated_at) VALUES('AU','[2026] MLJU 9',?,?)`, t, t);
  q.run(`INSERT INTO candidates(edition, created_at, updated_at) VALUES('MY',?,?)`, t, t);
  q.run(`INSERT INTO candidates(edition, created_at, updated_at) VALUES('MY',?,?)`, t, t);
  assert.throws(() => q.run(`INSERT INTO candidates(edition, text_status, created_at, updated_at) VALUES('MY','partial',?,?)`, t, t), /CHECK/);

  q.run(`INSERT INTO judgment_sources(key, edition, name, created_at, updated_at) VALUES('manual','*','Entered by an editor',?,?)`, t, t);
  const s = q.get('SELECT * FROM judgment_sources');
  assert.equal(s.permission, 'not_recorded');
  assert.equal(s.ai_allowed, 0);
  assert.equal(s.enabled, 0);
  assert.equal(s.allowed_hosts, '[]');
  assert.throws(() => q.run(`UPDATE judgment_sources SET permission = 'maybe'`), /CHECK/);

  for (const kind of Object.keys(C.COMPLAINT_KINDS)) q.run('INSERT INTO complaints(kind, created_at) VALUES(?,?)', kind, t);
  assert.throws(() => q.run(`INSERT INTO complaints(kind, created_at) VALUES('bogus',?)`, t), /CHECK/);
  assert.equal(q.get(`SELECT status FROM complaints LIMIT 1`).status, 'open');

  q.run(`INSERT INTO engine_runs(edition, trigger, started_at) VALUES('MY','schedule',?)`, t);
  const run = q.get('SELECT * FROM engine_runs');
  assert.equal(run.status, 'running');
  assert.equal(run.errors, '[]');
  q.run(`UPDATE engine_runs SET status = 'interrupted' WHERE id = ?`, run.id);

  q.run(`INSERT INTO slug_gone(slug, article_id, gone_at) VALUES('old-slug', 1, ?)`, t);
  assert.throws(() => q.run(`INSERT INTO slug_gone(slug, article_id, gone_at) VALUES('old-slug', 2, ?)`, t), /UNIQUE|PRIMARY/);

  q.run(`INSERT INTO restrictions(edition, terms, created_at) VALUES('MY','Example Name',?)`, t);
  assert.equal(q.get('SELECT expires_at FROM restrictions').expires_at, null);
});

/* ---------- transactions ---------- */

test('tx() nests: only the outermost commits, and an inner error rolls back the outer', () => {
  openDb(path.join(dir, 'tx.db'));
  const put = (k) => q.run('INSERT INTO settings(key, value) VALUES(?, ?)', k, 'x');
  const has = (k) => Boolean(q.get('SELECT 1 AS x FROM settings WHERE key = ?', k));

  // A nested call no longer fails with "cannot start a transaction within a transaction".
  const out = tx(() => {
    put('a');
    assert.equal(inTx(), true);
    return tx(() => {
      put('b');
      return 'inner result';
    });
  });
  assert.equal(out, 'inner result');
  assert.ok(has('a') && has('b'));
  assert.equal(inTx(), false);

  // An inner error that reaches the outer call rolls back both.
  assert.throws(() => tx(() => {
    put('c');
    tx(() => {
      put('d');
      throw new Error('inner failed');
    });
  }), /inner failed/);
  assert.ok(!has('c') && !has('d'));

  // Even when the outer function catches the inner error and carries on, nothing commits.
  assert.throws(() => tx(() => {
    put('e');
    try {
      tx(() => {
        put('f');
        throw new Error('caught inside');
      });
    } catch {
      // carry on as if nothing happened
    }
    put('g');
    return 'done';
  }), /caught inside/);
  assert.ok(!has('e') && !has('f') && !has('g'));

  // An outer error rolls back work done in an inner call that succeeded.
  assert.throws(() => tx(() => {
    tx(() => put('h'));
    throw new Error('outer failed');
  }), /outer failed/);
  assert.ok(!has('h'));

  // A transaction after all that starts cleanly.
  assert.equal(inTx(), false);
  tx(() => put('i'));
  assert.ok(has('i'));

  // tx() takes only synchronous work.
  assert.throws(() => tx(async () => put('j')), /synchronous/);
  assert.ok(!has('j'));
  assert.throws(() => tx(() => tx(async () => put('k'))), /synchronous/);
  assert.ok(!has('k'));
});

/* ---------- accounts and roles ---------- */

function freshAccounts(name) {
  openDb(path.join(dir, `${name}.db`));
  bootstrapAdmin();
  return users.getUser(q.get('SELECT id FROM users WHERE email = ?', 'owner@site.test').id);
}

test('bootstrapAdmin makes the ADMIN_EMAIL account an active owner on every start, and never touches is_lawyer', () => {
  const owner = freshAccounts('bootstrap');
  assert.equal(owner.role, 'owner');
  assert.equal(owner.active, 1);
  assert.equal(owner.is_lawyer, 0);

  q.run(`UPDATE users SET role = 'editor', active = 0, is_lawyer = 1, lawyer_note = 'Practising certificate seen' WHERE id = ?`, owner.id);
  bootstrapAdmin();
  let row = users.getUser(owner.id);
  assert.equal(row.role, 'owner');
  assert.equal(row.active, 1);
  assert.equal(row.is_lawyer, 1, 'a lawyer stays a lawyer across a restart');
  assert.equal(row.lawyer_note, 'Practising certificate seen');

  // Without ADMIN_PASSWORD in the environment the account is still made the owner.
  const savedPassword = config.admin.password;
  try {
    config.admin.password = '';
    q.run(`UPDATE users SET role = 'editor' WHERE id = ?`, owner.id);
    assert.equal(bootstrapAdmin(), true);
    assert.equal(users.getUser(owner.id).role, 'owner');
  } finally {
    config.admin.password = savedPassword;
  }

  // A name another account already uses is not taken.
  const other = users.createUser({ email: 'clash@site.test', name: 'Clash Name', password: 'temporary-pass-1' }, row);
  assert.equal(other.ok, true);
  const savedName = config.admin.name;
  try {
    config.admin.name = 'clash NAME';
    bootstrapAdmin();
    row = users.getUser(owner.id);
    assert.equal(row.name, 'Site Owner');
  } finally {
    config.admin.name = savedName;
  }
});

test('createUser: owner only, lowercased email, unique name ignoring case, temporary password of 12 or more', () => {
  const owner = freshAccounts('create');
  const made = users.createUser({ email: '  Aisyah@Site.TEST ', name: '  Aisyah   Tan ', password: 'temporary-pass-1' }, owner);
  assert.equal(made.ok, true, made.problems?.join(' '));
  assert.equal(made.user.email, 'aisyah@site.test');
  assert.equal(made.user.name, 'Aisyah Tan');
  assert.equal(made.user.role, 'editor');
  assert.equal(made.user.is_lawyer, 0);
  assert.equal(made.user.active, 1);
  assert.equal(made.user.password_hash, undefined, 'the hash is never returned');
  const stored = q.get('SELECT password_hash FROM users WHERE id = ?', made.user.id).password_hash;
  assert.match(stored, /^scrypt\$/);
  assert.ok(verifyPassword('temporary-pass-1', stored));
  assert.ok(login('aisyah@site.test', 'temporary-pass-1'));

  const refused = (input, pattern) => {
    const res = users.createUser({ password: 'temporary-pass-1', ...input }, owner);
    assert.equal(res.ok, false, JSON.stringify(input));
    assert.ok(res.problems.some((p) => pattern.test(p)), res.problems.join(' '));
  };
  refused({ email: 'AISYAH@site.test', name: 'Someone Else' }, /already exists/);
  refused({ email: 'new1@site.test', name: 'AISYAH TAN' }, /already uses that name/);
  refused({ email: 'new2@site.test', name: 'site owner' }, /already uses that name/);
  refused({ email: 'new3@site.test', name: 'Engine' }, /used by the software/);
  refused({ email: 'not-an-email', name: 'New Person' }, /valid email/);
  refused({ email: 'new4@site.test', name: '' }, /Enter a name/);
  refused({ email: 'new5@site.test', name: 'New Person', password: 'short-pass' }, /at least 12/);
  refused({ email: 'new6@site.test', name: 'New Person', role: 'lawyer' }, /Choose a role/);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM users').n, 2);

  const asOwner = users.createUser({ email: 'second@site.test', name: 'Second Owner', password: 'temporary-pass-2', role: 'owner' }, owner);
  assert.equal(asOwner.user.role, 'owner');

  // Only an active owner, read from the database, may add users.
  const editor = users.getUser(made.user.id);
  for (const actor of [editor, { ...editor, role: 'owner' }, { name: 'Site Owner', role: 'owner', active: 1 }, null]) {
    const res = users.createUser({ email: 'x@site.test', name: 'X Person', password: 'temporary-pass-1' }, actor);
    assert.equal(res.ok, false);
    assert.equal(res.forbidden, true);
  }
  assert.equal(users.setRole(made.user.id, 'owner', editor).forbidden, true);
  assert.equal(users.setLawyer(made.user.id, true, 'Seen', editor).forbidden, true);
  assert.equal(users.setActive(owner.id, false, editor).forbidden, true);
});

test('setLawyer needs a note; isLawyer and isOwner are separate', () => {
  const owner = freshAccounts('lawyer');
  const editor = users.createUser({ email: 'lee@site.test', name: 'Lee', password: 'temporary-pass-1' }, owner).user;
  assert.equal(users.isLawyer(editor), false);
  assert.equal(users.isOwner(editor), false);
  assert.equal(users.isOwner(owner), true);
  assert.equal(users.isLawyer(owner), false, 'an owner is not a lawyer');

  const noNote = users.setLawyer(editor.id, true, '   ', owner);
  assert.equal(noNote.ok, false);
  assert.match(noNote.problems[0], /what shows this person is a lawyer/);
  assert.equal(users.getUser(editor.id).is_lawyer, 0);

  const made = users.setLawyer(editor.id, true, 'Advocate and solicitor, practising certificate seen 2026-12-06', owner);
  assert.equal(made.ok, true);
  assert.equal(made.user.is_lawyer, 1);
  assert.equal(made.user.lawyer_note, 'Advocate and solicitor, practising certificate seen 2026-12-06');
  assert.equal(made.user.lawyer_set_by, 'Site Owner');
  assert.ok(made.user.lawyer_set_at);
  // Review F21: not in effect while the account is on the temporary password the owner gave it.
  assert.equal(users.isLawyer(made.user), false);
  assert.equal(users.lawyerExists(), false);
  assert.equal(users.changeOwnPassword(editor.id, { current: 'temporary-pass-1', next: 'lees-own-password', repeat: 'lees-own-password' }).ok, true);
  assert.equal(users.isLawyer(users.getUser(editor.id)), true);
  assert.equal(users.lawyerExists(), true);

  // The owner becomes a lawyer only the same way, and stays an owner.
  const self = users.setLawyer(owner.id, true, 'Practising certificate seen 2026-12-06', owner);
  assert.equal(users.isLawyer(self.user) && users.isOwner(self.user), true);

  // A deactivated lawyer is not a lawyer, and a deactivated account cannot be made one.
  users.setActive(editor.id, false, owner);
  assert.equal(users.isLawyer(users.getUser(editor.id)), false);
  users.setLawyer(editor.id, false, '', owner);
  const inactive = users.setLawyer(editor.id, true, 'Seen again', owner);
  assert.equal(inactive.ok, false);
  assert.match(inactive.problems[0], /deactivated/);

  const removed = users.setLawyer(owner.id, false, 'Certificate lapsed', owner);
  assert.equal(removed.user.is_lawyer, 0);
  assert.equal(users.lawyerExists(), false);
});

test('roles and deactivation never leave no owner, and the ADMIN_EMAIL account is always an active owner', () => {
  const owner = freshAccounts('owners');
  const refusedWith = (res, pattern) => {
    assert.equal(res.ok, false);
    assert.ok(res.problems.some((p) => pattern.test(p)), res.problems.join(' '));
  };
  // The only owner.
  refusedWith(users.setRole(owner.id, 'editor', owner), /ADMIN_EMAIL/);
  refusedWith(users.setActive(owner.id, false, owner), /ADMIN_EMAIL/);

  const second = users.createUser({ email: 'second@site.test', name: 'Second Owner', password: 'temporary-pass-2', role: 'owner' }, owner).user;
  // Another owner exists, but the ADMIN_EMAIL account is still protected.
  refusedWith(users.setRole(owner.id, 'editor', second), /ADMIN_EMAIL/);
  refusedWith(users.setActive(owner.id, false, second), /ADMIN_EMAIL/);
  assert.equal(users.setRole(second.id, 'editor', owner).ok, true);
  assert.equal(users.setRole(second.id, 'owner', owner).ok, true);
  refusedWith(users.setRole(second.id, 'manager', owner), /Choose a role/);

  // Without ADMIN_EMAIL, the last active owner is still protected.
  const savedEmail = config.admin.email;
  try {
    config.admin.email = '';
    assert.equal(users.setActive(owner.id, false, owner).ok, true, 'an owner may step down while another owner remains');
    refusedWith(users.setRole(second.id, 'editor', second), /last active owner/);
    refusedWith(users.setActive(second.id, false, second), /last active owner/);
    assert.equal(users.setActive(owner.id, true, second).ok, true);
    assert.equal(users.setRole(second.id, 'editor', second).ok, true, 'with two active owners one may become an editor');
    refusedWith(users.setRole(owner.id, 'editor', owner), /last active owner/);
  } finally {
    config.admin.email = savedEmail;
  }
  assert.equal(users.listUsers().length, 2);
  assert.equal(users.listUsers()[0].role, 'owner');
});

test('a deactivated user cannot sign in, and their sessions go at once', () => {
  const owner = freshAccounts('sessions');
  const editor = users.createUser({ email: 'mei@site.test', name: 'Mei', password: 'temporary-pass-3' }, owner).user;
  const signedIn = login('mei@site.test', 'temporary-pass-3');
  assert.ok(signedIn);
  const session = sessionFromToken(signedIn.token);
  assert.deepEqual({ ...session.user }, { id: editor.id, email: 'mei@site.test', name: 'Mei', role: 'editor', is_lawyer: 0, active: 1, must_change_password: 1 });

  // A change of lawyer status shows on the next request.
  users.setLawyer(editor.id, true, 'Practising certificate seen 2026-12-06', owner);
  assert.equal(sessionFromToken(signedIn.token).user.is_lawyer, 1);

  // Deactivated directly in the database: the session no longer counts.
  q.run('UPDATE users SET active = 0 WHERE id = ?', editor.id);
  assert.equal(sessionFromToken(signedIn.token), null);
  assert.equal(login('mei@site.test', 'temporary-pass-3'), null);
  q.run('UPDATE users SET active = 1 WHERE id = ?', editor.id);
  assert.ok(sessionFromToken(signedIn.token));

  // Deactivated through users.js: the sessions are deleted.
  assert.equal(users.setActive(editor.id, false, owner).ok, true);
  assert.equal(q.get('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', editor.id).n, 0);
  assert.equal(sessionFromToken(signedIn.token), null);
  assert.equal(login('mei@site.test', 'temporary-pass-3'), null);
  assert.equal(login('mei@site.test', 'wrong-password-xx'), null);

  assert.equal(users.setActive(editor.id, true, owner).ok, true);
  assert.ok(login('mei@site.test', 'temporary-pass-3'));
  assert.equal(users.getUser(editor.id).is_lawyer, 1, 'reactivating keeps the lawyer record');
});

/* ---------- settings ---------- */

test('edition and engine settings accept only well-formed values', () => {
  assert.deepEqual(parseSiteEdition(''), { value: 'MY', problem: '' });
  assert.deepEqual(parseSiteEdition('AU'), { value: 'AU', problem: '' });
  for (const bad of ['my', 'SG', 'MY,AU', 'Malaysia']) assert.match(parseSiteEdition(bad).problem, /SITE_EDITION/);
  assert.equal(parseSiteEdition('my').value, 'my', 'a bad value matches no article, so nothing can be scheduled');

  assert.equal(parseEngineEnabled('').value, false);
  assert.equal(parseEngineEnabled('0').value, false);
  assert.equal(parseEngineEnabled('1').value, true);
  assert.equal(parseEngineEnabled('true').value, true);
  for (const bad of ['yes', 'on', '2']) {
    assert.equal(parseEngineEnabled(bad).value, false);
    assert.match(parseEngineEnabled(bad).problem, /ENGINE_ENABLED/);
  }

  assert.deepEqual(parseEngineEditions('').value, ['MY']);
  assert.deepEqual(parseEngineEditions('MY,AU').value, ['MY', 'AU']);
  assert.deepEqual(parseEngineEditions(' AU , MY ').value, ['AU', 'MY']);
  for (const bad of ['my', 'MY,,AU', 'MY;AU', 'MY,MY', 'NZ', ',']) {
    assert.deepEqual(parseEngineEditions(bad).value, [], bad);
    assert.match(parseEngineEditions(bad).problem, /ENGINE_EDITIONS/);
  }

  assert.equal(parseRunAt('').value, '07:00');
  assert.equal(parseRunAt('00:00').value, '00:00');
  assert.equal(parseRunAt('23:59').value, '23:59');
  for (const bad of ['7:00', '24:00', '07:60', '0700', '07:00:00', 'seven']) {
    assert.equal(parseRunAt(bad).value, null, bad);
    assert.match(parseRunAt(bad).problem, /ENGINE_RUN_AT/);
  }

  // With nothing set, the defaults pass validation.
  assert.equal(config.siteEdition, 'MY');
  assert.deepEqual({ ...config.engine }, { enabled: false, editions: ['MY'], runAt: '07:00' });
  assert.deepEqual(validateConfig(), []);
});

test('the settings are checked when the server starts', () => {
  const out = execFileSync(process.execPath, [
    '--disable-warning=ExperimentalWarning', '--input-type=module', '-e',
    `import('./src/config.js').then((m) => process.stdout.write(JSON.stringify({ problems: m.validateConfig(), engine: m.config.engine, site: m.config.siteEdition })))`,
  ], { cwd: repoRoot, encoding: 'utf8', env: { ...process.env, SITE_EDITION: 'my', ENGINE_ENABLED: 'yes', ENGINE_EDITIONS: 'MY,NZ', ENGINE_RUN_AT: '7am' } });
  const res = JSON.parse(out);
  assert.equal(res.problems.length, 4);
  assert.deepEqual(res.engine, { enabled: false, editions: [], runAt: null });
  assert.equal(res.site, 'my');
});

/* ---------- constants ---------- */

test('flag types, severities, floors, stage notes and complaint kinds', () => {
  const legacy = ['reporting_restriction', 'anonymisation', 'ongoing_proceedings', 'uncertain_status', 'secondary_only', 'other'];
  const added = ['suppression_order', 'family_matter', 'child', 'sexual_offence', 'criminal_matter', 'private_names', 'pending_appeal',
    'protected_person', 'sensitive_subject', 'restricted_tribunal', 'source_permission', 'register_match', 'ai_draft', 'complaint', 'image_identity'];
  assert.deepEqual(Object.keys(C.FLAG_TYPES), [...legacy, ...added]);
  assert.equal(C.FLAG_TYPES.constructor, undefined, 'lookups have no prototype');

  assert.deepEqual(Object.keys(C.SEVERITIES).sort(), ['block', 'lawyer', 'redact', 'warn']);
  assert.equal(C.worstSeverity([]), null);
  assert.equal(C.worstSeverity(['warn', 'lawyer']), 'lawyer');
  assert.equal(C.worstSeverity(['lawyer', 'redact', 'warn']), 'redact');
  assert.equal(C.worstSeverity(['redact', 'block']), 'block');
  assert.equal(C.worstSeverity(['warn', 'nonsense']), 'block', 'an unknown severity counts as the worst');
  assert.deepEqual([...C.LAWYER_SEVERITIES], ['block', 'lawyer', 'redact']);
  assert.equal(C.isLawyerSeverity('warn'), false);

  const floorLawyer = ['reporting_restriction', 'anonymisation', 'suppression_order', 'family_matter', 'child', 'sexual_offence',
    'criminal_matter', 'protected_person', 'restricted_tribunal', 'register_match', 'complaint'];
  for (const t of floorLawyer) {
    assert.equal(C.SEVERITY_FLOOR[t], 'lawyer', t);
    assert.equal(C.manualSeverity(t, 'warn'), 'lawyer', t);
    assert.deepEqual(C.manualSeverityChoices(t), ['lawyer']);
  }
  for (const t of ['other', 'ongoing_proceedings', 'private_names', 'pending_appeal']) {
    assert.equal(C.SEVERITY_FLOOR[t], 'warn', t);
    assert.equal(C.manualSeverity(t, 'warn'), 'warn');
    assert.equal(C.manualSeverity(t, 'lawyer'), 'lawyer');
    assert.deepEqual(C.manualSeverityChoices(t), ['warn', 'lawyer']);
  }
  assert.equal(C.manualSeverity('other', 'whatever'), 'lawyer', 'an unknown choice is held for a lawyer');
  assert.equal(C.manualSeverity('not_a_type', 'warn'), 'lawyer');

  assert.match(C.stageNote('final', 'MY'), /Federal Court/);
  assert.match(C.stageNote('final', 'MY'), /Malaysia/);
  assert.match(C.stageNote('final', 'AU'), /High Court of Australia/);
  assert.doesNotMatch(C.stageNote('final', 'AU'), /Malaysia/);
  assert.equal(C.stageNote('decided_first', 'AU'), C.STAGES.decided_first.note);
  assert.doesNotMatch(C.stageNote('final', 'NZ'), /Malaysia|Australia/);
  assert.equal(C.stageNote('nonsense', 'MY'), '');

  assert.deepEqual(Object.keys(C.COMPLAINT_KINDS), ['court_order', 'suppression_or_nonpublication', 'lawyer_letter', 'correction_request', 'takedown_request', 'other']);
  for (const k of ['court_order', 'suppression_or_nonpublication', 'lawyer_letter']) {
    assert.equal(C.COMPLAINT_KINDS[k].autoTakedown, true);
    assert.equal(C.COMPLAINT_KINDS[k].severity, 'lawyer');
    assert.equal(C.COMPLAINT_KINDS[k].prefillRestriction, true);
  }
  assert.equal(C.COMPLAINT_KINDS.correction_request.severity, 'warn');
  for (const k of Object.keys(C.COMPLAINT_KINDS)) {
    const kind = C.COMPLAINT_KINDS[k];
    assert.ok(C.FLAG_TYPES[kind.flagType]);
    assert.equal(C.manualSeverity(kind.flagType, kind.severity), kind.severity, `${k} respects the floor of ${kind.flagType}`);
  }

  assert.deepEqual(Object.keys(C.EDITIONS), ['MY', 'AU']);
  assert.equal(C.EDITIONS.AU.timeZone, 'Australia/Sydney');
  assert.equal(C.EDITIONS.MY.timeZone, 'Asia/Kuala_Lumpur');
  assert.deepEqual(Object.keys(C.USER_ROLES), ['owner', 'editor']);

  // No dashes in anything a person reads.
  const copy = JSON.stringify([C.FLAG_TYPES, C.SEVERITIES, C.STAGE_NOTES, C.COMPLAINT_KINDS, C.SOURCE_PERMISSIONS, C.CANDIDATE_STATUSES, C.TEXT_STATUSES]);
  assert.doesNotMatch(copy, /[\u2013\u2014]/);
});
