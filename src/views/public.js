import { html, raw } from '../html.js';
import { renderText, plainText } from '../markdown.js';
import { config } from '../config.js';
import { layout, errorList, wordmark, SITE_NAME, BRAND, SITE_DESCRIPTION, TAGLINE, PROMISE, QUESTION, STANDING_NOTE, NEWSLETTER_NAME } from './layout.js';
import { TOPICS, TOPIC_BY_SLUG, KINDS, STAGES, SOURCE_TYPES, DECISION_SOURCE_TYPES, RECORD_TYPES, PRICE_BANDS, FORMAT_PREFS, AUDIENCES } from '../constants.js';
import { parseRecord, reliesOnSecondary, helpOpen } from '../workflow.js';
import { fmtDate, fmtDayMonth, fmtWeekday, fmtTime, rm } from '../format.js';
import { areaUrl } from '../library.js';
import { publicModified } from '../repo.js';
import { mediaSize } from '../imagesize.js';
import { liveLangs, linkTo as scamLink, PAGES as SCAM_PAGES, HTML_LANG as SCAM_LANG } from '../scamhelp.js';

export const CONSENT_NEWSLETTER =
  'I agree to receive the Lawgistics Malaysia newsletter by email and to my email address being stored for that purpose. I can unsubscribe at any time.';
export const CONSENT_INTEREST =
  'I agree that Lawgistics Malaysia may store these details and email me about this workshop, including when dates and prices are confirmed.';
export const CONSENT_ENQUIRY = 'I agree that my enquiry may be stored and read by the recipient named above, and that they may contact me about it.';
export const CONSENT_SHARE =
  'I also agree that my name, contact details and message may be passed to a lawyer or law firm so they can contact me. I will be told who before this happens.';

export const articleUrl = (a) => `/${KINDS[a.kind].path}/${a.slug}`;
const topicName = (slug) => TOPIC_BY_SLUG[slug]?.name || '';
/** The single word set large on a cover or desk. */
const coverWord = (slug) => TOPIC_BY_SLUG[slug]?.word || topicName(slug);
const checked = (on) => (on ? raw(' checked') : '');
const selected = (on) => (on ? raw(' selected') : '');
const isCtdt = (a) => a.kind === 'explainer';
const courtLine = (a) => [a.court, a.court_place].filter(Boolean).join(', ');
const two = (n) => String(n).padStart(2, '0');

/* ---------- structured data ---------- */

const ORG_ID = () => `${config.siteUrl}/#organization`;
const WEBSITE_ID = () => `${config.siteUrl}/#website`;
const ORG_TYPE = 'NewsMediaOrganization';
const LOGO = () => ({ '@type': 'ImageObject', url: `${config.siteUrl}/assets/img/logo.png`, width: 512, height: 512 });
const abs = (p) => config.siteUrl + p;

/**
 * The publisher, described in full on the front page and the About page, and referred to by its @id elsewhere.
 * Every policy link points at a section that exists on the About or Corrections page.
 */
function organization(settings = {}) {
  return {
    '@type': ORG_TYPE,
    '@id': ORG_ID(),
    name: BRAND,
    alternateName: SITE_NAME,
    url: config.siteUrl,
    logo: LOGO(),
    description: SITE_DESCRIPTION,
    areaServed: { '@type': 'Country', name: 'Malaysia' },
    publishingPrinciples: abs('/about'),
    verificationFactCheckingPolicy: abs('/about#how-we-report'),
    correctionsPolicy: abs('/about#corrections'),
    ownershipFundingInfo: abs('/about#who'),
    actionableFeedbackPolicy: abs('/corrections'),
    ...(settings.org_name ? { legalName: settings.org_name } : {}),
    ...(settings.contact_email ? { email: settings.contact_email } : {}),
  };
}
const publisherRef = () => ({ '@type': ORG_TYPE, '@id': ORG_ID(), name: BRAND, url: config.siteUrl, logo: LOGO() });
/** A breadcrumb trail from [name, path] pairs; the last item is the page itself. `origin` is the address the pages live at. */
const breadcrumbs = (trail, origin = config.siteUrl) => ({
  '@type': 'BreadcrumbList',
  itemListElement: trail.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: origin + p })),
});
/**
 * Structured data for a plain page: what it is, which site it belongs to, and its breadcrumb.
 * `via` adds steps to the breadcrumb between the front page and the page, and `crumb` is the page's name in that
 * trail when its full name is too long for one. `nodes` are further things the page describes, such as its steps.
 *
 * `origin` is for a page that lives at an address of its own. It is published by Lawgistics, but it is not part of
 * this site: it belongs to the site at that address, which is described beside it (`site` adds to that
 * description), and its trail starts there, not at this site's front page. That address's front door leads
 * straight to such a page, and a search engine takes a site's name from the page its front door leads to.
 */
export function webPage({ type = 'WebPage', path, name, crumb = name, description, extra = {}, settings = null, via = [], origin = config.siteUrl, site = {}, nodes = [] }) {
  const here = origin === config.siteUrl;
  const url = origin + path;
  const siteId = here ? WEBSITE_ID() : `${origin}/#website`;
  const trail = here ? [['Home', '/'], ...via, [crumb, path]] : [...via, [crumb, path]];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': type, '@id': `${url}#webpage`, url, name, description, inLanguage: 'en-MY', isPartOf: { '@id': siteId }, publisher: publisherRef(), ...extra },
      ...(trail.length > 1 ? [breadcrumbs(trail, origin)] : []),
      ...nodes,
      ...(here ? [] : [{ '@type': 'WebSite', '@id': siteId, url: `${origin}/`, name: BRAND, alternateName: SITE_NAME, publisher: publisherRef(), ...site }]),
      ...(settings ? [organization(settings)] : []),
    ],
  };
}

/** Said wherever a hypothetical could be mistaken for a report: on the page, in its data and in the feed. */
export const CTDT_NOTE = 'This explainer describes the law in general terms using a made-up situation. It is not a report of a real case, and it is not legal advice.';
const CTDT_GENRE = 'Hypothetical explainer';

/** A byline that names the publication rather than a person ("Lawgistics", "Lawgistics Malaysia editors"). */
const ORG_BYLINE = /^lawgistics(\s+malaysia)?(\s+(team|editors?|editorial( team)?|newsroom|desk|staff))?$/i;
const authorLd = (a) => (!a.author || ORG_BYLINE.test(a.author.trim()) ? publisherRef() : { '@type': 'Person', name: a.author.trim() });

/**
 * What search engines show for a story. A court update's headline is often a cover line ("Paid more. Own more?"),
 * so without a search title we add the court and year, which say what it is about.
 */
export function searchTitle(a) {
  if (a.seo_title) return a.seo_title;
  if (isCtdt(a)) return a.title;
  const year = (a.decision_date || '').slice(0, 4);
  const ctx = [a.court, year].filter(Boolean).join(', ');
  return ctx ? `${a.title} (${ctx})` : a.title;
}

/** A photograph as structured data, with its real size and licence. */
function imageLd(a) {
  if (!a.image_path) return undefined;
  const size = mediaSize(a.image_path);
  const lic = licenceUrl(a.image_licence);
  const cut = (a.image_credit || '').lastIndexOf(': ');
  const credit = cut > 0 ? a.image_credit.slice(cut + 2) : a.image_credit;
  return [{
    '@type': 'ImageObject',
    url: abs(a.image_path),
    contentUrl: abs(a.image_path),
    ...(size ? { width: size.width, height: size.height } : {}),
    ...(a.image_alt ? { caption: a.image_alt } : {}),
    ...(credit ? { creditText: credit } : {}),
    ...(lic ? { license: lic } : {}),
    ...(a.image_source ? { acquireLicensePage: a.image_source } : {}),
  }];
}

/** A list entry for a story, typed so a hypothetical is never read as a case report. */
const listItemLd = (a, position) => ({
  '@type': 'ListItem',
  position,
  item: { '@type': isCtdt(a) ? 'Article' : 'NewsArticle', url: abs(articleUrl(a)), name: a.title, ...(isCtdt(a) ? { genre: CTDT_GENRE } : {}) },
});

/** Workshops are only presented as bookable events while they are confirmed and still to come. */
export const upcomingWorkshop = (w) => w.status === 'confirmed' && Boolean(w.starts_at) && new Date(w.starts_at).getTime() > Date.now();

/** An instant as Malaysia local time with its offset, e.g. 2027-01-15T19:00:00+08:00. */
const malaysiaIso = (d) => `${new Date(d.getTime() + 8 * 3600e3).toISOString().slice(0, 19)}+08:00`;

/** Online, in person or both, read from the Format field first; the venue text is only a fallback. */
function attendance(w) {
  const f = String(w.delivery || '');
  const on = /\bonline\b|\bzoom\b|\bteams\b|webinar|virtual|google meet/i.test(f);
  const inp = /in[- ]person|face[- ]to[- ]face|on[- ]site|\bvenue\b|\bclassroom\b/i.test(f);
  if (/\bhybrid\b/i.test(f) || (on && inp)) return 'Mixed';
  if (on) return 'Online';
  if (inp) return 'Offline';
  return /\b(zoom|microsoft teams|google meet|webinar|online)\b/i.test(String(w.delivery_details || '')) ? 'Online' : 'Offline';
}

