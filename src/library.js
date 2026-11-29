import fs from 'node:fs';
import { config } from './config.js';

/**
 * The Court Edit: recent decisions from the existing Lawgistics case library (lawgistics.my/court-updates).
 *
 * The library publishes an index of its summaries. We read it on the server, keep a validated copy in memory,
 * and never let a slow or failed fetch affect a page: if nothing has loaded, the section is simply not shown.
 */

let state = { items: [], count: 0, latestAdded: '', fetchedAt: 0, error: '' };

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
      url: url.href,
    });
  }
  // Newest additions first; the library's own order is kept within a day.
  return out.map((x, i) => ({ x, i })).sort((a, b) => (b.x.added || '').localeCompare(a.x.added || '') || a.i - b.i).map((p) => p.x);
}

function accept(data) {
  const items = normaliseIndex(data);
  if (!items.length) throw new Error('index was empty or not in the expected format');
  state = { items, count: items.length, latestAdded: items[0].added, fetchedAt: Date.now(), error: '' };
}

export async function refreshLibrary() {
  try {
    if (config.libraryIndexFile) {
      accept(JSON.parse(fs.readFileSync(config.libraryIndexFile, 'utf8')));
      return true;
    }
    if (!config.libraryIndexUrl || config.isTest) return false;
    const res = await fetch(config.libraryIndexUrl, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`library index responded ${res.status}`);
    accept(await res.json());
    return true;
  } catch (err) {
    state.error = err.message;
    return false;
  }
}

/** The n most recent additions to the library, shown in order of decision date, latest first. */
export const courtEdit = (n = 8) =>
  state.items
    .slice(0, n)
    .map((x, i) => ({ x, i }))
    .sort((a, b) => (b.x.decidedIso || '').localeCompare(a.x.decidedIso || '') || a.i - b.i)
    .map((p) => p.x);
export const libraryStats = () => ({ count: state.count, latestAdded: state.latestAdded, error: state.error, fetchedAt: state.fetchedAt });

/** Link to an area-of-law page in the library, e.g. "Land and property" -> /court-updates/areas/land-and-property/ */
export function areaUrl(area) {
  const slug = String(area || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    return new URL(`areas/${slug}/`, config.libraryUrl).href;
  } catch {
    return config.libraryUrl;
  }
}
