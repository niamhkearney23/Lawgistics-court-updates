import { html, raw, jsonLd } from '../html.js';
import { config } from '../config.js';
import { fmtWeekday, fmtDate } from '../format.js';
import { editionNumber, populatedTopics } from '../repo.js';
import { TOPIC_BY_SLUG } from '../constants.js';
import { CSS_V } from '../assets.js';
import { liveLangs, linkTo as scamLink, PAGES as SCAM_PAGES, HTML_LANG } from '../scamhelp.js';

export const SITE_NAME = 'Lawgistics';
/** The publication's full name, used in titles, structured data and the feed. */
export const BRAND = `${SITE_NAME} Malaysia`;
export const TAGLINE = 'Malaysian court cases, explained simply.';
export const STANDING_NOTE = 'Not legal advice. Decisions may be under appeal.';
export const QUESTION = 'What happened in court, and why it might matter to you.';
export const PROMISE = 'Selected Malaysian legal developments, explained simply.';
export const NEWSLETTER_NAME = 'The Lawgistics Brief';
/** The front page's description for search and sharing: what the site is and who it is for, from the About page. */
export const SITE_DESCRIPTION =
  'Malaysian court decisions explained simply for employees, tenants, homebuyers, consumers, families and small business owners, with The Court Edit for lawyers. Not legal advice.';

/**
 * The wordmark: the name in Libre Caslon Display, a black square, and the country in tracked capitals.
 * The space before the country is not drawn (the wordmark is a flex row). It makes the text read "Lawgistics Malaysia",
 * so the link's visible words match its name for people who use voice control.
 */
export function wordmark({ small = false, tag = 'a' } = {}) {
  const inner = html`<span class="wordmark__name">Lawgistics</span><span class="wordmark__sq" aria-hidden="true"></span> <span class="wordmark__country">Malaysia</span>`;
  return tag === 'a' ? html`<a class="wordmark${small ? ' wordmark--sm' : ''}" href="/" aria-label="Lawgistics Malaysia, front page">${inner}</a>` : html`<span class="wordmark${small ? ' wordmark--sm' : ''}">${inner}</span>`;
}

function edition() {
  let n = 0;
  try {
    n = editionNumber();
  } catch {
    n = 0;
  }
  const today = new Date().toISOString();
  // Plain text, kept out of snippets: today's date is not the date of any story on the page.
  return html`<div class="mh__edition" data-nosnippet>${n ? html`<span class="mh__no">No.&nbsp;${String(n).padStart(3, '0')}</span> ` : ''}<span class="mh__date"><span class="d-long">${fmtWeekday(today)}</span> <span class="d-short">${fmtDate(today)}</span></span> <span class="mh__city">Kuala Lumpur</span></div>`;
}

/** Section links. "The" is dropped on narrow screens so all four fit without scrolling. */
const NAV = [
  ['/explained', html`<span class="nav-the">The </span>Brief`],
  ['/can-they-do-that', 'Can they do that?'],
  ['/court-edit', html`<span class="nav-the">The </span>Court Edit`],
  ['/workshops', 'Workshops'],
];

/**
 * `lang` is the language of the page's own content. The masthead and footer are always English, so on a page in
 * another language they are marked as English. `alternates` lists the same page in other languages, for search engines.
 * `slim` is for a page a reader opens in a hurry: the masthead is the name alone, and the footer carries no
 * newsletter, lawyer or enquiry links, so nothing on the page competes with what the reader came to do.
 * `standalone` is for pages that live at an address of their own (`origin`), where nothing of the publication can
 * be opened: the name is not a link, and the footer lists only the links given, as { label, links: [{ href, label, lang, current }] }
 * in the page's own language. Such a page has no feed.
 */