/** Reading time from the article's own text, at about 220 words a minute. */
export function readingTime(a) {
  const words = plainText([a.dek, a.what_happened, a.decision, a.record, a.why_it_matters, a.limits].join(' ')).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

/* ---------- system pieces ---------- */

/** The marker line: a square (black for a real case, cobalt for a hypothetical), the kind, and context. */
function marker(a, { context = true, link = false } = {}) {
  const kind = isCtdt(a) ? 'Can they do that?' : 'Court update';
  const ctx = isCtdt(a) ? [topicName(a.topic), 'Hypothetical'] : [topicName(a.topic), courtLine(a)];
  // A hypothetical always says so, even where the context line is left out.
  const shown = context ? ctx.filter(Boolean) : isCtdt(a) ? ['Hypothetical'] : [];
  return html`<p class="mk"><span class="sq ${isCtdt(a) ? 'sq--cobalt' : 'sq--ink'}" aria-hidden="true"></span> ${link ? html`<a href="/${KINDS[a.kind].path}">${kind}</a>` : html`<span>${kind}</span>`}${shown.length ? html` <span class="mk__ctx">${shown.join(' · ')}</span>` : ''}</p>`;
}

/** Topic photo treatments: black and white for work and business, natural colour for homes and consumers, cobalt duotone for every hypothetical. */
function treatment(a) {
  if (isCtdt(a)) return 'cobalt';
  return { work: 'mono', business: 'mono', scams: 'mono' }[a.topic] || 'natural';
}

/** Size bucket for a word set across a plate, so short and long topic names both fill the frame. */
const wordFit = (w) => { const n = String(w).length; return n <= 4 ? 'xs' : n <= 6 ? 's' : n <= 8 ? 'm' : n <= 10 ? 'l' : 'xl'; };

/** A typographic plate, used where a story has no photograph. Decorative: the headline carries the meaning. */
function plate(a, ratio) {
  if (isCtdt(a)) return html`<div class="plate plate--ctdt ph--${ratio}" aria-hidden="true"><span class="plate__q">?</span></div>`;
  const word = coverWord(a.topic) || 'Court';
  return html`<div class="plate plate--${a.topic || 'none'} ph--${ratio}" aria-hidden="true"><span class="plate__word fit-${wordFit(word)}">${word}</span></div>`;
}

/** Creative Commons deeds for the licences we accept, so a credit can link to its licence as the licence asks. */
function licenceUrl(text = '') {
  if (/\bCC0\b/i.test(text)) return 'https://creativecommons.org/publicdomain/zero/1.0/';
  const m = /\bCC BY(-SA|-ND|-NC|-NC-SA|-NC-ND)? (\d\.\d)\b/i.exec(text);
  return m ? `https://creativecommons.org/licenses/by${(m[1] || '').toLowerCase()}/${m[2]}/` : '';
}

/**
 * Photograph credit: author linked to the original, licence linked to its deed.
 * A note before a colon ("Illustrative, not the house in this case: Name, Source") stays as plain text.
 */
function photoCredit(a) {
  const lic = licenceUrl(a.image_licence);
  const cut = a.image_credit.lastIndexOf(': ');
  const note = cut > 0 ? a.image_credit.slice(0, cut + 1) + ' ' : '';
  const who = cut > 0 ? a.image_credit.slice(cut + 2) : a.image_credit;
  return html`<figcaption class="ph__cap">${note}${a.image_source ? html`<a href="${a.image_source}">${who}</a>` : who}${a.image_licence ? html`<span>, ${lic ? html`<a href="${lic}" rel="license">${a.image_licence}</a>` : a.image_licence}</span>` : ''}</figcaption>`;
}

function media(a, { ratio = '4-5', eager = false, caption = true, cls = '' } = {}) {
  if (!a.image_path) return plate(a, ratio);
  const size = mediaSize(a.image_path) || { width: 1600, height: 1200 };
  return html`<figure class="ph ph--${ratio} ph--${treatment(a)} ${cls}">
    <div class="ph__frame"><img src="${a.image_path}" alt="${a.image_alt}" width="${size.width}" height="${size.height}" loading="${eager ? 'eager' : 'lazy'}" decoding="async"${eager ? raw(' fetchpriority="high"') : ''}></div>
    ${caption && a.image_credit ? photoCredit(a) : ''}
  </figure>`;
}

function metaLine(a, { reading = true } = {}) {
  const stage = STAGES[a.procedural_stage];
  const bits = [];
  if (!isCtdt(a) && a.decision_date) bits.push(html`<span>Decided <time datetime="${a.decision_date}">${fmtDate(a.decision_date)}</time></span>`);
  if (!isCtdt(a) && stage) bits.push(html`<span class="${stage.open ? 'meta__open' : ''}">${stage.label}</span>`);
  if (isCtdt(a) && a.published_at) bits.push(html`<span><time datetime="${a.published_at}">${fmtDate(a.published_at)}</time></span>`);
  if (reading) bits.push(html`<span>${readingTime(a)} min read</span>`);
  return html`<p class="meta">${bits.map((b, i) => (i ? html` ${b}` : b))}</p>`;
}

function readMore(href, label) {
  return html`<a class="more" href="${href}"><span>${label}</span><span class="more__arrow" aria-hidden="true">→</span></a>`;
}

/* ---------- forms ---------- */

/** True for an address inside the case library: same origin, under the library's path. */
function inLibrary(url) {
  try {
    const u = new URL(url);
    const lib = new URL(config.libraryUrl);
    return u.origin === lib.origin && u.pathname.startsWith(lib.pathname);
  } catch {
    return false;
  }
}

/** "I am reading as": optional; tells the publisher who is reading, so lawyers can be sent what suits them. */
function audienceField({ name, value = '', idPrefix, compact = false, allowNone = false }) {
  if (compact) {
    return html`<div class="field field--audience field--compact">
      <label for="${idPrefix}-aud">I am reading as <span class="hint">Optional</span></label>
      <select class="input select" id="${idPrefix}-aud" name="${name}">
        <option value="">Prefer not to say</option>
        ${Object.entries(AUDIENCES).map(([k, label]) => html`<option value="${k}"${selected(value === k)}>${label}</option>`)}
      </select>
    </div>`;
  }
  return html`<fieldset class="field field--audience">
    <legend>I am reading as <span class="hint">Optional.</span></legend>
    <div class="chips chips--sm">
      ${Object.entries(AUDIENCES).map(([k, label]) => html`<label class="chip"><input type="radio" name="${name}" value="${k}"${checked(value === k)}> <span>${label}</span></label>`)}
      ${allowNone ? html`<label class="chip"><input type="radio" name="${name}" value=""${checked(!value)}> <span>Prefer not to say</span></label>` : ''}
    </div>
  </fieldset>`;
}

export function newsletterForm({ values = {}, problems = [], src = '/', mode = 'full', idPrefix = 'nl' } = {}) {
  const chosen = [].concat(values.topics || []);
  return html`<form class="form form--newsletter" method="post" action="/newsletter/subscribe" novalidate>
    ${errorList(problems)}
    <input type="hidden" name="src" value="${src}">
    <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    <div class="field field--email">
      <label for="${idPrefix}-email">Your email address</label>
      <input class="input input--big" id="${idPrefix}-email" type="email" name="email" required autocomplete="email" inputmode="email" value="${values.email || ''}" placeholder="name@example.com">
    </div>
    ${mode === 'full'
      ? html`<fieldset class="field">
          <legend>Topics <span class="hint">Optional. Leave blank to receive everything.</span></legend>
          <div class="chips">
            ${TOPICS.map((t) => html`<label class="chip"><input type="checkbox" name="topics" value="${t.slug}"${checked(chosen.includes(t.slug))}> <span>${t.name}</span></label>`)}
          </div>
        </fieldset>`
      : ''}
    ${audienceField({ name: 'audience', value: values.audience, idPrefix, compact: mode !== 'full', allowNone: true })}
    <label class="check"><input type="checkbox" name="consent" value="1" required${checked(values.consent)}> <span>${CONSENT_NEWSLETTER} <a href="/privacy">Privacy notice</a>.</span></label>
    <p class="form__submit"><button class="btn btn--ink" type="submit">Subscribe</button><span class="hint">Free. Unsubscribe in one click.</span></p>
  </form>`;
}

/** The subscription feature used on the front page and at the foot of pages. */
function newsletterFeature({ src, idPrefix, latest = [] }) {
  return html`<section class="nl" aria-labelledby="${idPrefix}-h">
    <div class="wrap nl__grid">
      <div class="nl__pitch">
        <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>The newsletter</p>
        <h2 class="nl__title" id="${idPrefix}-h">${NEWSLETTER_NAME}</h2>
        <p class="nl__promise">${PROMISE} In your inbox when there is something worth knowing, and never more often than that.</p>
      </div>
      <div class="nl__form">${newsletterForm({ src, mode: 'compact', idPrefix })}</div>
      <div class="nl__more">
        <p class="nl__anatomy">Every explainer gives you <b>the decision</b>, in plain words; <b>why it matters</b>, and to whom; and <b>its limits</b>, what it does not decide.</p>
        ${latest.length
          ? html`<div class="nl__recent"><p class="label label--quiet">Recently explained</p><ul>${latest.map((a) => html`<li><a href="${articleUrl(a)}">${a.title}</a></li>`)}</ul></div>`
          : ''}
      </div>
    </div>
  </section>`;
}

/* ---------- front page ---------- */

function lead(a) {
  const ctdt = isCtdt(a);
  return html`<section class="lead${ctdt ? ' lead--ctdt' : ''} t-${a.topic || 'none'}" aria-labelledby="lead-h">
    <div class="wrap lead__grid">
      <div class="lead__text">
        ${ctdt ? html`<p class="label label--quiet">This week’s question</p>` : ''}
        ${marker(a)}
        ${a.hook ? html`<p class="lead__hook">${a.hook}</p>` : ''}
        <h2 class="lead__title" id="lead-h"><a href="${articleUrl(a)}">${a.title}</a></h2>
        <p class="lead__dek">${a.dek}</p>
        ${metaLine(a)}
        ${readMore(articleUrl(a), ctdt ? 'Read the answer' : 'Read the story')}
      </div>
      <div class="lead__media reveal-first${a.image_path ? '' : ' lead__media--plate'}">${media(a, { ratio: '4-5', eager: true })}</div>
    </div>
  </section>`;
}

function briefItem(a, i, total) {
  const n = i + 1;
  const withMedia = n === 1 || n === 3 || n === 4;
  const ratio = n === 1 ? '3-2' : n === 3 ? '1-1' : '21-9';
  return html`<li class="bi bi--${n} t-${a.topic || 'none'}">
    ${withMedia ? html`<div class="bi__media">${media(a, { ratio, caption: n === 1 })}</div>` : ''}
    <div class="bi__text">
      <p class="bi__no" aria-hidden="true">${two(n)}</p>
      ${marker(a)}
      <h3 class="bi__title"><a href="${articleUrl(a)}">${a.title}</a></h3>
      ${n <= 2 || total === 1 ? html`<p class="bi__dek">${a.dek}</p>` : ''}
      ${metaLine(a, { reading: n <= 2 })}
    </div>
  </li>`;
}

function briefSection(items) {
  if (!items.length) return '';
  return html`<section class="brief" aria-labelledby="brief-h">
    <div class="wrap"><header class="sechead">
      <h2 class="sechead__title" id="brief-h">The Daily Brief</h2>
      <p class="sechead__note">Decisions from Malaysian courts, explained for the people they affect.</p>
      ${readMore('/explained', 'All court updates')}
    </header></div>
    <ol class="wrap brief__grid brief--n${items.length}">${items.map((a, i) => briefItem(a, i, items.length))}</ol>
  </section>`;
}

const Q_GROUNDS = ['cobalt', 'ink', 'stone', 'paper'];
const seriesNo = (a) => String(a.series_no).padStart(3, '0');

function questionPanel(a, i) {
  const ground = Q_GROUNDS[i % Q_GROUNDS.length];
  // The question is the heading; the short answer sits below the tile, as text a reader or search engine can quote.
  return html`<li class="qp-item">
    <div class="qp qp--${ground}">
      <a class="qp__link" href="${articleUrl(a)}">
        <span class="qp__top">${a.series_no ? html`<span class="qp__no">No. ${seriesNo(a)}</span>` : html`<span></span>`} <span>${topicName(a.topic)}</span></span>
        <span class="qp__glyph" aria-hidden="true">?</span>
        <h2 class="qp__q">${a.title}</h2>
        <span class="qp__go">Read the answer <span aria-hidden="true">→</span></span>
      </a>
    </div>
    ${a.dek ? html`<p class="qp__a">${a.dek}</p>` : ''}
  </li>`;
}

function ctdtSection(items) {
  if (!items.length) return '';
  const [hero, ...rest] = items;
  return html`<section class="ctdt" aria-labelledby="ctdt-h">
    <div class="wrap ctdt__head">
      <p class="label"><span class="sq sq--cobalt" aria-hidden="true"></span>A Lawgistics series</p>
      <h2 class="ctdt__title" id="ctdt-h">Can they<br>do that<span class="ctdt__qm">?</span></h2>
      <div class="ctdt__intro">
        <p>Everyday questions about work, home, money and family, answered with the law as it generally stands.</p>
        <p class="ctdt__note"><span class="sq sq--cobalt" aria-hidden="true"></span>Every answer uses a made-up situation. None is a report of a real case.</p>
        ${readMore('/can-they-do-that', 'All questions')}
      </div>
    </div>
    <div class="wrap ctdt__body${rest.length ? '' : ' ctdt__body--solo'}">
      <a class="cq-hero" href="${articleUrl(hero)}">
        <span class="cq-hero__top">${hero.series_no ? html`<span>No. ${seriesNo(hero)}</span>` : html`<span></span>`}<span>${topicName(hero.topic)}</span></span>
        <span class="cq-hero__glyph" aria-hidden="true">?</span>
        ${hero.hook ? html`<span class="cq-hero__hook">${hero.hook}</span>` : ''}
        <h3 class="cq-hero__q">${hero.title}</h3>
        <span class="cq-hero__go">Read the answer <span aria-hidden="true">→</span></span>
      </a>
      ${rest.length
        ? html`<ol class="cq-list" aria-label="More questions">${rest.map((a) => html`<li class="cq">
            <a class="cq__link" href="${articleUrl(a)}">
              <span class="cq__mark" aria-hidden="true">?</span>
              <span class="cq__meta">${a.series_no ? html`<span>No. ${seriesNo(a)}</span>` : ''}<span>${topicName(a.topic)}</span></span>
              <h3 class="cq__q">${a.title}</h3>
            </a>
          </li>`)}</ol>`
        : ''}
    </div>
  </section>`;
}

/** A mark for the outcome line: allowed, allowed in part, dismissed, or other. Read from the library's own wording. */
function outcomeKind(text = '') {
  const t = text.toLowerCase();
  if (/\bin part\b|\bpartly\b|\bpartially\b/.test(t)) return 'part';
  if (/\b(dismissed|refused|struck out|rejected)\b/.test(t)) return 'dismissed';
  if (/\b(allowed|granted)\b/.test(t)) return 'allowed';
  return 'other';
}

function ledgerRows(items, { compact = false } = {}) {
  return html`<table class="ledger${compact ? ' ledger--compact' : ''}">
    <caption class="vh">Recent decisions in the Lawgistics case library</caption>
    <thead><tr><th scope="col">Decided</th><th scope="col">Court</th><th scope="col">Decision</th><th scope="col">Outcome</th></tr></thead>
    <tbody>
      ${items.map((d) => {
        const [court, place] = d.court.split(/,\s*/);
        return html`<tr>
          <td class="ledger__date"><span class="ledger__k">Decided </span>${d.decidedIso ? html`<time datetime="${d.decidedIso}">${fmtDate(d.decidedIso)}</time>` : d.decided}</td>
          <td class="ledger__court"><span>${court}</span>${place ? html`<span class="ledger__place">${place}</span>` : ''}</td>
          <td class="ledger__dec">
            <a href="${d.url}"><span class="ledger__head">${d.headline || d.title}</span><span class="ledger__case">${d.title}</span></a>
            ${d.areas.length ? html`<span class="ledger__areas">${d.areas.map((ar) => html`<a href="${areaUrl(ar)}">${ar}</a>`)}</span>` : ''}
          </td>
          <td class="ledger__out"><span class="oc oc--${outcomeKind(d.outcome)}">${d.outcome}</span></td>
        </tr>`;
      })}
    </tbody>
  </table>`;
}

function courtEditSection(edit, stats) {
  if (!edit.length) return '';
  return html`<section class="edit" aria-labelledby="edit-h" id="court-edit">
    <div class="wrap edit__grid">
      <header class="edit__head">
        <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>From the case library</p>
        <h2 class="edit__title" id="edit-h">The Court Edit</h2>
        <p class="edit__intro">Recent High Court, Court of Appeal and Federal Court civil decisions from the Lawgistics case library. Each summary there is checked against the full judgment.</p>
        <dl class="edit__stats">
          <div><dt>Decisions in the library</dt><dd>${stats.count}</dd></div>
          ${stats.latestAdded ? html`<div><dt>Last added</dt><dd>${fmtDayMonth(stats.latestAdded)}</dd></div>` : ''}
        </dl>
        ${readMore(config.libraryUrl, 'Search the library')}
      </header>
      <div class="edit__table">${ledgerRows(edit, { compact: true })}</div>
    </div>
  </section>`;
}

function deskIndex(topics, current = '') {
  if (!topics.length) return '';
  return html`<nav class="wrap desk-index" aria-labelledby="desks-h">
    <h2 class="label" id="desks-h"><span class="sq sq--ink" aria-hidden="true"></span>Desks</h2>
    <ul class="desk-index__list">${topics.map((slug) => html`<li><a href="/topics/${slug}"${slug === current ? raw(' aria-current="page"') : ''}>${topicName(slug)}</a></li>`)}</ul>
  </nav>`;
}

export function homePage({ lead: leadStory, brief = [], explainers = [], edit = [], editStats = {}, topics = [], topicCounts = {}, recent = [], settings = {} }) {
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': WEBSITE_ID(), name: BRAND, alternateName: SITE_NAME, url: config.siteUrl, description: SITE_DESCRIPTION, inLanguage: 'en-MY', publisher: { '@id': ORG_ID() } },
      organization(settings),
    ],
  };
  if (!leadStory) {
    return layout({
      path: '/',
      description: SITE_DESCRIPTION,
      ld,
      body: html`<section class="first">
          <div class="wrap first__grid">
            <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>First edition in preparation</p>
            <h1 class="first__title">${QUESTION}</h1>
            <p class="first__dek">Our first explainers are being checked against their sources. Subscribe and we will send them to you when they are published.</p>
          </div>
        </section>
        ${courtEditSection(edit, editStats)}
        ${newsletterFeature({ src: '/', idPrefix: 'home' })}`,
    });
  }
  return layout({
    path: '/',
    description: SITE_DESCRIPTION,
    ld,
    body: html`<h1 class="vh">${SITE_NAME} Malaysia: ${TAGLINE}</h1>
      ${lead(leadStory)}
      ${briefSection(brief)}
      ${ctdtSection(explainers)}
      ${courtEditSection(edit, editStats)}
      ${deskIndex(topics)}
      ${newsletterFeature({ src: '/', idPrefix: 'home' })}`,
  });
}

