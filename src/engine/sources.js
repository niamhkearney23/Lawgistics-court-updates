/**
 * The registry of where judgments come from (judgment_sources). Seeded on first use; a seed never changes a
 * recorded permission, ai_allowed, permission_* or enabled, nor the addresses an owner set.
 *
 * Edition '*' means the source can be used for any edition; the candidate's edition is chosen at intake.
 */
import { q, tx, now as nowIso } from '../db.js';
import { SOURCE_PERMISSIONS } from '../constants.js';
import { getUser, isOwner } from '../users.js';
import { nameKey } from '../auth.js';
import { asList } from '../gate/normalise.js';
import { httpsHost, normaliseHost } from './fetch.js';

const FCA_FEED = 'https://www.judgments.fedcourt.gov.au/rss/fca-judgments';

/** The seed rows. Every note is plain English with no dashes. */
export const SEED_SOURCES = Object.freeze([
  {
    key: 'manual', edition: '*', name: 'Entered by an editor from a copy they hold', kind: 'manual', permission: 'not_recorded',
    research_note: 'The owner must record what may be done with judgments entered by hand.',
  },
  {
    key: 'my-ejudgment', edition: 'MY', name: 'Judiciary e-Judgment portal', kind: 'manual', permission: 'not_recorded',
    research_note:
      "Search extracts suggest the Judiciary's copyright notice (kehakiman.gov.my/en/copyright) forbids copying without written consent. No terms on automated access or AI were found. robots.txt was not read. Ask the Office of the Chief Registrar.",
  },
  {
    key: 'my-kehakiman-summaries', edition: 'MY', name: 'Judiciary press summaries (Ringkasan Media)', kind: 'manual', permission: 'not_recorded',
    research_note: 'Same copyright notice as the e-Judgment portal. Search extracts suggest it forbids copying without written consent.',
  },
  {
    key: 'au-fca', edition: 'AU', name: 'Federal Court of Australia judgments', kind: 'rss', permission: 'not_recorded', feed_url: FCA_FEED,
    research_note:
      "Search extracts suggest the Court's copyright statement allows reproducing judgments unaltered with acknowledgement, and commentary marked as ours. No AI clause was found. robots.txt was not read. The feed address has not been confirmed.",
  },
  {
    key: 'au-hca', edition: 'AU', name: 'High Court of Australia', kind: 'manual', permission: 'not_recorded',
    research_note: "No site terms were found. The Australian site's own rules say its terms allow reuse with a link: confirm.",
  },
  {
    key: 'au-nswcaselaw', edition: 'AU', name: 'NSW Caselaw', kind: 'manual', permission: 'not_recorded',
    research_note:
      'Search extracts suggest reuse depends on keeping robots from indexing reproduced decisions and keeping party names out of link text. That conflicts with search first publishing. Ask before indexing summaries.',
  },
  {
    key: 'au-austlii', edition: 'AU', name: 'AustLII', kind: 'manual', permission: 'refused',
    research_note:
      'Its usage policy, seen in search extracts, forbids AI use of its materials, including summarising, and excludes automated agents from its case law. Never use with AI.',
  },
  {
    key: 'au-qld', edition: 'AU', name: 'Queensland Judgments', kind: 'manual', permission: 'refused',
    research_note: 'Terms, seen in search extracts, forbid robots and scraping without written consent.',
  },
  {
    key: 'au-fcfcoa', edition: 'AU', name: 'Federal Circuit and Family Court', kind: 'manual', permission: 'refused',
    research_note: "Family law judgments are restricted (Family Law Act s 114Q). The Australian site's rules say a licence is needed case by case.",
  },
]);

const REFUSED_NOTE = 'Set as refused when the registry was first made, from the research note.';

