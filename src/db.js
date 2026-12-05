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
  created_at TEXT NOT NULL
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
  is_demo INTEGER NOT NULL DEFAULT 0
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
  created_at TEXT NOT NULL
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
CREATE TABLE IF NOT EXISTS page_signoffs (
  id INTEGER PRIMARY KEY,
  page TEXT NOT NULL,
  lang TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  signed_by TEXT NOT NULL,
  signed_role TEXT NOT NULL DEFAULT '',
  language_checked_by TEXT NOT NULL DEFAULT '',
  statement TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  withdrawn_at TEXT,
  withdrawn_by TEXT,
  withdrawn_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS page_signoffs_latest ON page_signoffs(page, lang, id);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
`;

let db;
const statements = new Map();

export function openDb(file) {
  const target = file || path.join(config.dataDir, 'lawgistics.db');
  if (target !== ':memory:') fs.mkdirSync(path.dirname(target), { recursive: true });
  db = new DatabaseSync(target);
  statements.clear();
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  migrate();
  return db;
}

/** Add columns introduced after a database was first created. Safe to run on every start. */
const ADDED_COLUMNS = [
  ['articles', 'hook', "TEXT NOT NULL DEFAULT ''"],
  ['articles', 'court_place', "TEXT NOT NULL DEFAULT ''"],
  ['articles', 'art', "TEXT NOT NULL DEFAULT ''"], // no longer used; kept so older databases match
  ['articles', 'image_source', "TEXT NOT NULL DEFAULT ''"],
  ['subscribers', 'audience', "TEXT NOT NULL DEFAULT ''"],
  ['enquiries', 'connection_snapshot', "TEXT NOT NULL DEFAULT ''"],
  // When the reader-facing text last changed (a substantive edit). updated_at also moves on edits readers never see.
  ['articles', 'content_updated_at', 'TEXT'],
];
function migrate() {
  for (const [table, column, type] of ADDED_COLUMNS) {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
    if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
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

export function tx(fn) {
  if (!db) openDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export const now = () => new Date().toISOString();
