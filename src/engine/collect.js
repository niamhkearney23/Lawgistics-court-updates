/**
 * Collection from feeds (DESIGN collect.js, A6, A7, A8, A22, A26, A32, A34).
 *
 * For each enabled rss or atom source of the edition whose permission is auto_allowed:
 *  - the feed is fetched (15 s, 5 MB) from its own host, over https, with redirects checked by hand;
 *  - at most 50 items are read;
 *  - an item whose link is not https on the source's own hosts becomes a candidate held by SOURCE and is
 *    never fetched;
 *  - otherwise the judgment page is fetched (20 s, 10 MB) and kept only when it is text/html or text/plain;
 *  - the gate reads the whole text before it is cut for storage.
 * Errors are collected and returned, never thrown.
 */
import { q, now as nowIso } from '../db.js';
import { getSetting } from '../repo.js';
import { resolveDeps } from './deps.js';
import { listSources } from './sources.js';
import { parseFeed, htmlToText } from './parse.js';
import { safeFetch, linkProblem, keptKind, FEED_TIMEOUT_MS, PAGE_TIMEOUT_MS, FEED_MAX_BYTES, PAGE_MAX_BYTES } from './fetch.js';
import { citationFromTitle, caseNameFromTitle, headerFacts } from './extract.js';
import { ENGINE_ACTOR, MIN_TEXT, findDuplicate, insertCandidate, gateCandidate, linkRefusedNote, textHash } from './store.js';
import { linkAppeal } from './appeal.js';

export const MAX_ITEMS = 50;
const tick = () => new Promise((r) => setImmediate(r));

/** Enabled feed sources of an edition whose permission allows automatic collection. */
export function feedSources(edition) {
  return listSources().filter(
    (s) => s.edition === edition && Number(s.enabled) === 1 && (s.kind === 'rss' || s.kind === 'atom') && s.permission === 'auto_allowed',
  );
}

/**
 * The text of a fetched judgment page and what it means for the gate:
 * { text, text_status, fetch_note }. text_status is 'full' only for a kept content type read in full.
 */
export function pageText(page) {
  if (!page) return { text: '', text_status: 'none', fetch_note: 'The judgment page was not fetched.' };
  if (page.linkProblem) return { text: '', text_status: 'none', fetch_note: linkRefusedNote(page.linkProblem) };
  if (!page.ok) return { text: '', text_status: 'none', fetch_note: `The judgment page could not be fetched: ${page.error}.` };
  const kind = keptKind(page.contentType);
  if (!kind) return { text: '', text_status: 'none', fetch_note: `Not kept: the page is ${page.contentType || 'of no stated type'}, not text/html or text/plain.` };
  const text = kind === 'html' ? htmlToText(page.text) : htmlToText(page.text.replace(/</g, '&lt;'));
  if (page.overCap) return { text, text_status: 'truncated', fetch_note: 'The judgment page is larger than the 10 MB read limit, so it was not read in full.' };
  const note = text.length < MIN_TEXT ? `The judgment page gave ${text.length} characters of text.` : '';
  return { text, text_status: 'full', fetch_note: note };
}

/**
 * collectFeeds({ edition, ai, now, fetchImpl, signal, feedTimeoutMs, pageTimeoutMs })
 * The timeouts can only be shortened (tests); they never exceed 15 s and 20 s.
 * Returns { collected, blocked, skipped, ids, errors }.
 */