/* ---------- section and topic pages ---------- */

function indexRow(a, n) {
  return html`<li class="ix t-${a.topic || 'none'}">
    <span class="ix__no" aria-hidden="true">${two(n)}</span>
    <div class="ix__text">
      ${marker(a)}
      ${a.hook ? html`<p class="ix__hook">${a.hook}</p>` : ''}
      <h2 class="ix__title"><a href="${articleUrl(a)}">${a.title}</a></h2>
      <p class="ix__dek">${a.dek}</p>
      ${metaLine(a)}
    </div>
    <div class="ix__media">${media(a, { ratio: '4-5', caption: false })}</div>
  </li>`;
}

/**
 * A line to the scam first aid page, shown with stories about scams. A reader who has just lost money may arrive
 * on one of them. It appears only while the page is public.
 */
function scamHelpStrip() {
  // One line for each language that is public, in that language. The words come from the page's own text, so the
  // lawyer who signed the page off has read them.
  const live = liveLangs();
  if (!live.length) return '';
  return html`<aside class="wrap sos-strip" aria-label="Scam first aid">${live.map((l) => {
    const p = SCAM_PAGES[l];
    return html`<a href="${scamLink(p.path)}"${l === 'en' ? '' : raw(` lang="${SCAM_LANG[l]}" hreflang="${SCAM_LANG[l]}"`)}><span class="sq sq--ink" aria-hidden="true"></span><b>${p.teaser.lead}</b> <span>${p.teaser.line}</span><span class="sos-strip__arrow" aria-hidden="true">→</span></a>`;
  })}</aside>`;
}

function pager(path, page, hasMore) {
  if (page <= 1 && !hasMore) return '';
  return html`<nav class="wrap pager" aria-label="Pages">
    ${page > 1 ? html`<a class="more more--back" href="${path}${page > 2 ? `?page=${page - 1}` : ''}" rel="prev"><span class="more__arrow" aria-hidden="true">←</span><span>Newer</span></a>` : html`<span></span>`}
    ${hasMore ? html`<a class="more" href="${path}?page=${page + 1}" rel="next"><span>Older</span><span class="more__arrow" aria-hidden="true">→</span></a>` : ''}
  </nav>`;
}

