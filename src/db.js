import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor')),
  is_lawyer INTEGER NOT NULL DEFAULT 0 CHECK (is_lawyer IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  lawyer_note TEXT NOT NULL DEFAULT '',
  lawyer_set_by TEXT,
  lawyer_set_at TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 1 CHECK (must_change_password IN (0, 1)),
  password_set_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS articles (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'court_update',
  status TEXT NOT NULL DEFAULT 'draft',
  hook TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  dek TEXT NOT NULL DEFAULT '',
  what_happened TEXT NOT NULL DEFAULT '',
  decision TEXT NOT NULL DEFAULT '',
  why_it_matters TEXT NOT NULL DEFAULT '',
  limits TEXT NOT NULL DEFAULT '',
  record TEXT NOT NULL DEFAULT '',
  next_step_kind TEXT NOT NULL DEFAULT 'newsletter',
  next_step_text TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  court TEXT NOT NULL DEFAULT '',
  court_place TEXT NOT NULL DEFAULT '',
  jurisdiction TEXT NOT NULL DEFAULT 'Malaysia',
  case_name TEXT NOT NULL DEFAULT '',
  case_ref TEXT NOT NULL DEFAULT '',
  decision_date TEXT NOT NULL DEFAULT '',
  procedural_stage TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  art TEXT NOT NULL DEFAULT '',
  image_path TEXT NOT NULL DEFAULT '',
  image_alt TEXT NOT NULL DEFAULT '',
  image_credit TEXT NOT NULL DEFAULT '',
  image_licence TEXT NOT NULL DEFAULT '',
  image_source TEXT NOT NULL DEFAULT '',
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  scheduled_for TEXT,
  published_at TEXT,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  source_checked_by TEXT, source_checked_at TEXT,
  reviewed_by TEXT, reviewed_at TEXT,
  approved_by TEXT, approved_at TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  edition TEXT NOT NULL DEFAULT 'MY',
  ai_assisted INTEGER NOT NULL DEFAULT 0 CHECK (ai_assisted IN (0, 1)),
  candidate_id INTEGER,
  court_code TEXT NOT NULL DEFAULT '',
  party_terms TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS articles_public ON articles(status, published_at);
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  url TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  source_type TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  checked INTEGER NOT NULL DEFAULT 0,
  checked_by TEXT, checked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS flags (
  id INTEGER PRIMARY KEY,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  flag_type TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  auto INTEGER NOT NULL DEFAULT 0,
  resolved INTEGER NOT NULL DEFAULT 0,
  resolution_note TEXT NOT NULL DEFAULT '',
  resolved_by TEXT, resolved_at TEXT,
  created_at TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'warn' CHECK (severity IN ('block', 'lawyer', 'redact', 'warn')),
  rule_id TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  cond_key TEXT NOT NULL DEFAULT '',
  cleared_at TEXT,
  resolved_by_user_id INTEGER,
  resolved_surface_hash TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS revisions (
  id INTEGER PRIMARY KEY,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  note TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS social_drafts (
  id INTEGER PRIMARY KEY,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  format TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'template',
  translated INTEGER NOT NULL DEFAULT 1,
  review_status TEXT NOT NULL DEFAULT 'unreviewed',
  reviewed_by TEXT, reviewed_at TEXT,
  updated_at TEXT NOT NULL,
  gate TEXT NOT NULL DEFAULT '',
  gate_at TEXT,
  UNIQUE(article_id, lang, format)
);
CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  topics TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT '',
  source_path TEXT NOT NULL DEFAULT '',
  consent_text TEXT NOT NULL DEFAULT '',
  consent_at TEXT,
  confirmed_at TEXT,
  unsubscribed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workshops (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'concept',
  presenter TEXT NOT NULL DEFAULT '',
  presenter_bio TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER,
  price_cents INTEGER,
  delivery TEXT NOT NULL DEFAULT '',
  delivery_details TEXT NOT NULL DEFAULT '',
  capacity INTEGER,
  payment_url TEXT NOT NULL DEFAULT '',
  payment_instructions TEXT NOT NULL DEFAULT '',
  confirmed_by TEXT, confirmed_at TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workshop_interest (
  id INTEGER PRIMARY KEY,
  workshop_id INTEGER REFERENCES workshops(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL DEFAULT '',
  price_band TEXT NOT NULL DEFAULT '',
  format_pref TEXT NOT NULL DEFAULT '',
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  workshop_id INTEGER NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested',
  amount_cents INTEGER NOT NULL DEFAULT 0,
  payment_ref TEXT NOT NULL DEFAULT '',
  paid_at TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  consent_contact_at TEXT NOT NULL,
  consent_share_at TEXT,
  recipient_snapshot TEXT NOT NULL,
  connection_snapshot TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  article_id INTEGER,
  source TEXT NOT NULL DEFAULT '',
  ref_host TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  new_visit INTEGER NOT NULL DEFAULT 0,
  is_returning INTEGER NOT NULL DEFAULT 0,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_day ON events(day, type);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS judgment_sources (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  edition TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'manual' CHECK (kind IN ('rss', 'atom', 'manual')),
  feed_url TEXT NOT NULL DEFAULT '',
  allowed_hosts TEXT NOT NULL DEFAULT '[]',
  permission TEXT NOT NULL DEFAULT 'not_recorded' CHECK (permission IN ('not_recorded', 'auto_allowed', 'person_only', 'refused')),
  ai_allowed INTEGER NOT NULL DEFAULT 0 CHECK (ai_allowed IN (0, 1)),
  permission_note TEXT NOT NULL DEFAULT '',
  permission_by TEXT,
  permission_by_user_id INTEGER,
  permission_at TEXT,
  research_note TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS candidates (
  id INTEGER PRIMARY KEY,
  edition TEXT NOT NULL,
  source_key TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  citation TEXT NOT NULL DEFAULT '',
  case_name TEXT NOT NULL DEFAULT '',
  court TEXT NOT NULL DEFAULT '',
  court_code TEXT NOT NULL DEFAULT '',
  decision_date TEXT NOT NULL DEFAULT '',
  grounds_date TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  practice_area TEXT NOT NULL DEFAULT '',
  file_numbers TEXT NOT NULL DEFAULT '[]',
  party_terms TEXT NOT NULL DEFAULT '[]',
  parties_text TEXT NOT NULL DEFAULT '',
  restriction_notice TEXT NOT NULL DEFAULT '',
  appeal_from TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  text_hash TEXT NOT NULL DEFAULT '',
  text_status TEXT NOT NULL DEFAULT 'none' CHECK (text_status IN ('full', 'none', 'truncated')),
  text_length INTEGER NOT NULL DEFAULT 0,
  text_cleared_at TEXT,
  fetch_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  scores TEXT NOT NULL DEFAULT '',
  gate TEXT NOT NULL DEFAULT '',
  gate_at TEXT,
  reason TEXT NOT NULL DEFAULT '',
  article_id INTEGER REFERENCES articles(id) ON DELETE SET NULL,
  released_by TEXT,
  released_by_user_id INTEGER,
  released_at TEXT,
  release_note TEXT NOT NULL DEFAULT '',
  released_keys TEXT NOT NULL DEFAULT '[]',
  release_instruction TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS restrictions (
  id INTEGER PRIMARY KEY,
  edition TEXT NOT NULL,
  court TEXT NOT NULL DEFAULT '',
  case_ref TEXT NOT NULL DEFAULT '',
  terms TEXT NOT NULL DEFAULT '',
  order_text TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL DEFAULT '',
  expires_at TEXT,
  expires_set_by TEXT,
  candidate_id INTEGER,
  complaint_id INTEGER,
  added_by TEXT NOT NULL DEFAULT '',
  added_by_user_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  removed_by TEXT,
  removed_by_user_id INTEGER,
  removed_at TEXT,
  removed_note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY,
  article_id INTEGER REFERENCES articles(id) ON DELETE SET NULL,
  received_at TEXT NOT NULL DEFAULT '',
  from_name TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('court_order', 'suppression_or_nonpublication', 'lawyer_letter', 'correction_request', 'takedown_request', 'other')),
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  took_down INTEGER NOT NULL DEFAULT 0 CHECK (took_down IN (0, 1)),
  restriction_id INTEGER,
  action TEXT NOT NULL DEFAULT '',
  logged_by TEXT NOT NULL DEFAULT '',
  logged_by_user_id INTEGER,
  handled_by TEXT,
  closed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS engine_runs (
  id INTEGER PRIMARY KEY,
  edition TEXT NOT NULL,
  trigger TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'running',
  started_by TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL,
  finished_at TEXT,
  collected INTEGER NOT NULL DEFAULT 0,
  blocked INTEGER NOT NULL DEFAULT 0,
  triaged INTEGER NOT NULL DEFAULT 0,
  drafted INTEGER NOT NULL DEFAULT 0,
  errors TEXT NOT NULL DEFAULT '[]',
  report TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS slug_gone (
  slug TEXT PRIMARY KEY,
  article_id INTEGER,
  gone_at TEXT NOT NULL
);
`;

let db;
const statements = new Map();
let txDepth = 0;
let txFailure = null;

export function openDb(file) {
  const target = file || path.join(config.dataDir, 'lawgistics.db');
  if (target !== ':memory:') fs.mkdirSync(path.dirname(target), { recursive: true });
  db = new DatabaseSync(target);
  statements.clear();
  txDepth = 0;
  txFailure = null;
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  // Column additions and the versioned steps run as one transaction, so an upgrade is all or nothing.
  db.exec('BEGIN IMMEDIATE');
  try {
    migrate();
    upgrade();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return db;
}

/**
 * Add columns introduced after a database was first created. Safe to run on every start.
 * Each column here is also in SCHEMA, so a new database and an upgraded one end up the same.
 * Never put an index on one of these columns in SCHEMA: SCHEMA runs before this, so the column
 * would not exist yet on an older database. Indexes go in UPGRADES below.
 */
const ADDED_COLUMNS = [
  ['articles', 'hook', "TEXT NOT NULL DEFAULT ''"],
  ['articles', 'court_place', "TEXT NOT NULL DEFAULT ''"],
  ['articles', 'art', "TEXT NOT NULL DEFAULT ''"], // no longer used; kept so older databases match
  ['articles', 'image_source', "TEXT NOT NULL DEFAULT ''"],
  ['subscribers', 'audience', "TEXT NOT NULL DEFAULT ''"],
  ['enquiries', 'connection_snapshot', "TEXT NOT NULL DEFAULT ''"],
  // Roles. A user is an owner or an editor; being a lawyer is separate and needs a note.
  ['users', 'role', "TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor'))"],
  ['users', 'is_lawyer', 'INTEGER NOT NULL DEFAULT 0 CHECK (is_lawyer IN (0, 1))'],
  ['users', 'active', 'INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))'],
  ['users', 'lawyer_note', "TEXT NOT NULL DEFAULT ''"],
  ['users', 'lawyer_set_by', 'TEXT'],
  ['users', 'lawyer_set_at', 'TEXT'],
  // A password an owner set is temporary: the person chooses their own at the next sign-in before anything else,
  // and lawyer status counts only after that (review F21). Accounts that existed before this column were all
  // given their password by an owner, so they start at 1; the ADMIN_EMAIL account is set to 0 at boot.
  ['users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 1 CHECK (must_change_password IN (0, 1))'],
  ['users', 'password_set_at', 'TEXT'],
  // Editions and the daily engine. published_at already records the first publication: it is set once and kept on unpublish.
  ['articles', 'edition', "TEXT NOT NULL DEFAULT 'MY'"],
  ['articles', 'ai_assisted', 'INTEGER NOT NULL DEFAULT 0 CHECK (ai_assisted IN (0, 1))'],
  ['articles', 'candidate_id', 'INTEGER'],
  ['articles', 'court_code', "TEXT NOT NULL DEFAULT ''"],
  ['articles', 'party_terms', "TEXT NOT NULL DEFAULT '[]'"], // admin only, never shown on a public page
  // The legal gate. An automatic flag is identified by (article_id, flag_type, rule_id, cond_key).
  ['flags', 'severity', "TEXT NOT NULL DEFAULT 'warn' CHECK (severity IN ('block', 'lawyer', 'redact', 'warn'))"],
  ['flags', 'rule_id', "TEXT NOT NULL DEFAULT ''"],
  ['flags', 'evidence', "TEXT NOT NULL DEFAULT ''"],
  ['flags', 'cond_key', "TEXT NOT NULL DEFAULT ''"],
  ['flags', 'cleared_at', 'TEXT'],
  ['flags', 'resolved_by_user_id', 'INTEGER'],
  ['flags', 'resolved_surface_hash', "TEXT NOT NULL DEFAULT ''"],
  // Gate findings on a social draft: '' means it has never been gated, '[]' that it was gated and nothing was found.
  ['social_drafts', 'gate', "TEXT NOT NULL DEFAULT ''"],
  ['social_drafts', 'gate_at', 'TEXT'],
];
function migrate() {
  for (const [table, column, type] of ADDED_COLUMNS) {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
    if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

/**
 * Versioned steps, run once each, in order, after the column additions (PRAGMA user_version).
 * Every index on a column in ADDED_COLUMNS, and every index on the engine tables, is created here.
 * Add a new step with the next version number; never change a step that has shipped.
 */
const UPGRADES = [
  {
    version: 1,
    run() {
      // A legacy database can only hold one automatic flag of each type per article, all with an empty
      // rule_id and cond_key. If a race ever left two, keep both: give the later ones a key of their own.
      db.exec(`UPDATE flags SET cond_key = 'legacy-' || id
        WHERE auto = 1 AND EXISTS (
          SELECT 1 FROM flags f2 WHERE f2.auto = 1 AND f2.article_id = flags.article_id AND f2.flag_type = flags.flag_type
            AND f2.rule_id = flags.rule_id AND f2.cond_key = flags.cond_key AND f2.id < flags.id)`);
      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS flags_auto_key ON flags(article_id, flag_type, rule_id, cond_key) WHERE auto = 1;
        CREATE UNIQUE INDEX IF NOT EXISTS articles_candidate ON articles(candidate_id) WHERE candidate_id IS NOT NULL;
        CREATE INDEX IF NOT EXISTS articles_edition ON articles(edition, status, published_at);
        CREATE UNIQUE INDEX IF NOT EXISTS candidates_citation ON candidates(edition, citation) WHERE citation <> '';
        CREATE UNIQUE INDEX IF NOT EXISTS candidates_url ON candidates(edition, url) WHERE url <> '';
        CREATE INDEX IF NOT EXISTS candidates_status ON candidates(edition, status, updated_at);
        CREATE INDEX IF NOT EXISTS candidates_text_hash ON candidates(edition, text_hash) WHERE text_hash <> '';
        CREATE INDEX IF NOT EXISTS restrictions_edition ON restrictions(edition, removed_at);
        CREATE INDEX IF NOT EXISTS complaints_article ON complaints(article_id);
        CREATE INDEX IF NOT EXISTS complaints_status ON complaints(status, created_at);
        CREATE INDEX IF NOT EXISTS engine_runs_edition ON engine_runs(edition, started_at);
      `);
      // A manual reporting-restriction or anonymisation check that is still open now needs a lawyer.
      db.exec(`UPDATE flags SET severity = 'lawyer'
        WHERE auto = 0 AND resolved = 0 AND severity = 'warn' AND flag_type IN ('reporting_restriction', 'anonymisation')`);
      // The account named by ADMIN_EMAIL is the owner (bootstrapAdmin also does this on every start).
      if (config.admin.email) db.prepare(`UPDATE users SET role = 'owner', active = 1 WHERE email = ?`).run(config.admin.email);
      // Not done here: giving existing automatic flags their rule_id and cond_key. That needs the legal gate,
      // so the workflow code does it for every automatic flag whose rule_id is still ''.
    },
  },
];
export const DB_VERSION = UPGRADES[UPGRADES.length - 1].version;

function upgrade() {
  const current = Number(db.prepare('PRAGMA user_version').get().user_version) || 0;
  for (const step of UPGRADES) {
    if (step.version <= current) continue;
    step.run();
    db.exec(`PRAGMA user_version = ${Number(step.version)}`);
  }
}

/** The schema version of the open database (PRAGMA user_version). */
export function dbVersion() {
  if (!db) openDb();
  return Number(db.prepare('PRAGMA user_version').get().user_version) || 0;
}

function stmt(sql) {
  if (!db) openDb();
  let s = statements.get(sql);
  if (!s) {
    s = db.prepare(sql);
    statements.set(sql, s);
  }
  return s;
}

export const q = {
  get: (sql, ...p) => stmt(sql).get(...p),
  all: (sql, ...p) => stmt(sql).all(...p),
  run: (sql, ...p) => stmt(sql).run(...p),
};

/** True while a tx() is running. */
export const inTx = () => txDepth > 0;

/**
 * Run fn in one transaction. Re-entrant: only the outermost call issues BEGIN IMMEDIATE and COMMIT or
 * ROLLBACK; an inner tx() just runs fn inside it. fn must be synchronous.
 * An error thrown inside any tx() dooms the whole transaction. Even if an outer function catches it and
 * carries on, the outermost tx() rolls everything back and throws that error, so a half-done step never
 * commits.
 */
export function tx(fn) {
  if (!db) openDb();
  if (txDepth > 0) {
    txDepth++;
    try {
      const out = fn();
      if (out && typeof out.then === 'function') throw new Error('tx() needs a synchronous function.');
      return out;
    } catch (err) {
      txFailure ??= err;
      throw err;
    } finally {
      txDepth--;
    }
  }
  db.exec('BEGIN IMMEDIATE');
  txDepth = 1;
  txFailure = null;
  try {
    const out = fn();
    if (out && typeof out.then === 'function') throw new Error('tx() needs a synchronous function.');
    if (txFailure) throw txFailure;
    db.exec('COMMIT');
    return out;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // The transaction is already gone (for example SQLite rolled it back itself); nothing to undo.
    }
    throw err;
  } finally {
    txDepth = 0;
    txFailure = null;
  }
}

export const now = () => new Date().toISOString();