/** Insert each seed row whose key is missing. Existing rows keep every permission, address and switch. */
export function seedSources() {
  return tx(() => {
    const t = nowIso();
    let added = 0;
    for (const s of SEED_SOURCES) {
      const host = s.feed_url ? httpsHost(s.feed_url) : '';
      const res = q.run(
        `INSERT OR IGNORE INTO judgment_sources(key, edition, name, url, kind, feed_url, allowed_hosts, permission, ai_allowed, permission_note, research_note, enabled, created_at, updated_at)
         VALUES(?,?,?,?,?,?,?,?,0,?,?,0,?,?)`,
        s.key, s.edition, s.name, s.url ?? '', s.kind, s.feed_url ?? '', JSON.stringify(host ? [host] : []), s.permission,
        s.permission === 'refused' ? REFUSED_NOTE : '', s.research_note, t, t,
      );
      if (Number(res.changes)) added++;
      // The name and research note are ours to keep current; nothing an owner records is touched.
      else q.run('UPDATE judgment_sources SET name = ?, research_note = ? WHERE key = ? AND (name != ? OR research_note != ?)', s.name, s.research_note, s.key, s.name, s.research_note);
    }
    return added;
  });
}

/** Seed once per database: the 'manual' row is the marker. */
export function ensureSources() {
  if (!q.get(`SELECT 1 AS x FROM judgment_sources WHERE key = 'manual'`)) seedSources();
}

/** A source row with its allowed hosts as a list (`hosts`). */
function withHosts(row) {
  if (!row) return null;
  return { ...row, hosts: asList(row.allowed_hosts).map(normaliseHost).filter(Boolean) };
}

export function listSources() {
  ensureSources();
  return q.all('SELECT * FROM judgment_sources ORDER BY edition, key').map(withHosts);
}

export function getSource(key) {
  ensureSources();
  return withHosts(q.get('SELECT * FROM judgment_sources WHERE key = ?', String(key ?? '')));
}

/**
 * The sites each source publishes judgments on, matched with any subdomain (F12). They name the source a link
 * belongs to even when no host is recorded for it (the refused sources have none), so a judgment from one source's
 * site is never taken in under another source's permission. These domains were not read from the sites
 * themselves: an owner should confirm them, and a source's recorded hosts count as well.
 */
export const KNOWN_DOMAINS = Object.freeze({
  'au-austlii': Object.freeze(['austlii.edu.au']),
  'au-qld': Object.freeze(['queenslandjudgments.com.au', 'sclqld.org.au']),
  'au-fcfcoa': Object.freeze(['fcfcoa.gov.au', 'familycourt.gov.au', 'federalcircuitcourt.gov.au']),
  'au-hca': Object.freeze(['hcourt.gov.au']),
  'au-nswcaselaw': Object.freeze(['caselaw.nsw.gov.au']),
  'au-fca': Object.freeze(['fedcourt.gov.au']),
  'my-ejudgment': Object.freeze(['kehakiman.gov.my']),
  'my-kehakiman-summaries': Object.freeze(['kehakiman.gov.my']),
});

const onDomain = (host, domain) => host === domain || host.endsWith(`.${domain}`);

/** True when a host is one of the source's recorded hosts or on one of its known sites. */
export function sourceHasHost(source, host) {
  const h = normaliseHost(host);
  if (!source || !h) return false;
  return (source.hosts ?? []).includes(h) || (KNOWN_DOMAINS[source.key] ?? []).some((d) => onDomain(h, d));
}

/** The registry sources a host belongs to (recorded hosts or known sites). */
export function sourcesForHost(host) {
  return listSources().filter((s) => sourceHasHost(s, host));
}

/**
 * Why a link a person entered may not be used under the chosen source, or ''. A link on a site that belongs to
 * another source is refused, and so is a link on an unknown site when the chosen source has sites of its own.
 * A link on no known site under a source with none (an editor's own copy) is accepted. Not https: refused.
 * Throws when the registry cannot be read (callers treat that as a problem: fail closed).
 */
export function enteredLinkProblem(url, source) {
  const raw = String(url ?? '').trim();
  if (!raw) return '';
  const host = httpsHost(raw);
  if (!host) return 'the link is not a plain https address';
  if (sourceHasHost(source, host)) return '';
  const owners = sourcesForHost(host).filter((s) => s.key !== source?.key);
  const chosen = source?.name || source?.key || 'the chosen source';
  if (owners.length) return `${host} is a site of "${owners.map((s) => s.name).join('", "')}", not of "${chosen}"`;
  const own = [...(source?.hosts ?? []), ...(KNOWN_DOMAINS[source?.key] ?? [])];
  if (own.length) return `${host} is not one of the sites of "${chosen}" (${[...new Set(own)].join(', ')})`;
  return '';
}

