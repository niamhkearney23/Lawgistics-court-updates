import { html, raw, jsonLd } from '../html.js';
import { config } from '../config.js';
import { TOPIC_BY_SLUG } from '../constants.js';
import { fmtWeekday } from '../format.js';

export const SITE_NAME = 'Lawgistics Malaysia';
export const TAGLINE = 'Malaysian court cases, explained simply.';
export const STANDING_NOTE = 'Not legal advice. Decisions may be under appeal.';
export const QUESTION = 'What happened in court, and why it might matter to you.';
export const PROMISE = 'Selected Malaysian legal developments, explained simply.';

export function layout({ title, description = TAGLINE, path = '/', body, topics = [], og = {}, ld = null, noindex = false, banner = null, bodyClass = '' }) {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME}: ${TAGLINE}`;
  const url = config.siteUrl + path;
  const image = og.image ? (og.image.startsWith('http') ? og.image : config.siteUrl + og.image) : `${config.siteUrl}/assets/img/og-default.png`;
  const navTopics = topics.map((slug) => TOPIC_BY_SLUG[slug]).filter(Boolean);
  const here = (p) => (path === p || path.startsWith(p + '/') ? raw(' aria-current="page"') : '');
  return html`<!doctype html>
<html lang="en-MY">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${fullTitle}</title>
<meta name="description" content="${description}">
${noindex || config.demoMode ? raw('<meta name="robots" content="noindex, nofollow">') : ''}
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
<link rel="alternate" type="application/rss+xml" title="${SITE_NAME}" href="/feed.xml">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/gloock-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css">
${ld ? html`<script type="application/ld+json">${jsonLd(ld)}</script>` : ''}
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Skip to content</a>
${config.demoMode ? html`<p class="notice notice--demo" role="note"><strong>Preview mode.</strong> Sample content awaiting editorial review. Nothing here has been published.</p>` : ''}
${banner ? html`<p class="notice notice--preview" role="note">${banner}</p>` : ''}
<header class="mast">
  <div class="wrap">
    <p class="mast__date">${fmtWeekday(new Date().toISOString())}</p>
    <a class="mast__brand" href="/" aria-label="${SITE_NAME} home"><span class="mast__name">Lawgistics</span><span class="mast__country">Malaysia</span></a>
    <p class="mast__tag">${TAGLINE}</p>
  </div>
  <nav class="nav" aria-label="Sections">
    <div class="wrap nav__inner">
      <ul class="nav__list">
        <li><a href="/court-updates"${here('/court-updates')}>Court updates</a></li>
        <li><a href="/can-they-do-that"${here('/can-they-do-that')}>Can they do that?</a></li>
        ${navTopics.map((t) => html`<li class="nav__topic"><a href="/topics/${t.slug}"${here('/topics/' + t.slug)}>${t.name}</a></li>`)}
        <li><a href="/workshops"${here('/workshops')}>Workshops</a></li>
      </ul>
      <a class="nav__cta" href="/newsletter"${here('/newsletter')}>Newsletter</a>
    </div>
  </nav>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="wrap foot__grid">
    <div class="foot__about">
      <p class="foot__brand">Lawgistics <span>Malaysia</span></p>
      <p>${TAGLINE}</p>
      <p class="foot__small">${STANDING_NOTE} We publish general information about the law in Malaysia, and one court decision on its own facts does not decide your situation.</p>
    </div>
    <nav aria-label="Read">
      <h2 class="foot__h">Read</h2>
      <ul>
        <li><a href="/court-updates">Court updates</a></li>
        <li><a href="/can-they-do-that">Can they do that?</a></li>
        ${navTopics.map((t) => html`<li><a href="/topics/${t.slug}">${t.name}</a></li>`)}
        <li><a href="/feed.xml">RSS feed</a></li>
      </ul>
    </nav>
    <nav aria-label="More">
      <h2 class="foot__h">More</h2>
      <ul>
        <li><a href="/newsletter">Newsletter</a></li>
        <li><a href="/workshops">Workshops</a></li>
        <li><a href="/legal-help">Need legal help?</a></li>
        <li><a href="/about">About and standards</a></li>
        <li><a href="/corrections">Corrections</a></li>
        <li><a href="/privacy">Privacy</a></li>
      </ul>
    </nav>
  </div>
</footer>
</body>
</html>`;
}

export function errorList(problems) {
  if (!problems || !problems.length) return '';
  return html`<div class="form-errors" role="alert" tabindex="-1">
    <p><strong>${problems.length === 1 ? 'Please fix this:' : 'Please fix these:'}</strong></p>
    <ul>${problems.map((p) => html`<li>${p}</li>`)}</ul>
  </div>`;
}