export function listingPage({ path, title, seoTitle = '', description = '', intro, articles, page = 1, perPage = 12, hasMore = false, explainer = false, topic = '', topics = [] }) {
  let head;
  if (explainer) {
    head = html`<header class="ph-head ph-head--ctdt">
      <div class="wrap ph-head__grid">
        <p class="label label--light"><span class="sq sq--paper" aria-hidden="true"></span>A Lawgistics series</p>
        <h1 class="ph-head__title">Can they<br>do that<span class="ctdt__qm">?</span></h1>
        <div class="ph-head__intro"><p>${intro}</p></div>
        <span class="ph-head__glyph" aria-hidden="true">?</span>
      </div>
    </header>`;
  } else if (topic) {
    head = html`<header class="ph-head ph-head--desk desk--${topic}">
      <div class="wrap ph-head__grid">
        <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>Desk</p>
        <h1 class="ph-head__title">${title}</h1>
        <div class="ph-head__intro"><p>${intro}</p></div>
        <span class="ph-head__word fit-${wordFit(coverWord(topic))}" aria-hidden="true">${coverWord(topic)}</span>
      </div>
    </header>`;
  } else {
    head = html`<header class="ph-head">
      <div class="wrap ph-head__grid">
        <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>Court updates</p>
        <h1 class="ph-head__title">${title}</h1>
        <div class="ph-head__intro"><p>${intro}</p></div>
      </div>
    </header>`;
  }
  let body;
  if (!articles.length) {
    body = html`<div class="wrap"><p class="empty">Nothing published here yet.</p></div>`;
  } else if (explainer) {
    body = html`<ul class="wrap ctdt__grid" aria-label="Questions">${articles.map((a, i) => questionPanel(a, i + (page - 1) * perPage))}</ul>`;
  } else {
    body = html`<ol class="wrap ix-list">${articles.map((a, i) => indexRow(a, i + 1 + (page - 1) * perPage))}</ol>`;
  }
  // Later pages are their own pages: they get their own address and title, so search engines still find older stories.
  const canonical = page > 1 ? `${path}?page=${page}` : path;
  const suffix = page > 1 ? ` (page ${page})` : '';
  const desc = (page > 1 ? `Page ${page}. ` : '') + (description || intro);
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${abs(canonical)}#webpage`,
        name: (seoTitle || title) + suffix,
        description: desc,
        url: abs(canonical),
        inLanguage: 'en-MY',
        isPartOf: { '@id': WEBSITE_ID() },
        publisher: publisherRef(),
        ...(articles.length
          ? { mainEntity: { '@type': 'ItemList', itemListElement: articles.map((a, i) => listItemLd(a, i + 1 + (page - 1) * perPage)) } }
          : {}),
      },
      breadcrumbs([['Home', '/'], [title, path]]),
    ],
  };
  return layout({
    path,
    canonical,
    title: (seoTitle || title) + suffix,
    description: desc,
    ld,
    body: html`${head}${topic === 'scams' ? scamHelpStrip() : ''}${body}${pager(path, page, hasMore)}${deskIndex(topics, topic)}${newsletterFeature({ src: path, idPrefix: 'list' })}`,
  });
}

export function courtEditPage({ edit, stats }) {
  const description = 'Recent Malaysian High Court, Court of Appeal and Federal Court civil decisions from the Lawgistics case library, each linked to its summary.';
  return layout({
    path: '/court-edit',
    title: 'The Court Edit: recent Malaysian court decisions',
    description,
    ld: webPage({
      type: 'CollectionPage',
      path: '/court-edit',
      name: 'The Court Edit',
      description,
      extra: edit.length
        ? { mainEntity: { '@type': 'ItemList', itemListElement: edit.map((d, i) => ({ '@type': 'ListItem', position: i + 1, url: d.url, name: d.headline || d.title })) } }
        : {},
    }),
    body: html`<header class="ph-head">
        <div class="wrap ph-head__grid">
          <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>From the case library</p>
          <h1 class="ph-head__title">The Court Edit</h1>
          <div class="ph-head__intro">
            <p>The latest High Court, Court of Appeal and Federal Court civil decisions added to the Lawgistics case library, where each summary is checked against the full judgment. Each line links to the summary. For lawyers, and for anyone following the courts.</p>
            ${stats.count ? html`<p class="hint">${stats.count} decisions in the library${stats.latestAdded ? html`, last added ${fmtDate(stats.latestAdded)}` : ''}.</p>` : ''}
          </div>
        </div>
      </header>
      <div class="wrap edit-page">
        ${edit.length
          ? html`${ledgerRows(edit)}<p class="edit-page__foot">${readMore(config.libraryUrl, 'Search all decisions in the case library')}</p>`
          : html`<p class="empty">The Court Edit is not available right now. <a href="${config.libraryUrl}">Search the case library directly</a>.</p>`}
      </div>
      ${newsletterFeature({ src: '/court-edit', idPrefix: 'edit' })}`,
  });
}

/** For lawyers: what the publication offers practitioners, and the separate practice platform, clearly apart. */
export function forLawyersPage({ edit = [], stats = {}, values = {}, problems = [], settings = {}, latest = [] }) {
  const description = 'What Lawgistics offers lawyers: The Court Edit, the case library of Malaysian court decisions, and the newsletter.';
  return layout({
    path: '/for-lawyers',
    title: 'For lawyers: Malaysian court decisions and case library',
    description,
    ld: webPage({ path: '/for-lawyers', name: 'For lawyers', description }),
    body: html`${pageHead({
      label: 'For lawyers',
      title: 'The decisions, and how they are explained to the public',
      intro: 'Lawgistics is written for the public and for lawyers. The explainers set out decisions for the people they affect. The case library and The Court Edit give you the decisions themselves.',
    })}
      ${row({
        label: 'The Court Edit', heading: 'The latest decisions, at a glance', id: 'fl-edit',
        body: edit.length
          ? html`${ledgerRows(edit, { compact: true })}<p class="row__more">${readMore('/court-edit', 'The full Court Edit')}</p>`
          : html`<p class="empty">The Court Edit is not available right now. <a href="${config.libraryUrl}">Search the case library directly</a>.</p>`,
      })}
      ${latest.length
        ? row({
            label: 'Explained', heading: 'How we explain decisions to the public', id: 'fl-explained',
            body: html`<ul class="fl-latest">${latest.map((a) => html`<li>${marker(a, { context: false })}<a href="${articleUrl(a)}">${a.title}</a></li>`)}</ul>
              <p class="row__more">${readMore('/explained', 'All court updates, explained')}</p>`,
          })
        : ''}
      ${row({
        label: 'The case library', heading: 'Search the decisions', id: 'fl-library',
        body: html`<p class="row__lede">High Court, Court of Appeal and Federal Court civil decisions, searchable by area of law, legislation and judge. Each summary is checked against the full judgment.${stats.count ? ` ${stats.count} decisions so far.` : ''}</p>
          <p>${readMore(config.libraryUrl, 'Open the case library')}</p>`,
      })}
      ${row({
        label: 'The newsletter', heading: 'Subscribe as a lawyer', id: 'fl-nl', cls: 'row--form',
        body: html`<p class="row__lede">Tell us you are a lawyer when you subscribe. It shows us who is reading, and helps us decide what to send lawyers, such as The Court Edit.</p>
          ${newsletterForm({ values, problems, src: '/for-lawyers', mode: 'compact', idPrefix: 'law' })}`,
      })}
      <section class="row" aria-labelledby="fl-platform">
        <div class="wrap row__grid">
          <div class="row__label"><p class="label label--quiet">Also from Lawgistics</p></div>
          <div class="row__body">
            <aside class="apart" aria-labelledby="fl-platform">
              <p class="apart__label"><span class="sq sq--ink" aria-hidden="true"></span>Also from Lawgistics</p>
              <h2 class="apart__h" id="fl-platform">A practice platform for lawyers</h2>
              <p>Lawgistics also runs a platform for lawyers who want to practise under their own name, with the systems, marketing and support a firm runs on. <a href="/about#who">How it relates to this publication</a>.</p>
              ${settings.independence_statement ? html`<p>${settings.independence_statement}</p>` : ''}
              <p>${readMore(config.mainSiteUrl, 'Visit lawgistics.my')}</p>
            </aside>
          </div>
        </div>
      </section>
      ${row({
        label: 'Standards', heading: 'Seen something we got wrong?', id: 'fl-standards',
        body: html`<p class="row__lede">Tell us. We correct mistakes openly, on the article and on our <a href="/corrections">corrections page</a>. <a href="/about">How we report</a> sets out our standards.</p>`,
      })}`,
  });
}

/* ---------- article ---------- */

const SECTION_LABELS = {
  court_update: { what: 'What happened', decision: 'What the court decided', decisionOpen: 'Where the case stands', why: 'Why it matters', limits: 'What this does not tell you' },
  explainer: { what: 'A hypothetical situation', decision: 'The general position', why: 'Why it matters', limits: 'What could change the answer' },
};

function nextStep(a, path) {
  const text = a.next_step_kind === 'newsletter' ? a.next_step_text || PROMISE : a.next_step_text;
  if (a.next_step_kind === 'workshop') {
    return html`<aside class="next" aria-label="Next step">
      <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>A next step</p>
      <p class="next__text">${text || 'We are planning a practical workshop on questions like this one. Tell us if you would come, and what you would want covered.'}</p>
      <a class="btn btn--ink" href="/workshops">Register your interest</a>
    </aside>`;
  }
  if (a.next_step_kind === 'help') {
    return html`<aside class="next" aria-label="Next step">
      <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>A next step</p>
      <p class="next__text">${text || 'If you are dealing with a situation like this, general information only goes so far.'}</p>
      <a class="btn btn--ink" href="/legal-help">Where to get legal help</a>
    </aside>`;
  }
  if (a.next_step_kind === 'newsletter') {
    return html`<aside class="next next--form" aria-label="Next step">
      <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>${NEWSLETTER_NAME}</p>
      <p class="next__text">${text}</p>
      ${newsletterForm({ src: path, mode: 'compact', idPrefix: 'next' })}
    </aside>`;
  }
  return text ? html`<aside class="next" aria-label="Next step"><p class="label">A next step</p><p class="next__text">${text}</p></aside>` : '';
}

/** Keep reading: one story with its picture, the others as lines beside it. */
function relatedRow(a, i) {
  return i === 0
    ? html`<li class="rel__item rel__item--main t-${a.topic || 'none'}">
        <div class="rel__media">${media(a, { ratio: '3-2', caption: false })}</div>
        ${marker(a, { context: false })}
        <h3 class="rel__title"><a href="${articleUrl(a)}">${a.title}</a></h3>
      </li>`
    : html`<li class="rel__item t-${a.topic || 'none'}">
        ${marker(a, { context: false })}
        ${a.hook ? html`<p class="rel__hook">${a.hook}</p>` : ''}
        <h3 class="rel__title"><a href="${articleUrl(a)}">${a.title}</a></h3>
      </li>`;
}

