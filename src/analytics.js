import { q, now } from './db.js';
import { config, nameOf } from './config.js';
import { atHelpAddress } from './http.js';
import { lookup } from './constants.js';

/**
 * First-party, aggregate analytics.
 *
 * What is stored per event: type, path, a coarse traffic source, the referring host, a campaign label,
 * whether this was the first page of the day for that browser, and whether the browser had visited on an earlier day.
 * What is never stored: IP address, user agent, email address, names, or any identifier for a person or device.
 *
 * Returning readers are recognised with a cookie that holds two dates only (first visit, last visit).
 * The scam first aid pages tell readers they set no cookie, so a view of one neither reads that cookie nor sets it.
 */
export const VISIT_COOKIE = 'lg_v';
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|monitor|curl|wget|python|scrapy|lighthouse/i;

export function dayIn(tz, d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

const label = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);

const bare = (host) => String(host || '').toLowerCase().replace(/^www\./, '').replace(/\.$/, '');

/** `sisterHost` is the publication's own address, for a page that lives at an address of its own: a reader sent from there is filed as "lawgistics". */
export function classifySource({ utmSource, utmMedium, refHost, ownHost, sisterHost = '' }) {
  const s = label(utmSource);
  const m = label(utmMedium);
  if (m === 'email' || s === 'newsletter') return 'newsletter';
  if (s) return s;
  if (refHost && sisterHost && bare(refHost) === bare(sisterHost)) return 'lawgistics';
  const h = bare(refHost).replace(/^l\./, '').replace(/^m\./, '');
  if (!h || h === bare(ownHost)) return 'direct';
  if (/instagram\.com$/.test(h)) return 'instagram';
  if (/tiktok\.com$/.test(h)) return 'tiktok';
  if (/facebook\.com$|fb\.com$|fb\.me$/.test(h)) return 'facebook';
  if (/^t\.co$|twitter\.com$|x\.com$/.test(h)) return 'x';
  if (/linkedin\.com$|lnkd\.in$/.test(h)) return 'linkedin';
  if (/youtube\.com$|youtu\.be$/.test(h)) return 'youtube';
  if (/threads\.(net|com)$/.test(h)) return 'threads';
  if (/whatsapp\.com$|wa\.me$/.test(h)) return 'whatsapp';
  if (/google\.|bing\.com$|duckduckgo\.com$|yahoo\./.test(h)) return 'search';
  return 'other';
}

/** Work out visit state from the cookie value "first.last" (YYYY-MM-DD each). Pure. */
export function visitState(cookieValue, today) {
  const m = /^(\d{4}-\d{2}-\d{2})\.(\d{4}-\d{2}-\d{2})$/.exec(cookieValue || '');
  if (!m) return { newVisit: true, returning: false, next: `${today}.${today}` };
  const [, first, last] = m;
  if (last === today) return { newVisit: false, returning: first < today, next: null };
  return { newVisit: true, returning: first < today, next: `${first}.${today}` };
}

/** Whether a request may be counted at all: a real browser, not a signed-in editor, and no Do Not Track or Global Privacy Control signal. */
export function countable(req, isEditor = false) {
  if (isEditor) return false;
  const ua = req.headers['user-agent'] || '';
  if (!ua || BOT.test(ua)) return false;
  return !(req.headers.dnt === '1' || req.headers['sec-gpc'] === '1');
}

/**
 * Record a page view. Returns a cookie value to set, or null.
 * Skips bots, signed-in editors, and browsers that send Do Not Track or Global Privacy Control.
 *
 * `path` is the address to file the view under, when the page has one address however it was typed.
 * `partners` is for a page that promises to record nothing about the reader and to set no cookie. A link's tags
 * could hold anything, an IC number or a name included. Given a list, a source tag is kept only if it is on the
 * list, the medium and campaign tags are not read at all, and the visit cookie is neither read nor set: the view
 * is counted as a view, never as the first page of a visit or as a returning reader.
 */
