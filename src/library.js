import fs from 'node:fs';
import { config } from './config.js';
import { EDITIONS } from './constants.js';
import { listActiveRestrictions, getSetting } from './repo.js';
import { runGate, worstOf } from './gate/index.js';
import { clip, hashKey } from './gate/normalise.js';

/**
 * The Court Edit: recent decisions from the existing Lawgistics case library (lawgistics.my/court-updates).
 *
 * The library publishes an index of its summaries. We read it on the server, keep a validated copy in memory,
 * and never let a slow or failed fetch affect a page: if nothing has loaded, the section is simply not shown.
 *
 * Every entry passes the legal gate before it is shown (A29, DECISIONS 10): the case-name rules (CRIMINAL, the
 * FAMILY court codes, CHILD_COURT, PSEUDONYM, PROTECTED, RESTRICTED_PROCEEDING) and the restrictions register
 * (REGISTER, which also reads the case number `n`). An entry with a block finding is dropped from every surface
 * that shows the library (the home page, /court-edit, /for-lawyers and the newsletter), because they all read
 * courtEdit(). Dropped entries are kept in memory with their findings for /admin/engine (libraryDropped()).
 */

let state = { all: [], items: [], dropped: [], count: 0, latestAdded: '', fetchedAt: 0, error: '', gatedAt: '', gateError: '' };

const libraryOrigin = () => {
  try {
    return new URL(config.libraryUrl).origin;
  } catch {
    return '';
  }
};

