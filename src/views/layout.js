import { html, raw, jsonLd } from '../html.js';
import { config } from '../config.js';
import { fmtWeekday, fmtDate } from '../format.js';
import { editionNumber } from '../repo.js';
import { LIBRARY_EDITION } from '../library.js';

export const SITE_NAME = 'Lawgistics';
export const TAGLINE = 'Malaysian court cases, explained simply.';
export const STANDING_NOTE = 'Not legal advice. Decisions may be under appeal.';
export const QUESTION = 'What happened in court, and why it might matter to you.';
export const PROMISE = 'Selected Malaysian legal developments, explained simply.';
export const NEWSLETTER_NAME = 'The Lawgistics Brief';

/** The wordmark: the name in Libre Caslon Display, a black square, and the country in tracked capitals. */
export function wordmark({ small = false, tag = 'a' } = {}) {
  const inner = html`<span class="wordmark__name">Lawgistics</span><span class="wordmark__sq" aria-hidden="true"></span><span class="wordmark__country">Malaysia</span>`;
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
  return html`<p class="mh__edition">${n ? html`<span class="mh__no">No.&nbsp;${String(n).padStart(3, '0')}</span>` : ''}<time datetime="${today.slice(0, 10)}"><span class="d-long">${fmtWeekday(today)}</span><span class="d-short">${fmtDate(today)}</span></time><span class="mh__city">Kuala Lumpur</span></p>`;
}

/**
 * The Court Edit shows entries from the Malaysian case library, so it appears only on a site of that edition.
 * A site of any other edition, or one whose edition setting is not exactly a known value, never shows it.
 */
export const courtEditOn = () => config.siteEdition === LIBRARY_EDITION;

/** Section links. "The" is dropped on narrow screens so all four fit without scrolling. */
const NAV = [
  ['/explained', html`<span class="nav-the">The </span>Brief`],
  ['/can-they-do-that', 'Can they do that?'],
  ['/court-edit', html`<span class="nav-the">The </span>Court Edit`],
  ['/workshops', 'Workshops'],
];
const navLinks = () => NAV.filter(([href]) => href !== '/court-edit' || courtEditOn());

export function layout({ title, description = `${TAGLINE} ${STANDING_NOTE}`, path = '/', body, og = {}, ld = null, noindex = false, banner = null, bodyClass = '' }) {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} Malaysia: ${TAGLINE}`;
  const url = config.siteUrl + path;
  const image = og.image ? (og.image.startsWith('http') ? og.image : config.siteUrl + og.image) : `${config.siteUrl}/assets/img/og-default.png`;
  const here = (p) => (path === p || path.startsWith(p + '/') ? raw(' aria-current="page"') : '');
  return html`<!doctype html>
<html lang="en-MY">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${fullTitle}</title>
<meta name="description" content="${description}">
${noindex || config.demoMode ? raw('<meta name="robots" content="noindex, nofollow">') : ''}
<meta name="theme-color" content="#f4f3ef">
<link rel="canonical" href="${url}">
<meta property="og:site_name" content="${SITE_NAME} Malaysia">
<meta property="og:type" content="${og.type || 'website'}">
<meta property="og:title" content="${og.title || title || SITE_NAME}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:locale" content="en_MY">
${og.publishedTime ? html`<meta property="article:published_time" content="${og.publishedTime}">` : ''}
${og.modifiedTime ? html`<meta property="article:modified_time" content="${og.modifiedTime}">` : ''}
${og.section ? html`<meta property="article:section" content="${og.section}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${og.title || title || SITE_NAME}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}">
<link rel="alternate" type="application/rss+xml" title="${SITE_NAME} Malaysia" href="/feed.xml">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/LibreCaslonDisplay.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/HankenGrotesk.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css">
${ld ? html`<script type="application/ld+json">${jsonLd(ld)}</script>` : ''}
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Skip to content</a>
${config.demoMode ? html`<p class="notice notice--demo" role="note"><span class="sq" aria-hidden="true"></span><strong>Preview.</strong> Sample content awaiting editorial review. Nothing here has been published.</p>` : ''}
${banner ? html`<p class="notice notice--preview" role="note">${banner}</p>` : ''}
<header class="mh">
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
      ${navLinks().map(([href, label]) => html`<a href="${href}"${here(href)}>${label}</a>`)}
    </nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="ft">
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
      ${courtEditOn() ? html`<a href="/court-edit">The Court Edit</a>` : ''}
      <a href="${config.libraryUrl}">Case library</a>
      <a href="/feed.xml">RSS</a>
    </nav>
    <nav class="ft__col" aria-label="Lawgistics">
      <p class="ft__h">Lawgistics</p>
      <a href="/newsletter">Newsletter</a>
      <a href="/for-lawyers">For lawyers</a>
      <a href="/workshops">Workshops</a>
      <a href="/legal-help">Need legal help?</a>
      <a href="/about">About and standards</a>
      <a href="/corrections">Corrections</a>
      <a href="/privacy">Privacy</a>
    </nav>
  </div>
  <div class="ft__rule"><div class="wrap ft__base">
    <span>&copy; ${new Date().getFullYear()} Lawgistics</span>
    <span>Kuala Lumpur</span>
    <a href="${config.mainSiteUrl}">lawgistics.my</a>
  </div></div>
</footer>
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