export function articlePage({ article: a, sources, revisions, related, preview = null }) {
  const path = articleUrl(a);
  const ctdt = isCtdt(a);
  const labels = SECTION_LABELS[a.kind];
  const stage = STAGES[a.procedural_stage];
  const secondary = reliesOnSecondary(a, sources);
  const record = ctdt ? [] : parseRecord(a.record).items;
  // The public modified date moves only when readers can see a change: a correction or update note, or new text.
  const latestRevision = revisions.reduce((m, r) => (r.created_at > m ? r.created_at : m), '');
  const modified = a.published_at ? publicModified({ ...a, revised_at: a.revised_at || latestRevision }) : '';
  const updated = Boolean(a.published_at && modified && fmtDate(modified) !== fmtDate(a.published_at));
  const decisionLabel = !ctdt && stage?.open ? labels.decisionOpen : labels.decision;
  const t = TOPIC_BY_SLUG[a.topic];

  const sections = [
    ['what', labels.what, ctdt
      ? html`<p class="note">An invented example used to explain the law. The people and events are not real.</p><div class="prose">${raw(renderText(a.what_happened))}</div>`
      : html`<div class="prose">${raw(renderText(a.what_happened))}</div>`],
    ['decision', decisionLabel, html`<div class="prose">${raw(renderText(a.decision))}</div>`],
    record.length
      ? ['record', 'The record', html`<p class="note">What was claimed is not the same as what a court found. Each line is labelled.</p>
          <ul class="record">${record.map((r) => html`<li class="record__item record__item--${r.type}"><span class="record__type">${RECORD_TYPES[r.type]}</span><span class="record__text">${r.text}</span></li>`)}</ul>`]
      : null,
    ['why', labels.why, html`<div class="prose">${raw(renderText(a.why_it_matters))}</div>`],
    ['limits', labels.limits, html`<div class="limits prose">${raw(renderText(a.limits))}</div>`],
    ['sources', 'Sources', html`${secondary && !ctdt ? html`<p class="alert alert--note"><strong>A limit on this report.</strong> It relies on secondary coverage of the case. We have not been able to read the judgment itself, so details may be incomplete.</p>` : ''}
      <ul class="sources">${sources.map((s) => html`<li><span class="sources__type">${SOURCE_TYPES[s.source_type]?.label || 'Source'}</span>${s.url ? html`<a href="${s.url}" rel="noopener">${s.title}</a>` : html`<span>${s.title}</span>`}</li>`)}</ul>`],
    revisions.length
      ? ['revisions', 'Corrections and updates', html`<ul class="sources">${revisions.map((r) => html`<li><span class="sources__type">${r.kind === 'correction' ? 'Correction' : 'Update'}, <time datetime="${r.created_at}">${fmtDate(r.created_at)}</time></span><span>${r.note}</span></li>`)}</ul>`]
      : null,
  ].filter(Boolean);

  // Property and family stories with a photograph open on a wide architectural band; others split text and picture.
  const wide = !ctdt && Boolean(a.image_path) && ['renting-property', 'family'].includes(a.topic);
  const head = ctdt
    ? html`<header class="story-head story-head--ctdt">
        <div class="wrap story-head__grid">
          <div class="story-head__text">
            <p class="crumb crumb--light"><a href="/can-they-do-that">Can they do that?</a>${t ? html` <span aria-hidden="true">/</span> <a href="/topics/${t.slug}">${t.name}</a>` : ''}</p>
            <p class="label label--light"><span class="sq sq--paper" aria-hidden="true"></span>Hypothetical</p>
            ${a.hook ? html`<p class="story-head__hook">${a.hook}</p>` : ''}
            <h1 class="story-head__title">${a.title}</h1>
            <p class="story-head__dek">${a.dek}</p>
            <p class="story-head__byline">${a.author ? html`<span>By ${a.author}</span> ` : ''}${a.published_at ? html`<span>Published <time datetime="${a.published_at}">${fmtDate(a.published_at)}</time></span> ` : html`<span>Not yet published</span> `}${updated ? html`<span>Updated <time datetime="${modified}">${fmtDate(modified)}</time></span> ` : ''}<span>${readingTime(a)} min read</span></p>
          </div>
          <div class="story-head__media reveal-first">${a.image_path ? media(a, { ratio: '4-5', eager: true }) : html`<span class="story-head__glyph" aria-hidden="true">?</span>`}</div>
        </div>
      </header>`
    : html`<header class="story-head${wide ? ' story-head--wide' : ''} t-${a.topic || 'none'}">
        <div class="wrap story-head__grid">
          <div class="story-head__text">
            <p class="crumb"><a href="/explained">The Daily Brief</a>${t ? html` <span aria-hidden="true">/</span> <a href="/topics/${t.slug}">${t.name}</a>` : ''}</p>
            ${marker(a)}
            ${a.hook ? html`<p class="story-head__hook">${a.hook}</p>` : ''}
            <h1 class="story-head__title">${a.title}</h1>
            <p class="story-head__dek">${a.dek}</p>
            <p class="story-head__byline">${a.author ? html`<span>By ${a.author}</span> ` : ''}${a.published_at ? html`<span>Published <time datetime="${a.published_at}">${fmtDate(a.published_at)}</time></span> ` : html`<span>Not yet published</span> `}${updated ? html`<span>Updated <time datetime="${modified}">${fmtDate(modified)}</time></span> ` : ''}<span>${readingTime(a)} min read</span></p>
          </div>
          <div class="story-head__media reveal-first">${media(a, { ratio: '4-5', eager: true })}</div>
        </div>
      </header>`;

  // A summary in the case library gives lawyers the judges, legislation and reasoning behind the story.
  const librarySource = (sources || []).find((x) => inLibrary(x.url));
  const aside = ctdt
    ? html`<div class="casefile casefile--ctdt">
        <p class="casefile__h">About this answer</p>
        <p>${CTDT_NOTE}</p>
      </div>`
    : html`<div class="casefile">
        <p class="casefile__h">Case file</p>
        <dl>
          ${a.court ? html`<div><dt>Court</dt> <dd>${a.court}${a.court_place ? html`<span class="casefile__place">, ${a.court_place}</span>` : ''}</dd></div>` : ''}
          ${a.case_name ? html`<div><dt>Case</dt> <dd><i>${a.case_name}</i></dd></div>` : ''}
          ${a.case_ref ? html`<div><dt>Reference</dt> <dd>${a.case_ref}</dd></div>` : ''}
          ${a.decision_date ? html`<div><dt>Decided</dt> <dd><time datetime="${a.decision_date}">${fmtDate(a.decision_date)}</time></dd></div>` : ''}
          ${stage ? html`<div><dt>Stage</dt> <dd><strong class="${stage.open ? 'stage stage--open' : 'stage'}">${stage.label}</strong><span class="casefile__note">${stage.note}</span></dd></div>` : ''}
        </dl>
        ${librarySource ? html`<p class="casefile__more"><a href="${librarySource.url}">Full case summary for lawyers<span class="vh"> (in the case library)</span><span aria-hidden="true"> ↗</span></a><span class="casefile__note">Judges, legislation and reasoning, in the case library.</span></p>` : ''}
      </div>`;

  const body = html`<article class="story${ctdt ? ' story--ctdt' : ''}">
    ${head}
    ${a.topic === 'scams' && !preview ? scamHelpStrip() : ''}
    <div class="wrap story__body">
      <aside class="story__aside">
        ${aside}
        <nav class="toc" aria-label="On this page"><p class="toc__h">On this page</p>${sections.map(([id, label]) => html`<a href="#${id}">${label}</a>`)}</nav>
      </aside>
      <div class="story__main">
        ${!ctdt && stage?.open ? html`<p class="alert alert--stage"><strong>${stage.label}.</strong> ${stage.note}</p>` : ''}
        ${sections.map(([id, label, content], i) => html`<section class="sec" aria-labelledby="${id}">
          <h2 class="sec__h" id="${id}">${label}</h2>
          ${content}
        </section>`)}
        ${nextStep(a, path)}
        <p class="disclaimer">${STANDING_NOTE} This is general information: laws change, and courts decide each case on its own facts. <a href="/legal-help">Where to get legal help</a>. Spotted an error? <a href="/corrections">Tell us</a>.</p>
      </div>
    </div>
    ${related.length
      ? html`<section class="rel" aria-labelledby="rel-h"><div class="wrap">
          <header class="sechead sechead--row"><h2 class="sechead__title sechead__title--sm" id="rel-h">Keep reading</h2>${t && !preview ? readMore(`/topics/${t.slug}`, `More on ${t.name}`) : ''}</header>
          <ul class="rel__row">${related.map(relatedRow)}</ul>
        </div></section>`
      : ''}
  </article>
  ${a.next_step_kind === 'newsletter' ? '' : newsletterFeature({ src: path, idPrefix: 'art' })}`;

  const description = a.seo_description || a.dek;
  const jur = a.jurisdiction || 'Malaysia';
  const cites = sources.map((x) => x.source_type === 'legislation'
    ? { '@type': 'Legislation', name: x.title, legislationJurisdiction: jur, ...(x.url ? { url: x.url } : {}) }
    : { '@type': 'CreativeWork', name: x.title, ...(x.url ? { url: x.url } : {}) });
  const basedOn = sources.filter((x) => x.url && DECISION_SOURCE_TYPES.includes(x.source_type)).map((x) => x.url);
  const corrections = revisions.filter((r) => r.kind === 'correction').map((r) => ({ '@type': 'CorrectionComment', text: r.note, datePublished: r.created_at }));
  const size = a.image_path ? mediaSize(a.image_path) : null;
  const title = searchTitle(a);
  return layout({
    path,
    title,
    description,
    body,
    noindex: Boolean(preview),
    banner: preview,
    og: {
      type: 'article',
      title: a.title,
      image: a.image_path || '',
      imageAlt: a.image_alt || '',
      imageWidth: size?.width,
      imageHeight: size?.height,
      publishedTime: a.published_at || '',
      modifiedTime: modified || '',
      section: topicName(a.topic),
    },
    ld: preview
      ? null
      : {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': ctdt ? 'Article' : 'NewsArticle',
              '@id': `${abs(path)}#article`,
              url: abs(path),
              headline: a.title,
              ...(title !== a.title ? { alternativeHeadline: title } : {}),
              description,
              datePublished: a.published_at,
              dateModified: modified || a.published_at,
              inLanguage: 'en-MY',
              articleSection: topicName(a.topic) || undefined,
              mainEntityOfPage: abs(path),
              isPartOf: { '@id': WEBSITE_ID() },
              image: imageLd(a),
              author: authorLd(a),
              publisher: publisherRef(),
              isAccessibleForFree: true,
              spatialCoverage: { '@type': 'Place', name: jur },
              ...(ctdt ? { genre: CTDT_GENRE, disambiguatingDescription: CTDT_NOTE } : {}),
              ...(!ctdt && a.case_name ? { about: { '@type': 'Thing', name: a.case_name, ...(a.case_ref ? { identifier: a.case_ref } : {}) } } : {}),
              ...(!ctdt && a.court ? { mentions: { '@type': 'GovernmentOrganization', name: courtLine(a) } } : {}),
              ...(cites.length ? { citation: cites } : {}),
              ...(basedOn.length ? { isBasedOn: basedOn } : {}),
              ...(corrections.length ? { correction: corrections } : {}),
            },
            breadcrumbs([
              ['Home', '/'],
              ctdt ? ['Can they do that?', '/can-they-do-that'] : ['The Daily Brief', '/explained'],
              ...(t ? [[t.name, `/topics/${t.slug}`]] : []),
              [a.title, path],
            ]),
          ],
        },
  });
}