export function recordPageview({ req, url, cookies, articleId = null, isEditor = false, path = '', partners = null }) {
  if (!countable(req, isEditor)) return null;
  const today = dayIn(config.timezone);
  const strict = Array.isArray(partners);
  const state = strict ? { newVisit: false, returning: false, next: null } : visitState(cookies[VISIT_COOKIE], today);
  let refHost = '';
  try {
    if (req.headers.referer) refHost = new URL(req.headers.referer).host.toLowerCase();
  } catch {
    /* ignore */
  }
  // At the scam first aid address the Host header may be spelt several ways (a port a proxy added, a dot on the end).
  // They are one site, read here the way the rest of the app reads them, so its own pages are never an outside source.
  const atHelp = atHelpAddress(req);
  const ownHost = atHelp ? config.scamHelpHost : String(req.headers.host || '').toLowerCase();
  const internal = atHelp ? nameOf(refHost) === config.scamHelpName : refHost === ownHost;
  const tag = (name) => url.searchParams.get(name) || '';
  const utmSource = strict ? (partners.includes(tag('utm_source').toLowerCase()) ? tag('utm_source') : '') : tag('utm_source');
  const utmMedium = strict ? '' : tag('utm_medium');
  const tagged = Boolean(utmSource || utmMedium);
  // Attribute a source to the first page of a visit, and to later pages only when they arrive with a tag or an outside
  // referrer. Without the cookie there is no "first page", so every view is given a source unless it came from this site's own pages.
  const outside = strict ? !internal : state.newVisit || Boolean(refHost && !internal);
  const sisterHost = atHelp ? config.siteHost : '';
  const source = tagged || outside ? classifySource({ utmSource, utmMedium, refHost, ownHost, sisterHost }) : '';
  // Every route also answers with a slash on the end. Both spellings are one page, so they are filed as one.
  const filed = path || (url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname) || '/';
  q.run(
    `INSERT INTO events(type, path, article_id, source, ref_host, utm_campaign, new_visit, is_returning, day, created_at) VALUES('pageview',?,?,?,?,?,?,?,?,?)`,
    filed.slice(0, 200), articleId, source, internal ? '' : refHost.slice(0, 100), strict ? '' : label(tag('utm_campaign')),
    state.newVisit ? 1 : 0, state.returning ? 1 : 0, today, now(),
  );
  return state.next;
}

/** Record a conversion. `meta` carries only a path and a topic label, never personal data. */
export function recordConversion(type, { path = '', source = '' } = {}) {
  q.run(`INSERT INTO events(type, path, source, day, created_at) VALUES(?,?,?,?,?)`, type, String(path).slice(0, 200), label(source), dayIn(config.timezone), now());
}

/** What the scam help page counts: taps on the call button and answers to "Did this page help?". Counts only. */
export const SCAM_EVENTS = lookup({ call: 'scam_call_997', yes: 'scam_helped_yes', no: 'scam_helped_no' });

/** Opens, call taps and answers for each address of the scam help page, and where those visits came from. */
export function scamHelpCounts(paths, days = 30) {
  const since = dayIn(config.timezone, new Date(Date.now() - (days - 1) * 86400000));
  const n = (type, path) => q.get('SELECT COUNT(*) AS n FROM events WHERE type = ? AND path = ? AND day >= ?', type, path, since).n;
  return {
    days,
    since,
    pages: paths.map((path) => ({ path, opens: n('pageview', path), calls: n(SCAM_EVENTS.call, path), yes: n(SCAM_EVENTS.yes, path), no: n(SCAM_EVENTS.no, path) })),
    sources: q.all(
      `SELECT source, COUNT(*) AS visits FROM events WHERE type = 'pageview' AND source <> '' AND day >= ? AND path IN (${paths.map(() => '?').join(',')}) GROUP BY source ORDER BY visits DESC LIMIT 12`,
      since, ...paths,
    ),
  };
}

/**
 * `apart` lists pages that are counted on a screen of their own and left out of the views here. The scam first aid
 * pages set no cookie, so a view of one is never a visit. Mixed in, those views would make "page views" mean
 * something other than the pages opened during the visits beside it.
 */