const str = (v, max = 400) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** The first full date in the library's free-text decision field ("7 May 2026 (orders); grounds ..."), as YYYY-MM-DD. */
export function firstDate(text) {
  const m = /\b(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})\b/i.exec(typeof text === 'string' ? text : '');
  if (!m) return '';
  const day = Number(m[1]);
  if (day < 1 || day > 31) return '';
  return `${m[3]}-${String(MONTHS.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The library's case number field `n`: one number, several separated by ";" or new lines, or a list. */
function caseNumbers(v) {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[;\n]/) : [];
  return [...new Set(list.map((x) => str(x, 120)).filter(Boolean))].slice(0, 10);
}

/** Keep only well-formed entries whose link points into the library itself. Pure; exported for tests. */
export function normaliseIndex(data, origin = libraryOrigin()) {
  if (!Array.isArray(data)) return [];
  const out = [];
  for (const it of data) {
    if (!it || typeof it !== 'object') continue;
    const title = str(it.t, 300);
    const path = str(it.u, 300);
    if (!title || !path.startsWith('/')) continue;
    let url;
    try {
      url = new URL(path, origin);
    } catch {
      continue;
    }
    if (url.origin !== origin) continue;
    out.push({
      title,
      headline: str(it.h, 200),
      takeaway: str(it.k, 600),
      court: str(it.c, 120),
      level: str(it.l, 10),
      decided: str(it.d, 80),
      decidedIso: firstDate(it.d),
      added: /^\d{4}-\d{2}-\d{2}$/.test(it.p || '') ? it.p : '',
      outcome: str(it.o, 80),
      areas: Array.isArray(it.a) ? it.a.map((a) => str(a, 60)).filter(Boolean).slice(0, 3) : [],
      // The case number(s), read only for matching the restrictions register; never shown.
      caseNumbers: caseNumbers(it.n),
      url: url.href,
    });
  }
  // Newest additions first; the library's own order is kept within a day.
  return out.map((x, i) => ({ x, i })).sort((a, b) => (b.x.added || '').localeCompare(a.x.added || '') || a.i - b.i).map((p) => p.x);
}

/* ---------- the legal gate on library entries ---------- */

/** The library is the Malaysian case library. The site's own edition is gated too when it differs (fail closed). */
export const LIBRARY_EDITION = 'MY';
const libraryEditions = () => [...new Set([LIBRARY_EDITION, String(config.siteEdition ?? '').toUpperCase()])].filter((e) => EDITIONS[e]);

function clock(at) {
  if (at instanceof Date && !Number.isNaN(at.getTime())) return at;
  if (at !== undefined && at !== null && at !== '') {
    const d = new Date(at);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

const errorFinding = (why, key) => ({
  rule_id: 'GATE_ERROR', flag_type: 'other', severity: 'block', message: `The legal gate could not check this entry: ${clip(why, 160)}`,
  evidence: '', cond_key: hashKey('GATE_ERROR', 'block', 'library', key),
});
const slim = (f) => ({ rule_id: f.rule_id, flag_type: f.flag_type, severity: f.severity, message: f.message, evidence: clip(f.evidence ?? '', 200), cond_key: f.cond_key });

/** The gate's findings on one entry, for each edition, without repeats. */
function gateEntry(item, { restrictions, knownBodies, at }) {
  const seen = new Set();
  const findings = [];
  for (const edition of libraryEditions()) {
    let res;
    try {
      res = runGate({
        edition,
        stage: 'library',
        meta: { case_name: item.title, court: item.court, decision_date: item.decidedIso, n: item.caseNumbers },
        text: [item.headline, item.takeaway].filter(Boolean).join('\n'),
        restrictions,
        known_bodies: knownBodies,
        now: at,
      });
    } catch (err) {
      res = { findings: [errorFinding(err && err.message ? err.message : String(err), edition)] };
    }
    for (const f of res.findings) {
      const k = `${f.rule_id}|${f.cond_key}`;
      if (seen.has(k)) continue;
      seen.add(k);
      findings.push(slim(f));
    }
  }
  return findings;
}

/**
 * Split entries into those shown and those dropped. An entry with a block finding is dropped. When the register
 * cannot be read, every entry is dropped: nothing is shown that has not been checked against it (fail closed).
 * Every kept entry carries its own findings (warn or lawyer level) for the admin pages.
 */
function gateEntries(all, at) {
  let restrictions;
  let knownBodies = '';
  try {
    const byId = new Map();
    for (const ed of libraryEditions()) for (const r of listActiveRestrictions(ed, at)) byId.set(r.id, r);
    restrictions = [...byId.values()];
    knownBodies = getSetting('known_bodies', '');
  } catch (err) {
    const why = `the restrictions register could not be read (${err && err.message ? err.message : err})`;
    return { kept: [], dropped: all.map((item) => ({ ...item, findings: [errorFinding(why, 'register')] })), gateError: why };
  }
  const kept = [];
  const dropped = [];
  for (const item of all) {
    const findings = gateEntry(item, { restrictions, knownBodies, at });
    if (worstOf(findings) === 'block') dropped.push({ ...item, findings });
    else kept.push({ ...item, findings });
  }
  return { kept, dropped, gateError: '' };
}

function applyGate(all, at) {
  const when = clock(at);
  const g = gateEntries(all, when);
  state = { ...state, items: g.kept, dropped: g.dropped, gatedAt: when.toISOString(), gateError: g.gateError };
  return { checked: all.length, shown: g.kept.length, dropped: g.dropped.length, error: g.gateError };
}

function accept(data, at) {
  const all = normaliseIndex(data);
  if (!all.length) throw new Error('index was empty or not in the expected format');
  state = { ...state, all, count: all.length, latestAdded: all[0].added, fetchedAt: Date.now(), error: '' };
  applyGate(all, at);
}

/**
 * Read the library index and gate every entry. On a failed read the last good copy is kept, and gated again so
 * a restriction added since is applied. Returns true when a fresh index was read.
 */
export async function refreshLibrary({ now: at } = {}) {
  try {
    if (config.libraryIndexFile) {
      accept(JSON.parse(fs.readFileSync(config.libraryIndexFile, 'utf8')), at);
      return true;
    }
    if (!config.libraryIndexUrl || config.isTest) return false;
    const res = await fetch(config.libraryIndexUrl, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`library index responded ${res.status}`);
    accept(await res.json(), at);
    return true;
  } catch (err) {
    state.error = err.message;
    if (state.all.length) applyGate(state.all, at);
    return false;
  }
}

/**
 * Gate the entries already read again, at once: call it when the restrictions register changes. Returns
 * { checked, shown, dropped, error }.
 */
export function regateLibrary({ now: at } = {}) {
  return applyGate(state.all, at);
}

/** The entries the gate dropped, each with its findings, for /admin/engine. */
export const libraryDropped = () => state.dropped.map((d) => ({ ...d, findings: d.findings.map((f) => ({ ...f })) }));

/** The n most recent additions to the library, shown in order of decision date, latest first. */
export const courtEdit = (n = 8) =>
  state.items
    .slice(0, n)
    .map((x, i) => ({ x, i }))
    .sort((a, b) => (b.x.decidedIso || '').localeCompare(a.x.decidedIso || '') || a.i - b.i)
    .map((p) => {
      const { findings, ...entry } = p.x; // findings are for the admin pages only
      return entry;
    });
/** Entries that are shown but carry a finding below block (a lawyer or warn signal), for /admin/engine. */
export const libraryFindings = () => state.items.filter((x) => x.findings && x.findings.length).map((x) => ({ ...x, findings: x.findings.map((f) => ({ ...f })) }));
export const libraryStats = () => ({
  count: state.count, latestAdded: state.latestAdded, error: state.error, fetchedAt: state.fetchedAt,
  shown: state.items.length, dropped: state.dropped.length, gatedAt: state.gatedAt, gateError: state.gateError,
});

/** Link to an area-of-law page in the library, e.g. "Land and property" -> /court-updates/areas/land-and-property/ */
export function areaUrl(area) {
  const slug = String(area || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    return new URL(`areas/${slug}/`, config.libraryUrl).href;
  } catch {
    return config.libraryUrl;
  }
}