/* ---------- plain pages ---------- */

function pageHead({ label = '', title, intro = '', sq = 'ink' }) {
  return html`<header class="ph-head ph-head--plain">
    <div class="wrap ph-head__grid">
      ${label ? html`<p class="label"><span class="sq sq--${sq}" aria-hidden="true"></span>${label}</p>` : ''}
      <h1 class="ph-head__title">${title}</h1>
      ${intro ? html`<div class="ph-head__intro"><p>${intro}</p></div>` : ''}
    </div>
  </header>`;
}

/**
 * A Swiss two-column row: a small label on the left, content on the right.
 * `inHeading` puts the label inside the heading, for a label that is part of what the heading means ("Step 1",
 * then "Call 997"). A reader who moves through the page by its headings then hears both.
 * A row whose heading says it all has no label.
 */
export function row({ label = '', heading, id, body, cls = '', inHeading = false }) {
  return html`<section class="row ${cls}" aria-labelledby="${id}">
    <div class="wrap row__grid">
      <div class="row__label">${inHeading
        ? html`<h2 class="row__h" id="${id}"><span class="label label--quiet">${label}</span> ${heading}</h2>`
        : html`${label ? html`<p class="label label--quiet">${label}</p>` : ''}<h2 class="row__h" id="${id}">${heading}</h2>`}</div>
      <div class="row__body">${body}</div>
    </div>
  </section>`;
}

export function newsletterPage({ values, problems }) {
  return layout({
    path: '/newsletter',
    title: `${NEWSLETTER_NAME}: the newsletter`,
    description: PROMISE,
    ld: webPage({ path: '/newsletter', name: NEWSLETTER_NAME, description: PROMISE }),
    body: html`<section class="nl nl--page" aria-labelledby="nlp-h">
      <div class="wrap nl__grid">
        <div class="nl__pitch">
          <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>The newsletter</p>
          <h1 class="nl__title" id="nlp-h">${NEWSLETTER_NAME}</h1>
          <p class="nl__promise">${PROMISE}</p>
          <dl class="terms">
            <div><dt>What you get</dt><dd>The court updates and explainers we publish, selected and summarised so you can read them in a few minutes.</dd></div>
            <div><dt>How often</dt><dd>When there is something useful to say. We will not email you every day.</dd></div>
            <div><dt>What you will not get</dt><dd>Legal advice, sales pressure, or your address passed to anyone else.</dd></div>
          </dl>
        </div>
        <div class="nl__form">${newsletterForm({ values, problems, src: values?.src || '/newsletter', mode: 'full', idPrefix: 'page' })}</div>
      </div>
    </section>`,
  });
}

export function messagePage({ path, title, heading, paragraphs = [], action = null, noindex = true, extra = '' }) {
  return layout({
    path,
    title,
    noindex,
    body: html`<section class="msg"><div class="wrap msg__inner">
      <span class="sq sq--ink sq--lg" aria-hidden="true"></span>
      <h1 class="msg__title" tabindex="-1">${heading}</h1>
      ${paragraphs.map((p) => html`<p class="msg__p">${p}</p>`)}
      ${extra}
      ${action ? html`<p class="msg__act"><a class="btn btn--ink" href="${action.href}">${action.label}</a></p>` : ''}
    </div></section>`,
  });
}

export function preferencesPage({ subscriber, saved = false }) {
  const chosen = subscriber.topics ? subscriber.topics.split(',') : [];
  const tokenQ = `?token=${encodeURIComponent(subscriber.token)}`;
  return layout({
    path: '/newsletter/preferences',
    title: 'Newsletter preferences',
    noindex: true,
    body: html`${pageHead({ label: NEWSLETTER_NAME, title: 'Your preferences', intro: html`Subscribed as <strong>${subscriber.email}</strong>.` })}
      <div class="wrap narrow">
        ${saved ? html`<p class="alert alert--ok" role="status">Saved. Your preferences have been updated.</p>` : ''}
        <form class="form" method="post" action="/newsletter/preferences${tokenQ}">
          <fieldset class="field">
            <legend>Topics you want to hear about <span class="hint">Leave all blank to receive everything.</span></legend>
            <div class="chips">${TOPICS.map((t) => html`<label class="chip"><input type="checkbox" name="topics" value="${t.slug}"${checked(chosen.includes(t.slug))}> <span>${t.name}</span></label>`)}</div>
          </fieldset>
          ${audienceField({ name: 'audience', value: subscriber.audience, idPrefix: 'pref', allowNone: true })}
          <p class="form__submit"><button class="btn btn--ink" type="submit">Save preferences</button></p>
        </form>
        <p class="hint"><a href="/newsletter/unsubscribe${tokenQ}">Unsubscribe from all emails</a></p>
      </div>`,
  });
}

export function unsubscribePage({ subscriber }) {
  return layout({
    path: '/newsletter/unsubscribe',
    title: 'Unsubscribe',
    noindex: true,
    body: html`${pageHead({ label: NEWSLETTER_NAME, title: 'Unsubscribe?', intro: html`We will stop emailing <strong>${subscriber.email}</strong>.` })}
      <div class="wrap narrow">
        <form class="form" method="post" action="/newsletter/unsubscribe?token=${encodeURIComponent(subscriber.token)}">
          <p class="form__submit"><button class="btn btn--ink" type="submit">Yes, unsubscribe me</button><a class="btn btn--line" href="/newsletter/preferences?token=${encodeURIComponent(subscriber.token)}">Change topics instead</a></p>
        </form>
      </div>`,
  });
}

/* ---------- workshops ---------- */

function workshopFacts(w) {
  return html`<dl class="terms">
    <div><dt>When</dt><dd>${fmtWeekday(w.starts_at)}, ${fmtTime(w.starts_at)} Malaysia time${w.duration_minutes ? `, ${w.duration_minutes} minutes` : ''}</dd></div>
    <div><dt>Presenter</dt><dd>${w.presenter}${w.presenter_bio ? html`<span class="terms__note">${w.presenter_bio}</span>` : ''}</dd></div>
    <div><dt>Format</dt><dd>${w.delivery}<span class="terms__note">${w.delivery_details}</span></dd></div>
    <div><dt>Price</dt><dd>${Number(w.price_cents) === 0 ? 'Free' : rm(w.price_cents)}</dd></div>
    <div><dt>Places</dt><dd>${w.capacity}</dd></div>
  </dl>`;
}

export function interestForm({ workshops = [], values = {}, problems = [], selectedId = '' }) {
  const concepts = workshops.filter((w) => w.status === 'concept');
  return html`<form class="form" method="post" action="/workshops/interest" novalidate id="interest">
    ${errorList(problems)}
    <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    ${concepts.length > 1
      ? html`<div class="field"><label for="wi-workshop">Which workshop?</label>
          <select class="input select" id="wi-workshop" name="workshop_id">
            <option value="">Any of them</option>
            ${concepts.map((w) => html`<option value="${w.id}"${selected(String(selectedId || values.workshop_id) === String(w.id))}>${w.title}</option>`)}
          </select></div>`
      : concepts.length === 1
        ? html`<input type="hidden" name="workshop_id" value="${concepts[0].id}">`
        : ''}
    <div class="field"><label for="wi-email">Email address</label><input class="input" id="wi-email" type="email" name="email" required autocomplete="email" value="${values.email || ''}"></div>
    <div class="field"><label for="wi-name">Name <span class="hint">Optional</span></label><input class="input" id="wi-name" type="text" name="name" autocomplete="name" maxlength="120" value="${values.name || ''}"></div>
    <div class="field"><label for="wi-q">What would you want answered? <span class="hint">Optional. Please do not include private details about a dispute.</span></label><textarea class="input textarea" id="wi-q" name="question" rows="4" maxlength="1000">${values.question || ''}</textarea></div>
    <div class="field"><label for="wi-format">Which format suits you best?</label>
      <select class="input select" id="wi-format" name="format_pref"><option value="">No preference</option>${Object.entries(FORMAT_PREFS).map(([k, v]) => html`<option value="${k}"${selected(values.format_pref === k)}>${v}</option>`)}</select></div>
    <div class="field"><label for="wi-price">What would you expect to pay for a 90 minute live session? <span class="hint">This helps us decide whether to run it. It is not a commitment.</span></label>
      <select class="input select" id="wi-price" name="price_band"><option value="">Prefer not to say</option>${Object.entries(PRICE_BANDS).map(([k, v]) => html`<option value="${k}"${selected(values.price_band === k)}>${v}</option>`)}</select></div>
    <label class="check"><input type="checkbox" name="consent" value="1" required${checked(values.consent)}> <span>${CONSENT_INTEREST} <a href="/privacy">Privacy notice</a>.</span></label>
    <label class="check"><input type="checkbox" name="newsletter" value="1"${checked(values.newsletter)}> <span>Also send me the newsletter. ${CONSENT_NEWSLETTER}</span></label>
    <p class="form__submit"><button class="btn btn--ink" type="submit">Register my interest</button></p>
  </form>`;
}