/** Sources a person may enter a judgment from for this edition (permission auto_allowed or person_only). */
export function intakeSources(edition) {
  return listSources().filter((s) => (s.edition === '*' || s.edition === edition) && ['auto_allowed', 'person_only'].includes(s.permission));
}

/** The acting account read again from the database (a name is accepted only when one account has it). */
function actingUser(actor) {
  if (actor && typeof actor === 'object') return getUser(actor.id);
  const key = nameKey(actor);
  if (!key) return null;
  const hits = q.all('SELECT id, name FROM users').filter((u) => nameKey(u.name) === key);
  return hits.length === 1 ? getUser(hits[0].id) : null;
}

const HOST_RX = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * Record what may be done with a source. Owner only, and a note is required.
 *  input: { permission, ai_allowed, note, feed_url?, allowed_hosts?, enabled? }
 * A feed address must be https; when it changes and no hosts are given, the allowed hosts become its host.
 * AI is never allowed on a source whose permission is not_recorded or refused.
 * Returns { ok: true, source } or { ok: false, forbidden?, problems }.
 */
export function recordPermission(key, input = {}, actor, { now: at } = {}) {
  ensureSources();
  const user = actingUser(actor);
  if (!isOwner(user)) return { ok: false, forbidden: true, problems: ['Only an owner can record what may be done with a source.'] };
  const src = getSource(key);
  if (!src) return { ok: false, problems: ['That source is not in the registry.'] };
  const problems = [];
  const permission = String(input.permission ?? '');
  if (!SOURCE_PERMISSIONS[permission]) problems.push('Choose a permission.');
  const note = String(input.note ?? '').replace(/\r\n/g, '\n').trim();
  if (!note) problems.push('Write a note saying where the permission comes from.');
  if (note.length > 2000) problems.push('Keep the note under 2,000 characters.');

  let feedUrl = src.feed_url;
  let hosts = src.hosts;
  if (input.feed_url !== undefined) {
    const given = String(input.feed_url ?? '').trim();
    if (given && !httpsHost(given)) problems.push('The feed address must start with https:// and use the normal port.');
    else if (given !== src.feed_url) {
      feedUrl = given;
      hosts = given ? [httpsHost(given)] : [];
    }
  } else if (feedUrl && !httpsHost(feedUrl)) {
    problems.push('The feed address on record is not https. Give an https address.');
  }
  if (input.allowed_hosts !== undefined) {
    const list = asList(Array.isArray(input.allowed_hosts) ? input.allowed_hosts : String(input.allowed_hosts ?? '').split(/[\s,]+/)).map(normaliseHost).filter(Boolean);
    const bad = list.filter((h) => !HOST_RX.test(h));
    if (bad.length) problems.push(`These are not host names: ${bad.slice(0, 5).join(', ')}.`);
    else hosts = [...new Set(list)];
  }
  if ((src.kind === 'rss' || src.kind === 'atom') && feedUrl) {
    const feedHost = httpsHost(feedUrl);
    if (feedHost && !hosts.includes(feedHost)) problems.push(`The allowed hosts must include the feed's own host, ${feedHost}.`);
  }
  if (problems.length) return { ok: false, problems };

  const usable = permission === 'auto_allowed' || permission === 'person_only';
  const aiAllowed = usable && (input.ai_allowed === true || input.ai_allowed === 1 || input.ai_allowed === '1' || input.ai_allowed === 'on') ? 1 : 0;
  const enabled = input.enabled === undefined ? Number(src.enabled) : input.enabled === true || input.enabled === 1 || input.enabled === '1' || input.enabled === 'on' ? 1 : 0;
  const t = at ? new Date(at).toISOString() : nowIso();
  tx(() => {
    q.run(
      `UPDATE judgment_sources SET permission = ?, ai_allowed = ?, permission_note = ?, permission_by = ?, permission_by_user_id = ?, permission_at = ?,
       feed_url = ?, allowed_hosts = ?, enabled = ?, updated_at = ? WHERE key = ?`,
      permission, aiAllowed, note, user.name, user.id, t, feedUrl, JSON.stringify(hosts), enabled, t, src.key,
    );
  });
  return { ok: true, source: getSource(src.key) };
}