export async function collectFeeds({ edition, signal, feedTimeoutMs = FEED_TIMEOUT_MS, pageTimeoutMs = PAGE_TIMEOUT_MS, ...opts } = {}) {
  const deps = resolveDeps(opts);
  const timeouts = { feed: Math.min(Number(feedTimeoutMs) || FEED_TIMEOUT_MS, FEED_TIMEOUT_MS), page: Math.min(Number(pageTimeoutMs) || PAGE_TIMEOUT_MS, PAGE_TIMEOUT_MS) };
  const out = { collected: 0, blocked: 0, skipped: 0, ids: [], errors: [] };
  const knownBodies = getSetting('known_bodies', '');
  let sources;
  try {
    sources = feedSources(String(edition ?? ''));
  } catch (err) {
    out.errors.push(`The source registry could not be read: ${String(err?.message ?? err)}`);
    return out;
  }
  for (const src of sources) {
    if (signal?.aborted) break;
    const feed = await safeFetch(src.feed_url, { allowedHosts: src.hosts, fetchImpl: deps.fetchImpl, timeoutMs: timeouts.feed, maxBytes: FEED_MAX_BYTES, accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml', signal });
    if (!feed.ok) {
      out.errors.push(`${src.name}: the feed was not read: ${feed.linkProblem || feed.error}.`);
      continue;
    }
    if (feed.overCap) {
      out.errors.push(`${src.name}: the feed is larger than the 5 MB limit, so it was not read.`);
      continue;
    }
    let items;
    try {
      items = parseFeed(feed.text, { limit: MAX_ITEMS });
    } catch (err) {
      out.errors.push(`${src.name}: the feed could not be read: ${String(err?.message ?? err)}`);
      continue;
    }
    for (const item of items) {
      if (signal?.aborted) break;
      await tick();
      try {
        const r = await collectItem(src, item, { deps, knownBodies, edition, signal, timeouts });
        if (r.skipped) out.skipped++;
        else {
          out.collected++;
          out.ids.push(r.id);
          if (r.blocked) out.blocked++;
          for (const e of r.appealErrors || []) out.errors.push(`${src.name}: linking an appeal: ${e}`);
        }
      } catch (err) {
        out.errors.push(`${src.name}: "${String(item.title).slice(0, 80)}" was not collected: ${String(err?.message ?? err)}`);
      }
    }
  }
  return out;
}

async function collectItem(src, item, { deps, knownBodies, edition, signal, timeouts }) {
  const citation = citationFromTitle(item.title);
  const url = String(item.link ?? '').trim().slice(0, 2000);
  if (findDuplicate(edition, { citation, url })) return { skipped: true };
  const caseName = caseNameFromTitle(item.title, citation).slice(0, 300);

  // The link must be https on the source's own hosts before anything is fetched (A7).
  const problem = linkProblem(url, src.hosts);
  let page = null;
  if (!problem && src.permission === 'auto_allowed') {
    page = await safeFetch(url, { allowedHosts: src.hosts, fetchImpl: deps.fetchImpl, timeoutMs: timeouts.page, maxBytes: PAGE_MAX_BYTES, accept: 'text/html, text/plain', signal });
  }
  const got = problem ? { text: '', text_status: 'none', fetch_note: linkRefusedNote(problem) } : pageText(page);
  const facts = headerFacts({ text: got.text, citation, case_name: caseName, known_bodies: knownBodies });
  const row = {
    edition,
    source_key: src.key,
    url,
    citation,
    case_name: caseName,
    court: facts.court,
    court_code: facts.court_code,
    decision_date: facts.decision_date,
    title: String(item.title ?? '').slice(0, 500),
    summary: String(item.description ?? '').slice(0, 4000),
    practice_area: facts.practice_area,
    file_numbers: facts.file_numbers,
    party_terms: facts.party_terms,
    restriction_notice: facts.restriction_found,
    appeal_from: facts.appeal_from,
    text: got.text,
    text_hash: textHash(got.text),
    text_status: got.text_status,
    fetch_note: [got.fetch_note, item.date ? `Listed in the feed on ${item.date.slice(0, 10)}.` : ''].filter(Boolean).join('\n'),
    status: 'new',
    created_by: ENGINE_ACTOR,
  };
  const ins = insertCandidate(row);
  if (ins.duplicate) return { skipped: true };
  const gate = gateCandidate(ins.id, { now: deps.now(), fullText: got.text });
  let appealErrors = [];
  try {
    appealErrors = linkAppeal(ins.id, { now: deps.now() }).errors;
  } catch (err) {
    appealErrors = [String(err?.message ?? err)];
  }
  q.run('UPDATE candidates SET updated_at = ? WHERE id = ?', nowIso(), ins.id);
  return { id: ins.id, blocked: Boolean(gate?.blocked), appealErrors };
}