export function workshopsPage({ workshops, values, problems }) {
  const confirmed = workshops.filter(upcomingWorkshop);
  const concepts = workshops.filter((w) => w.status === 'concept');
  const description = 'Practical sessions on the legal questions our readers ask most. Register your interest and help shape the first one.';
  return layout({
    path: '/workshops',
    title: 'Legal workshops in Malaysia',
    description,
    ld: webPage({ path: '/workshops', name: 'Workshops', description }),
    body: html`${pageHead({ label: 'Workshops', title: 'Practical sessions on the questions you keep asking', intro: 'Our court updates stay free. Workshops go further on one subject, with time for questions. We only advertise a session once its presenter, date, price and format are confirmed.' })}
      ${confirmed.length
        ? row({
            label: 'Booking', heading: 'Open for booking', id: 'wk-open',
            body: html`<ul class="wk-list">${confirmed.map((w) => html`<li class="wk wk--open"><h3 class="wk__title"><a href="/workshops/${w.slug}">${w.title}</a></h3><p class="wk__sum">${w.summary}</p>${workshopFacts(w)}<a class="btn btn--ink" href="/workshops/${w.slug}">Details and booking</a></li>`)}</ul>`,
          })
        : ''}
      ${concepts.length
        ? row({
            label: 'Proposed', heading: 'Being planned', id: 'wk-planned',
            body: html`<ul class="wk-list">${concepts.map((w) => html`<li class="wk">
              <p class="tag">Proposed. Not yet scheduled.</p>
              <h3 class="wk__title">${w.title}</h3>
              <p class="wk__sum">${w.summary}</p>
              ${w.description ? html`<div class="prose prose--sm">${raw(renderText(w.description))}</div>` : ''}
              <p class="hint">No date, presenter or price has been set. If enough readers want this, we will confirm the details and write to everyone who registered.</p>
            </li>`)}</ul>`,
          })
        : ''}
      ${row({
        label: 'Register', heading: concepts.length ? 'Tell us if you would come' : 'Tell us what you would come to', id: 'wk-interest', cls: 'row--form',
        body: html`<p class="row__lede">${concepts.length ? 'Registering is free and does not commit you to anything.' : 'We have not announced a workshop yet. Tell us which questions you would want covered, and we will write to you when one is confirmed.'}</p>${interestForm({ workshops, values, problems })}`,
      })}`,
  });
}

