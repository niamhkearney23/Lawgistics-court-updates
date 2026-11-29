import { html, raw, jsonLd } from '../html.js';
import { config } from '../config.js';
import { TOPIC_BY_SLUG } from '../constants.js';
import { fmtWeekday, fmtDate } from '../format.js';

export const SITE_NAME = 'Lawgistics';
export const TAGLINE = 'Malaysian court cases, explained simply.';
export const STANDING_NOTE = 'Not legal advice. Decisions may be under appeal.';
export const QUESTION = 'What happened in court, and why it might matter to you.';
export const PROMISE = 'Selected Malaysian legal developments, explained simply.';

/**
 * Page shell. The markup and class names follow the house system used on lawgistics.my
 * (brand with the periwinkle dot, ruled sub-navigation, dark footer) so the two sites read as one.
 */
export function layout({ title, description = `${TAGLINE} ${STANDING_NOTE}`, path = '/', body, topics = [], og = {}, ld = null, noindex = false, banner = null, bodyClass = '' }) {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME}: ${TAGLINE}`;
  const url = config.siteUrl + path;
  const image = og.image ? (og.image.startsWith('http') ? og.image : config.siteUrl + og.image) : `${config.siteUrl}/assets/img/og-default.png`;
  const navTopics = topics.map((slug) => TOPIC_BY_SLUG[slug]).filter(Boolean);
  const here = (p) => (p === '/' ? path === '/' : path === p || path.startsWith(p + '/')) ? raw(' aria-current="page"') : '';
  return html`<!doctype html>
<html lang="en-MY">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${fullTitle}</title>
<meta name="description" content="${description}">
${noindex || config.demoMode ? raw('<meta name="robots" content="noindex, nofollow">') : ''}
<meta name="theme-color" content="#f4f0e6">
<link rel="canonical" href="${url}">
<meta property="og:site_name" content="${SITE_NAME}">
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
<link rel="alternate" type="application/rss+xml" title="${SITE_NAME}: court updates, explained" href="/feed.xml">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/Newsreader.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css">
${ld ? html`<script type="application/ld+json">${jsonLd(ld)}</script>` : ''}
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Skip to content</a>
${config.demoMode ? html`<p class="notice notice--demo" role="note"><strong>Preview.</strong> Sample content awaiting editorial review. Nothing here has been published.</p>` : ''}
${banner ? html`<p class="notice notice--preview" role="note">${banner}</p>` : ''}
<header class="lg-header">
  <div class="lg-wrap lg-bar">
    <a class="lg-brand" href="/" aria-label="${SITE_NAME} home">Lawgistics<span class="lg-dot"></span></a>
    <nav class="lg-nav" aria-label="Main">
      <a href="${config.libraryUrl}">Case library</a>
      <a href="/newsletter"${here('/newsletter')}>Newsletter</a>
    </nav>
  </div>
  <div class="lg-sub">
    <nav class="lg-wrap lg-tabs" aria-label="Sections">
      <span class="lg-label">Explained</span>
      <a href="/"${here('/')}>Latest</a>
      <a href="/explained"${here('/explained')}>Court updates</a>
      <a href="/can-they-do-that"${here('/can-they-do-that')}>Can they do that?</a>
      ${navTopics.map((t) => html`<a href="/topics/${t.slug}"${here('/topics/' + t.slug)}>${t.name}</a>`)}
      <a href="/workshops"${here('/workshops')}>Workshops</a>
    </nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="lg-footer">
  <div class="lg-wrap">
    <a class="lg-brand" href="/">Lawgistics<span class="lg-dot"></span></a>
    <p class="lg-tagline">${TAGLINE}</p>
    <p class="lg-note">${STANDING_NOTE} These explainers are general information for the public. One court decision, on its own facts, does not decide your situation. For plain-language summaries of the decisions themselves, <a href="${config.libraryUrl}">search the case library</a>.</p>
    <nav class="lg-links" aria-label="More">
      <a href="/explained">Court updates</a>
      <a href="/can-they-do-that">Can they do that?</a>
      ${navTopics.map((t) => html`<a href="/topics/${t.slug}">${t.name}</a>`)}
      <a href="/newsletter">Newsletter</a>
      <a href="/workshops">Workshops</a>
      <a href="/legal-help">Need legal help?</a>
      <a href="/about">About and standards</a>
      <a href="/corrections">Corrections</a>
      <a href="/feed.xml">RSS feed</a>
    </nav>
    <div class="lg-footer-bottom">
      <span>&copy; ${new Date().getFullYear()} Lawgistics</span>
      <span><a href="/privacy">Privacy</a> &nbsp;&middot;&nbsp; <a href="${config.mainSiteUrl}">lawgistics.my</a></span>
    </div>
  </div>
</footer>
</body>
</html>`;
}

/** The small-caps dateline strip from the lawgistics.my front page. */
export function dateline(left = 'Court updates, explained', middle = 'Kuala Lumpur') {
  const today = new Date().toISOString();
  return html`<p class="front__mast"><span>${left}</span><span>${middle}</span><span><time datetime="${today.slice(0, 10)}"><span class="d-full">${fmtWeekday(today)}</span><span class="d-short">${fmtDate(today)}</span></time></span></p>`;
}

export function errorList(problems) {
  if (!problems || !problems.length) return '';
  return html`<div class="form-status is-err" role="alert" tabindex="-1">
    <p><strong>${problems.length === 1 ? 'Please fix this:' : 'Please fix these:'}</strong></p>
    <ul>${problems.map((p) => html`<li>${p}</li>`)}</ul>
  </div>`;
}