export function layout({ title, description = `${TAGLINE} ${STANDING_NOTE}`, path = '/', canonical = path, body, og = {}, ld = null, noindex = false, banner = null, bodyClass = '', lang = 'en-MY', alternates = [], scripts = [], skip = 'Skip to content', slim = false, origin = config.siteUrl, standalone = null }) {
  const fullTitle = title ? `${title} | ${BRAND}` : `${BRAND}: ${TAGLINE}`;
  const url = origin + canonical;
  const image = og.image ? (og.image.startsWith('http') ? og.image : origin + og.image) : `${origin}/assets/img/og-default.png`;
  const imageAlt = og.image ? og.imageAlt || '' : BRAND;
  const imageSize = og.image ? (og.imageWidth ? { w: og.imageWidth, h: og.imageHeight } : null) : { w: 1200, h: 630 };
  const shareTitle = og.title || title || fullTitle;
  let desks = [];
  try {
    desks = populatedTopics();
  } catch {
    desks = [];
  }
  const here = (p) => (path === p || path.startsWith(p + '/') ? raw(' aria-current="page"') : '');
  const english = lang === 'en-MY' ? '' : raw(' lang="en-MY"');
  // The scam help page is linked from every page, but only while a lawyer's sign-off of its exact text stands.
  const scamLang = liveLangs()[0];
  const scamHelp = scamLang ? SCAM_PAGES[scamLang] : null;
  return html`<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${fullTitle}</title>
<meta name="description" content="${description}">
<meta name="robots" content="${noindex || config.demoMode ? 'noindex, nofollow' : 'max-image-preview:large, max-snippet:-1'}">
<meta name="theme-color" content="#f4f3ef">
<link rel="canonical" href="${url}">
${alternates.map((a) => html`<link rel="alternate" hreflang="${a.hreflang}" href="${origin + a.path}">
`)}<meta property="og:site_name" content="${BRAND}">
<meta property="og:type" content="${og.type || 'website'}">
<meta property="og:title" content="${shareTitle}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
${imageSize ? html`<meta property="og:image:width" content="${imageSize.w}">
<meta property="og:image:height" content="${imageSize.h}">` : ''}
${imageAlt ? html`<meta property="og:image:alt" content="${imageAlt}">` : ''}
<meta property="og:locale" content="${lang.replace('-', '_')}">${(og.localeAlternates || []).map((l) => html`
<meta property="og:locale:alternate" content="${l.replace('-', '_')}">`)}
${og.publishedTime ? html`<meta property="article:published_time" content="${og.publishedTime}">` : ''}
${og.modifiedTime ? html`<meta property="article:modified_time" content="${og.modifiedTime}">` : ''}
${og.section ? html`<meta property="article:section" content="${og.section}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${shareTitle}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}">
${imageAlt ? html`<meta name="twitter:image:alt" content="${imageAlt}">` : ''}
${standalone ? '' : html`<link rel="alternate" type="application/rss+xml" title="${BRAND}" href="/feed.xml">
`}<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/LibreCaslonDisplay.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/HankenGrotesk.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css${CSS_V ? `?v=${CSS_V}` : ''}">
${ld ? html`<script type="application/ld+json">${jsonLd(ld)}</script>` : ''}
${scripts.map((src) => html`<script src="${src}" defer></script>
`)}</head>
<body class="${bodyClass}">
<a class="skip" href="#main">${skip}</a>
${config.demoMode ? html`<p class="notice notice--demo" role="note"${english}><span class="sq" aria-hidden="true"></span><strong>Preview.</strong> Sample content awaiting editorial review. Nothing here has been published.</p>` : ''}
${banner ? html`<p class="notice notice--preview" role="note"${english}>${banner}</p>` : ''}
${standalone
    ? html`<header class="mh mh--slim">
  <div class="wrap mh__main">
    ${wordmark({ small: true, tag: 'span' })}
  </div>
</header>`
    : slim
    ? html`<header class="mh mh--slim"${english}>
  <div class="wrap mh__main">
    ${wordmark({ small: true })}
  </div>
</header>`
    : html`<header class="mh"${english}>
  <div class="mh__bar"><div class="wrap mh__top">
    ${edition()}
    <nav class="mh__util" aria-label="Utility">
      <a class="ul mh__law" href="/for-lawyers"${here('/for-lawyers')}>For lawyers</a>
      <a class="ul" href="${config.libraryUrl}">Case library<span aria-hidden="true"> ↗</span></a>
      <a class="mh__sub" href="/newsletter"${here('/newsletter')}>Subscribe</a>
    </nav>
  </div></div>
  <div class="wrap mh__main">
    ${wordmark()}
    <nav class="mh__nav" aria-label="Sections">
      ${NAV.map(([href, label]) => html`<a href="${href}"${here(href)}>${label}</a>`)}
    </nav>
  </div>
</header>`}
<main id="main">
${body}
</main>
${standalone
    ? html`<footer class="ft ft--slim ft--alone">
  <div class="wrap ft__grid">
    <div class="ft__brand">
      ${wordmark({ small: true, tag: 'span' })}
    </div>
    ${standalone.links?.length
      ? html`<nav class="ft__col" aria-label="${standalone.label}">
      <p class="ft__h">${standalone.label}</p>
      ${standalone.links.map((l) => html`<a href="${l.href}"${l.lang ? raw(` lang="${l.lang}" hreflang="${l.lang}"`) : ''}${l.current ? raw(' aria-current="page"') : ''}>${l.label}</a>`)}
    </nav>`
      : ''}
  </div>
  <div class="ft__rule"><div class="wrap ft__base">
    <span>&copy; ${new Date().getFullYear()} ${BRAND}</span>
    <span>Kuala Lumpur</span>
  </div></div>
</footer>`
    : slim
    ? html`<footer class="ft ft--slim"${english}>
  <div class="wrap ft__grid">
    <div class="ft__brand">
      ${wordmark({ small: true })}
      <p class="ft__tag">${TAGLINE}</p>
    </div>
    <nav class="ft__col" aria-label="Lawgistics">
      <p class="ft__h">Lawgistics</p>
      <a href="/">Front page</a>
      <a href="/about">About and standards</a>
      <a href="/about#contact">Contact</a>
      <a href="/corrections">Corrections</a>
      <a href="/privacy">Privacy</a>
    </nav>
  </div>
  <div class="ft__rule"><div class="wrap ft__base">
    <span>&copy; ${new Date().getFullYear()} ${BRAND}</span>
    <span>Kuala Lumpur</span>
  </div></div>
</footer>`
    : html`<footer class="ft"${english}>
  <div class="wrap ft__grid">
    <div class="ft__brand">
      ${wordmark({ small: true })}
      <p class="ft__tag">${TAGLINE}</p>
      <p class="ft__note">${STANDING_NOTE} Our explainers are general information for the public. One court decision, on its own facts, does not decide your situation.</p>
    </div>
    <nav class="ft__col" aria-label="Read">
      <p class="ft__h">Read</p>
      <a href="/explained">The Daily Brief</a>
      <a href="/can-they-do-that">Can they do that?</a>
      <a href="/court-edit">The Court Edit</a>
      <a href="${config.libraryUrl}">Case library</a>
      <a href="/feed.xml">RSS</a>
    </nav>
    ${desks.length
      ? html`<nav class="ft__col" aria-label="Desks">
      <p class="ft__h">Desks</p>
      ${desks.map((slug) => html`<a href="/topics/${slug}">${TOPIC_BY_SLUG[slug]?.name || slug}</a>`)}
    </nav>`
      : ''}
    <nav class="ft__col" aria-label="Lawgistics">
      <p class="ft__h">Lawgistics</p>
      <a href="/newsletter">Newsletter</a>
      <a href="/for-lawyers">For lawyers</a>
      <a href="/workshops">Workshops</a>
      <a href="/legal-help">Need legal help?</a>
      ${scamHelp ? html`<a href="${scamLink(scamHelp.path)}"${scamLang === 'en' ? '' : raw(` lang="${HTML_LANG[scamLang]}"`)}>${scamHelp.title.replace(/\.$/, '')}</a>` : ''}
      <a href="/about">About and standards</a>
      <a href="/about#contact">Contact</a>
      <a href="/corrections">Corrections</a>
      <a href="/privacy">Privacy</a>
    </nav>
  </div>
  <div class="ft__rule"><div class="wrap ft__base">
    <span>&copy; ${new Date().getFullYear()} ${BRAND}</span>
    <span>Kuala Lumpur</span>
    <a href="${config.mainSiteUrl}">lawgistics.my</a>
  </div></div>
</footer>`}
</body>
</html>`;
}

export function errorList(problems) {
  if (!problems || !problems.length) return '';
  return html`<div class="alert alert--err" role="alert" tabindex="-1">
    <p><strong>${problems.length === 1 ? 'Please fix this:' : 'Please fix these:'}</strong></p>
    <ul>${problems.map((p) => html`<li>${p}</li>`)}</ul>
  </div>`;
}