/** Event data, only for a confirmed workshop that is still to come: every detail in it has been checked by the publisher. */
function workshopEvent(w, seatsLeft) {
  const url = abs(`/workshops/${w.slug}`);
  const start = new Date(w.starts_at);
  if (Number.isNaN(start.getTime())) return null;
  const mode = attendance(w);
  const place = { '@type': 'Place', name: w.delivery_details, address: { '@type': 'PostalAddress', streetAddress: w.delivery_details, addressCountry: 'MY' } };
  const virtual = { '@type': 'VirtualLocation', url };
  const price = Number(w.price_cents);
  return {
    '@context': 'https://schema.org',
    '@type': 'EducationEvent',
    name: w.title,
    description: w.summary,
    url,
    startDate: malaysiaIso(start),
    ...(Number(w.duration_minutes) > 0 ? { endDate: malaysiaIso(new Date(start.getTime() + Number(w.duration_minutes) * 60000)) } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: `https://schema.org/${mode}EventAttendanceMode`,
    location: mode === 'Online' ? virtual : mode === 'Mixed' ? [place, virtual] : place,
    inLanguage: 'en-MY',
    ...(Number.isFinite(price) ? { isAccessibleForFree: price === 0 } : {}),
    ...(Number(w.capacity) > 0 ? { maximumAttendeeCapacity: Number(w.capacity) } : {}),
    ...(w.presenter ? { performer: { '@type': 'Person', name: w.presenter } } : {}),
    organizer: publisherRef(),
    ...(Number.isFinite(price) && w.price_cents !== null && w.price_cents !== ''
      ? { offers: { '@type': 'Offer', url, price: (price / 100).toFixed(2), priceCurrency: 'MYR', availability: seatsLeft > 0 ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut' } }
      : {}),
  };
}

export function workshopPage({ workshop: w, seatsLeft, values = {}, problems = [] }) {
  const confirmed = w.status === 'confirmed';
  const live = upcomingWorkshop(w);
  const path = `/workshops/${w.slug}`;
  return layout({
    path,
    title: w.title,
    description: w.summary,
    // A past session is kept for its readers but not offered to search as something to book.
    noindex: confirmed && !live,
    ld: live ? workshopEvent(w, seatsLeft) : confirmed ? null : webPage({ path, name: w.title, description: w.summary }),
    body: html`${pageHead({ label: 'Workshop', title: w.title, intro: w.summary })}
      ${confirmed
        ? html`${row({ label: 'Details', heading: 'What it covers', id: 'wk-scope', body: html`${workshopFacts(w)}<div class="prose">${raw(renderText(w.scope))}${w.description ? raw(renderText(w.description)) : ''}</div><p class="hint">Workshops give general information and education. They are not legal advice on your situation.</p>` })}
          ${!live
            ? row({ label: 'Booking', heading: 'This workshop has taken place', id: 'wk-book', body: html`<p class="empty">It ran on ${fmtDate(w.starts_at)}. <a href="/workshops#interest">Register your interest</a> and we will tell you about the next one.</p>` })
            : row({
            label: 'Booking', heading: 'Request a place', id: 'wk-book', cls: 'row--form',
            body: seatsLeft > 0
              ? html`<form class="form" method="post" action="/workshops/${w.slug}/book" novalidate>
                  ${errorList(problems)}
                  <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
                  <div class="field"><label for="bk-name">Name</label><input class="input" id="bk-name" type="text" name="name" required autocomplete="name" maxlength="120" value="${values.name || ''}"></div>
                  <div class="field"><label for="bk-email">Email address</label><input class="input" id="bk-email" type="email" name="email" required autocomplete="email" value="${values.email || ''}"></div>
                  <label class="check"><input type="checkbox" name="consent" value="1" required${checked(values.consent)}> <span>I agree that Lawgistics Malaysia may store these details to manage my booking and email me about this workshop. <a href="/privacy">Privacy notice</a>.</span></label>
                  <p class="form__submit"><button class="btn btn--ink" type="submit">Request a place</button></p>
                  <p class="hint">${Number(w.price_cents) > 0 ? 'No payment is taken on this page. Your place is confirmed when payment is received; you will see how to pay on the next screen.' : 'This session is free.'} ${seatsLeft} ${seatsLeft === 1 ? 'place' : 'places'} left.</p>
                </form>`
              : html`<p class="empty">This workshop is full. <a href="/workshops#interest">Register your interest</a> and we will tell you about the next one.</p>`,
          })}`
        : row({ label: 'Proposed', heading: 'Not yet scheduled', id: 'wk-concept', body: html`<p class="tag">Proposed. Not yet scheduled.</p>${w.description ? html`<div class="prose">${raw(renderText(w.description))}</div>` : ''}<p><a class="btn btn--ink" href="/workshops#interest">Register your interest</a></p>` })}`,
  });
}

/* ---------- legal help ---------- */

const HELP_PLACES = [
  ['Legal Aid Department (Jabatan Bantuan Guaman)', 'Government legal aid for people who meet its means test, in family, civil and some criminal matters.'],
  ['Bar Council Legal Aid Centres', 'Run by the Malaysian Bar in each state for people who cannot afford a lawyer.'],
  ['Tribunal for Consumer Claims Malaysia', 'For claims about goods and services. You represent yourself; lawyers are not allowed for most claims.'],
  ['Tribunal for Homebuyer Claims', 'For claims by homebuyers against licensed housing developers.'],
  ['Labour Department (Jabatan Tenaga Kerja)', 'For complaints about unpaid wages and other employment terms.'],
  ['Industrial Relations Department', 'For claims that you were dismissed without just cause or excuse.'],
  ['National Scam Response Centre', 'If you have just lost money to a scam, call the centre and your bank straight away.'],
];

export function legalHelpPage({ settings, values = {}, problems = [] }) {
  const open = helpOpen(settings);
  const share = open && settings.introductions_enabled === '1';
  const description = 'Lawgistics is a publication and does not give legal advice. Here is where to turn in Malaysia if you need help with your own situation.';
  return layout({
    path: '/legal-help',
    title: 'Need legal help? Where to turn in Malaysia',
    description,
    ld: webPage({ path: '/legal-help', name: 'Need legal help?', description }),
    body: html`${pageHead({ label: 'Legal help', title: 'Reading about the law is not the same as advice on your situation', intro: 'Nothing on this site is legal advice, and we cannot tell you what to do about a dispute through an article, an email or a comment.' })}
      ${row({
        label: 'Where to turn', heading: 'Places that can help', id: 'lh-places',
        body: html`<ol class="places">${HELP_PLACES.map(([name, what]) => html`<li><b>${name}</b><span>${what}</span></li>`)}</ol>
          <p class="hint">Eligibility rules and claim limits change. Check with each body directly. If you have a deadline, such as a court date or a time limit to bring a claim, speak to a lawyer promptly.</p>
          ${liveLangs().includes('en') ? html`<p class="row__more"><a class="more" href="${scamLink(SCAM_PAGES.en.path)}"><span>${SCAM_PAGES.en.title.replace(/\.$/, '')}</span><span class="more__arrow" aria-hidden="true">→</span></a></p>` : ''}`,
      })}
      ${row({
        label: 'Enquiries', heading: 'Ask to be put in touch with a lawyer', id: 'lh-form', cls: 'row--form',
        body: open
          ? html`<dl class="terms">
                <div><dt>Who receives this</dt><dd>${settings.help_recipient}</dd></div>
                <div><dt>Connection to Lawgistics</dt><dd>${settings.help_connection}<span class="terms__note"><a href="/about#who">Who is behind Lawgistics</a></span></dd></div>
                <div><dt>What happens next</dt><dd>${settings.help_process || 'Someone will read your message and reply by email. A reply is not legal advice and does not make anyone your lawyer.'}</dd></div>
                <div><dt>Sharing</dt><dd>${share ? 'Your details are passed to a lawyer or law firm only if you tick the second box below.' : 'Your details are not passed to any law firm or other third party.'}</dd></div>
                <div><dt>Cost</dt><dd>Sending an enquiry is free.</dd></div>
              </dl>
              <form class="form" method="post" action="/legal-help" novalidate>
                ${errorList(problems)}
                <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
                <div class="field"><label for="lh-name">Name</label><input class="input" id="lh-name" type="text" name="name" required autocomplete="name" maxlength="120" value="${values.name || ''}"></div>
                <div class="field"><label for="lh-email">Email address</label><input class="input" id="lh-email" type="email" name="email" required autocomplete="email" value="${values.email || ''}"></div>
                <div class="field"><label for="lh-phone">Phone <span class="hint">Optional</span></label><input class="input" id="lh-phone" type="tel" name="phone" autocomplete="tel" maxlength="40" value="${values.phone || ''}"></div>
                <div class="field"><label for="lh-topic">What is it about?</label><select class="input select" id="lh-topic" name="topic"><option value="">Something else</option>${TOPICS.map((t) => html`<option value="${t.slug}"${selected(values.topic === t.slug)}>${t.name}</option>`)}</select></div>
                <div class="field"><label for="lh-msg">What do you need help with? <span class="hint">A short outline is enough. Do not send documents, IC numbers or bank details.</span></label><textarea class="input textarea" id="lh-msg" name="message" rows="6" required maxlength="3000">${values.message || ''}</textarea></div>
                <label class="check"><input type="checkbox" name="consent_contact" value="1" required${checked(values.consent_contact)}> <span>${CONSENT_ENQUIRY} <a href="/privacy">Privacy notice</a>.</span></label>
                ${share ? html`<label class="check"><input type="checkbox" name="consent_share" value="1"${checked(values.consent_share)}> <span>${CONSENT_SHARE} <span class="hint">Optional.</span></span></label>` : ''}
                <p class="form__submit"><button class="btn btn--ink" type="submit">Send enquiry</button></p>
              </form>`
          : html`<p class="empty">We are not taking enquiries through this page at the moment. The organisations listed here can help directly.</p>`,
      })}`,
  });
}

/* ---------- standards pages ---------- */

function longPage({ path, label, title, intro, description, content, ld = null }) {
  return layout({ path, title, description: description || intro, ld, body: html`${pageHead({ label, title, intro })}<div class="wrap long"><div class="long__body prose">${content}</div></div>` });
}

export function aboutPage({ settings }) {
  return longPage({
    path: '/about',
    label: 'About',
    title: 'About and editorial standards',
    intro: QUESTION,
    description: 'What Lawgistics court explainers are, how we report court decisions, and how we correct mistakes.',
    ld: webPage({
      type: 'AboutPage',
      path: '/about',
      name: 'About and editorial standards',
      description: 'What Lawgistics court explainers are, how we report court decisions, and how we correct mistakes.',
      extra: { about: { '@id': ORG_ID() } },
      settings,
    }),
    content: html`
      <h2>What we do</h2>
      <p>Lawgistics reads Malaysian court decisions and explains them for the people they affect: employees, tenants, homebuyers, consumers, families and small business owners. It is written for the public and for lawyers. These explainers are free to read.</p>
      <p>We also publish <a href="/can-they-do-that">Can they do that?</a>, a series that answers everyday questions using made-up situations. Those explainers are always labelled as hypothetical.</p>
      <p>For the decisions themselves, the <a href="${config.libraryUrl}">case library</a> holds plain-language summaries checked against the full judgments. <a href="/for-lawyers">For lawyers</a> explains what is here for practitioners.</p>
      ${settings.org_name ? html`<p>Lawgistics is published by ${settings.org_name}.</p>` : ''}
      <h2 id="how-we-report">How we report</h2>
      <ul>
        <li><strong>Sources first.</strong> We work from judgments, court releases and legislation wherever we can, and we link to them. When we have had to rely on news reports or commentary, the article says so.</li>
        <li><strong>Allegations are not findings.</strong> Each court update separates what was alleged or argued from what the court found and ordered, and says whether an appeal is possible or pending.</li>
        <li><strong>One case is one case.</strong> A decision turns on its facts. Every article says what the decision does not tell you.</li>
        <li><strong>Care with people.</strong> We check for reporting restrictions, and we do not name children or people the law protects.</li>
        <li><strong>A named person approves every article</strong> after its sources have been checked and it has been reviewed.</li>
      </ul>
      <h2>What we are not</h2>
      <p>We are not your lawyer, and nothing here is legal advice. If you need help with your own situation, see <a href="/legal-help">where to get legal help</a>.</p>
      <h2 id="corrections">Corrections</h2>
      <p>If we get something wrong, we fix it and say so on the article. Corrections and significant updates are listed on our <a href="/corrections">corrections page</a>.${settings.contact_email ? html` To report an error, write to <a href="mailto:${settings.contact_email}">${settings.contact_email}</a>.` : ''}</p>
      <h2 id="who">Who is behind Lawgistics, and how we are funded</h2>
      <p>Court updates are free. We plan to offer paid workshops on subjects readers ask about most.</p>
      <p>Lawgistics also runs a platform for lawyers at <a href="${config.mainSiteUrl}">lawgistics.my</a>. It gives lawyers the systems, marketing and support to practise under their own name, and refers matters to lawyers in its network. Lawgistics is built with a practising litigation firm in Kuala Lumpur, which lawgistics.my names.</p>
      ${settings.independence_statement ? html`<p>${settings.independence_statement}</p>` : ''}
      <p>If an enquiry sent through this site is ever passed to a lawyer, the <a href="/legal-help">legal help page</a> shows you beforehand who receives it and the connection to Lawgistics that we have stated. Nothing is passed on without your separate consent.</p>
      <h2 id="contact">Contact</h2>
      ${settings.contact_email
        ? html`<p>Write to us at <a href="mailto:${settings.contact_email}">${settings.contact_email}</a>. We cannot advise on your own situation; for that, see <a href="/legal-help">where to get legal help</a>.</p>`
        : html`<p>To report an error, see our <a href="/corrections">corrections page</a>. For Lawgistics itself, see <a href="${config.mainSiteUrl}">lawgistics.my</a>. We cannot advise on your own situation; for that, see <a href="/legal-help">where to get legal help</a>.</p>`}`,
  });
}

export function privacyPage({ settings }) {
  const org = settings.org_name || 'the publisher of Lawgistics';
  const contact = settings.contact_email;
  return longPage({
    path: '/privacy',
    label: 'Privacy',
    title: 'Privacy notice',
    intro: 'We collect as little as we can. This notice explains what, why, and what you can do about it.',
    description: 'What personal data Lawgistics collects from readers, why, and your choices.',
    ld: webPage({ path: '/privacy', name: 'Privacy notice', description: 'What personal data Lawgistics collects from readers, why, and your choices.' }),
    content: html`
      <h2>Who we are</h2>
      <p>This site is operated by ${org}.${contact ? html` You can reach us about your personal data at <a href="mailto:${contact}">${contact}</a>.` : ''}</p>
      <h2>What we collect, and why</h2>
      <ul>
        <li><strong>Newsletter.</strong> Your email address, any topics you choose, and, if you tell us, whether you are reading as a member of the public, a lawyer, a law student or a business, so we can send you the edition that suits you and count how many of each subscribe. We also keep the date you agreed and the wording you agreed to.</li>
        <li><strong>Workshop interest and bookings.</strong> Your email address, and your name, question and preferences if you give them, so we can plan workshops and tell you when one is confirmed. For a booking we also keep your name and the payment reference.</li>
        <li><strong>Legal help enquiries.</strong> Your name, contact details and message, so the recipient named on that page can reply. Please do not send identity card numbers, bank details or documents.</li>
      </ul>
      <p>You do not need to give us any personal data to read our articles.</p>
      <h2>Reader statistics</h2>
      <p>We count page views to understand what readers find useful. These counts are aggregate. We do not record your IP address or browser details with them, and they are never linked to your email address.</p>
      <p>To tell a first visit from a return visit, we set one cookie that holds two dates: the day you first visited and the day you last visited. It contains no identifier. If your browser sends a Do Not Track or Global Privacy Control signal, we do not count your visit or set the cookie.</p>
      ${liveLangs().length ? html`<p>On the scam first aid page we also count how many times the call button is tapped, and how many readers answer yes or no to "Did this page help?". These are counts only. That page asks for no personal data, stores none and sets no cookie.${liveLangs().includes('en') ? html` It has <a href="${scamLink(`${SCAM_PAGES.en.site.path}#privacy`)}">its own account of what it records</a>.` : ''}</p>` : ''}
      <h2>Who we share it with</h2>
      <p>We do not sell personal data. We use service providers to host this site and to send email, and they process data on our behalf. We do not pass enquiries to any law firm unless you have separately and specifically agreed.</p>
      <h2>How long we keep it</h2>
      <ul>
        <li>Newsletter details: until you unsubscribe. After that we keep only a record that the address unsubscribed, so we do not email it again.</li>
        <li>Workshop interest: until the workshop has run, or twelve months, whichever comes first.</li>
        <li>Legal help enquiries: up to twelve months after the enquiry is closed.</li>
      </ul>
      <h2>Your choices</h2>
      <p>Every newsletter has an unsubscribe link, and you can change your topics from the same link. You can ask us for a copy of the personal data we hold about you, ask us to correct it, or withdraw your consent and ask us to delete it${contact ? html`, by writing to <a href="mailto:${contact}">${contact}</a>` : ''}.</p>
      <h2>Changes</h2>
      <p>If we change this notice in a way that matters, we will say so here and, where appropriate, by email.</p>`,
  });
}

export function correctionsPage({ revisions, settings }) {
  return layout({
    path: '/corrections',
    title: 'Corrections and updates',
    description: 'A running list of corrections and significant updates to Lawgistics court explainers.',
    ld: webPage({ type: 'CollectionPage', path: '/corrections', name: 'Corrections and updates', description: 'A running list of corrections and significant updates to Lawgistics court explainers.' }),
    body: html`${pageHead({ label: 'Standards', title: 'Corrections and updates', intro: html`When we get something wrong, or a case moves on, we change the article and record it here.${settings.contact_email ? html` To report an error, write to <a href="mailto:${settings.contact_email}">${settings.contact_email}</a>.` : ''}` })}
      <div class="wrap narrow">
        ${revisions.length
          ? html`<ul class="sources sources--page">${revisions.map((r) => html`<li><span class="sources__type">${r.kind === 'correction' ? 'Correction' : 'Update'}, <time datetime="${r.created_at}">${fmtDate(r.created_at)}</time></span><a href="${articleUrl(r)}">${r.title}</a><span>${r.note}</span></li>`)}</ul>`
          : html`<p class="empty">No corrections or updates have been recorded.</p>`}
      </div>`,
  });
}

export function notFoundPage() {
  return layout({
    path: '/404',
    title: 'Page not found',
    noindex: true,
    body: html`<section class="msg"><div class="wrap msg__inner">
      <p class="msg__big" aria-hidden="true">404</p>
      <h1 class="msg__title">We could not find that page.</h1>
      <p class="msg__p">It may have moved, or the address may be mistyped.</p>
      <p class="msg__act"><a class="btn btn--ink" href="/">Front page</a><a class="btn btn--line" href="${config.libraryUrl}">Search the case library</a></p>
    </div></section>`,
  });
}

export function errorPage({ status, message }) {
  return layout({
    path: '/error',
    title: 'Something went wrong',
    noindex: true,
    body: html`<section class="msg"><div class="wrap msg__inner">
      <p class="msg__big" aria-hidden="true">${status}</p>
      <h1 class="msg__title">${message}</h1>
      <p class="msg__act"><a class="btn btn--ink" href="/">Front page</a></p>
    </div></section>`,
  });
}

export { wordmark };