export function dashboard(days = 30, { apart = [] } = {}) {
  const since = dayIn(config.timezone, new Date(Date.now() - (days - 1) * 86400000));
  const one = (sql, ...p) => q.get(sql, ...p);
  const marks = apart.map(() => '?').join(',');
  const notApart = apart.length ? ` AND path NOT IN (${marks})` : '';
  const pv = one(`SELECT COUNT(*) AS views, COALESCE(SUM(new_visit),0) AS visits, COALESCE(SUM(new_visit AND is_returning),0) AS returning_visits FROM events WHERE type = 'pageview' AND day >= ?${notApart}`, since, ...apart);
  const apartViews = apart.length ? one(`SELECT COUNT(*) AS n FROM events WHERE type = 'pageview' AND day >= ? AND path IN (${marks})`, since, ...apart).n : 0;
  const articleViews = one(`SELECT COUNT(*) AS n FROM events WHERE type = 'pageview' AND article_id IS NOT NULL AND day >= ?`, since).n;
  const sinceIso = new Date(Date.now() - days * 86400000).toISOString();
  const subs = one(`SELECT COUNT(*) AS n FROM subscribers WHERE status = 'subscribed' AND COALESCE(confirmed_at, created_at) >= ?`, sinceIso).n;
  const subsTotal = one(`SELECT COUNT(*) AS n FROM subscribers WHERE status = 'subscribed'`).n;
  const pending = one(`SELECT COUNT(*) AS n FROM subscribers WHERE status = 'pending'`).n;
  const unsub = one(`SELECT COUNT(*) AS n FROM subscribers WHERE status = 'unsubscribed' AND unsubscribed_at >= ?`, sinceIso).n;
  const interest = one(`SELECT COUNT(*) AS n FROM workshop_interest WHERE created_at >= ?`, sinceIso).n;
  const interestTotal = one(`SELECT COUNT(*) AS n FROM workshop_interest`).n;
  const bookings = one(`SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS revenue FROM bookings WHERE status = 'confirmed' AND paid_at >= ?`, sinceIso);
  const bookingsAll = one(`SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS revenue FROM bookings WHERE status = 'confirmed'`);
  const requested = one(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'requested'`).n;
  const enquiries = one(`SELECT COUNT(*) AS n FROM enquiries WHERE created_at >= ?`, sinceIso).n;
  return {
    days,
    since,
    views: pv.views,
    apartViews,
    visits: pv.visits,
    returningVisits: pv.returning_visits,
    articleViews,
    signups: subs,
    subscribersTotal: subsTotal,
    pending,
    unsubscribed: unsub,
    interest,
    interestTotal,
    bookings: bookings.n,
    revenueCents: bookings.revenue,
    bookingsAll: bookingsAll.n,
    revenueAllCents: bookingsAll.revenue,
    bookingsRequested: requested,
    enquiries,
    topArticles: q.all(
      `SELECT a.id, a.title, a.kind, a.slug, COUNT(*) AS views FROM events e JOIN articles a ON a.id = e.article_id
       WHERE e.type = 'pageview' AND e.day >= ? GROUP BY a.id ORDER BY views DESC LIMIT 8`,
      since,
    ),
    // The pages counted apart are left out here as well. A view of one is never a visit now, but one recorded before
    // that rule was, and would be listed among the sources of visits it is no longer counted in.
    sources: q.all(`SELECT source, COUNT(*) AS visits FROM events WHERE type = 'pageview' AND new_visit = 1 AND day >= ?${notApart} GROUP BY source ORDER BY visits DESC`, since, ...apart),
    signupPaths: q.all(`SELECT path, COUNT(*) AS n FROM events WHERE type = 'newsletter_signup' AND day >= ? GROUP BY path ORDER BY n DESC LIMIT 8`, since),
    priceBands: q.all(`SELECT price_band, COUNT(*) AS n FROM workshop_interest GROUP BY price_band ORDER BY n DESC`),
    // Subscribed readers by the type they chose (public, lawyer, student, business). Counts only.
    audiences: q.all(`SELECT audience, COUNT(*) AS n FROM subscribers WHERE status = 'subscribed' GROUP BY audience ORDER BY n DESC`),
    daily: q.all(`SELECT day, COALESCE(SUM(new_visit),0) AS visits, COUNT(*) AS views FROM events WHERE type = 'pageview' AND day >= ?${notApart} GROUP BY day ORDER BY day`, since, ...apart),
  };
}
