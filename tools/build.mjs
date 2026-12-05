#!/usr/bin/env node
/* ==========================================================================
   Malaysian Law News: the build step. One script, run by Netlify on every
   deploy (netlify.toml: command = "node tools/build.mjs").

   It reads assets/data/court-updates.js, the SAME file the news list reads,
   and writes:
     case/<suit-number-slug>.html   one page per published case
     case/index.html                "every decision", a plain list of links
     sitemap.xml                    the public pages and every case page
     llms.txt                       for AI systems, with every case page linked

   Because the pages come from the same records as the list, a page can never
   disagree with it. Nothing generated here is committed (see .gitignore).

   No dependencies: Node 18 or later.

     node tools/build.mjs                 build into the repository folder
     node tools/build.mjs --out <dir>     build into another folder
     node tools/build.mjs --check         validate the data only, write nothing

   The build FAILS (and Netlify keeps serving the previous deploy) when:
     - a record has an identity number in any field (NRIC, passport),
     - two records would share one page address,
     - a question or answer breaks its rules (assets/js/case-lib.js),
     - a question or answer has no reviewer,
     - a judgment link is not an https link on kehakiman.gov.my.
   ========================================================================== */

import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);
export const Lib = require('../assets/js/case-lib.js');
export const SAFETY = JSON.parse(readFileSync(path.join(HERE, 'safety-patterns.json'), 'utf8'));

const SITE = Lib.SITE;
const NEWS_URL = SITE + '/court-updates.html';

// Pages that are in the folder but are not for search engines or AI systems:
// account pages, tools and a template. Everything else is read from its own
// <link rel="canonical"> and robots tags, so this list stays short.
const NOT_FOR_INDEXING = {
  '404.html': 'the error page',
  'login.html': 'the sign-in page',
  'article.html': 'a template that is filled in by script',
  'create.html': 'a tool, not a page to be found',
};

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23f4f1ea'/%3E%3Ctext x='27' y='44' font-family='Georgia,serif' font-weight='700' font-size='38' fill='%231a1f28' text-anchor='middle'%3EL%3C/text%3E%3Ccircle cx='47' cy='41' r='5' fill='%232d4a75'/%3E%3C/svg%3E";

export const LABEL_DRAFT = 'AI-drafted, pending lawyer verification';
export const DISCLAIMER = 'General information only, not legal advice.';

/* ------------------------------------------------------------------ data -- */

export function loadData(file) {
  const ctx = {};
  vm.runInNewContext(readFileSync(file, 'utf8'), ctx, { filename: file, timeout: 5000 });
  if (!ctx.CU_DATA || !Array.isArray(ctx.CU_DATA.cases)) throw new Error(`${file} does not define CU_DATA.cases`);
  return ctx.CU_DATA;
}

function eachString(value, visit, keyPath = '') {
  if (typeof value === 'string') visit(value, keyPath);
  else if (Array.isArray(value)) value.forEach((v, i) => eachString(v, visit, `${keyPath}[${i}]`));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) eachString(v, visit, keyPath ? `${keyPath}.${k}` : k);
}

function compile(entry) {
  return new RegExp(entry.re, (entry.flags || '') + 'g');
}

/** Every identity-number match in a string: [{id, text}]. */
export function identityHits(text) {
  const hits = [];
  for (const entry of SAFETY.identity) {
    for (const m of String(text).matchAll(compile(entry))) hits.push({ id: entry.id, text: m[0] });
  }
  return hits;
}

/**
 * Checks the records. Returns { errors, warnings }, each a list of strings that
 * name the case. Errors stop the build; warnings are printed.
 */
export function validateCases(cases) {
  const errors = [];
  const warnings = [];
  const seen = new Map();

  cases.forEach((c, i) => {
    const where = c && c.suit ? c.suit : `record ${i + 1}`;
    if (!c || typeof c !== 'object') return errors.push(`${where}: not an object`);
    if (!c.suit || typeof c.suit !== 'string') return errors.push(`${where}: has no case number (suit)`);
    if (!c.title || typeof c.title !== 'string') errors.push(`${where}: has no title`);

    const s = Lib.slug(c.suit);
    if (!s) errors.push(`${where}: the case number "${c.suit}" gives an empty page address`);
    else if (seen.has(s)) errors.push(`${where}: gives the same page address (/case/${s}) as ${seen.get(s)}`);
    else seen.set(s, c.suit);

    if (c.date && !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) warnings.push(`${where}: date "${c.date}" is not YYYY-MM-DD, so the page shows dateRaw`);
    if (!c.court) warnings.push(`${where}: has no court`);
    if (!c.summary) warnings.push(`${where}: has no summary`);

    eachString(c, (text, key) => {
      for (const hit of identityHits(text)) errors.push(`${where}: ${key} contains what looks like an identity number (${hit.id}: "${hit.text}"). Remove it from the data.`);
    });

    if (c.reviewedBy != null && (typeof c.reviewedBy !== 'string' || !c.reviewedBy.trim())) errors.push(`${where}: reviewedBy must be a name or be left out`);

    const hasQA = !!(String(c.question || '').trim() || String(c.answer || '').trim());
    if (hasQA) {
      for (const p of Lib.validateQA(c.question, c.answer)) errors.push(`${where}: ${p}`);
      if (!String(c.reviewedBy || '').trim() && !String(c.qaReviewedBy || '').trim()) {
        errors.push(`${where}: has a question and answer but no reviewer (reviewedBy or qaReviewedBy). AI-drafted text must not go live unreviewed.`);
      }
      const judge = Lib.singleJudge(c.coram);
      if (judge && Lib.fold(`${c.question} ${c.answer}`).includes(Lib.fold(judge.name))) warnings.push(`${where}: the question or answer names the judge; refer to people by role`);
    }

    if (c.judgmentUrl) {
      const raw = String(c.judgmentUrl).trim();
      let u;
      try { u = new URL(raw); } catch { u = null; }
      if (!u || /\s/.test(raw) || u.username || u.password || u.protocol !== 'https:' || !/(^|\.)kehakiman\.gov\.my$/i.test(u.hostname)) errors.push(`${where}: judgmentUrl must be one https link on kehakiman.gov.my, with no spaces and no sign-in details`);
    }
  });

  return { errors, warnings };
}

/* ------------------------------------------------------------ small text -- */

const esc = Lib.esc;

function plain(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

function clip(s, max) {
  s = plain(s);
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,;:.\s]+$/, '') + '\u2026';
}

export function whenText(c) { return Lib.longDate(c.date) || plain(c.dateRaw); }

export function descriptionFor(c) {
  return clip(c.answer || c.outcome || c.keyPoint || c.summary || `${c.title}, ${c.suit}.`, 158);
}

function reviewer(c) { return String(c.reviewedBy || '').trim(); }

/* ----------------------------------------------------------- structured -- */

/** JSON for a <script type="application/ld+json">: nothing in it can close the tag. */
export function jsonLdScript(obj) {
  const json = JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `<script type="application/ld+json">${json}</script>`;
}

export function breadcrumbJsonLd(c) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Malaysian Law News', item: NEWS_URL },
      { '@type': 'ListItem', position: 3, name: plain(c.title), item: Lib.caseUrl(c) },
    ],
  };
}

/**
 * A ScholarlyArticle about the judgment. The facts of the judgment (case number,
 * court, date and, only when the record names exactly one, the judge) sit on the
 * judgment it is about; the link to the judgment is the article's citation.
 */
export function articleJsonLd(c) {
  const url = Lib.caseUrl(c);
  const link = Lib.judgmentUrl(c);
  const about = {
    '@type': 'CreativeWork',
    name: `${plain(c.title)} (${plain(c.suit)})`,
    identifier: plain(c.suit),
    url: link,
  };
  if (c.date && /^\d{4}-\d{2}-\d{2}$/.test(c.date)) about.datePublished = c.date;
  if (plain(c.court)) about.publisher = { '@type': 'Organization', name: plain(c.court) };
  const judge = Lib.singleJudge(c.coram);
  if (judge) about.author = Object.assign({ '@type': 'Person', name: judge.name }, judge.rank ? { jobTitle: judge.rank } : {});

  const article = {
    '@context': 'https://schema.org',
    '@type': 'ScholarlyArticle',
    '@id': url + '#article',
    headline: clip(c.title, 110),
    name: plain(c.title),
    description: descriptionFor(c),
    url,
    mainEntityOfPage: url,
    inLanguage: 'en',
    identifier: plain(c.suit),
    isAccessibleForFree: true,
    author: { '@type': 'Organization', name: 'Lawgistics', url: SITE },
    publisher: { '@type': 'Organization', name: 'Lawgistics', url: SITE },
    about,
    citation: { '@type': 'CreativeWork', name: `${plain(c.title)} (${plain(c.suit)})`, url: link },
  };
  if (plain(c.category)) article.articleSection = plain(c.category);
  return article;
}

export function faqJsonLd(c) {
  const q = plain(c.question), a = plain(c.answer);
  if (!q || !a) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [{ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }],
  };
}

export function caseStructuredData(c) {
  return [breadcrumbJsonLd(c), articleJsonLd(c), faqJsonLd(c)].filter(Boolean);
}

/* ------------------------------------------------------------------ pages -- */

function head({ title, description, canonical, type, ld }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base href="/">
<title>${esc(title)}</title>
<link rel="icon" href="${FAVICON}">
<meta name="theme-color" content="#f4f1ea">
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Lawgistics">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="twitter:card" content="summary">
<link rel="canonical" href="${esc(canonical)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400..700;1,400..600&family=Inter:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="assets/css/site.css">
<link rel="stylesheet" href="assets/css/case.css">
${ld.map(jsonLdScript).join('\n')}
</head>
<body>

<header data-header></header>
`;
}

const TAIL = `
<footer data-footer></footer>

<script src="assets/js/config.js"></script>
<script src="assets/js/data.js"></script>
<script src="assets/js/store.js"></script>
<script src="assets/js/site.js"></script>
</body>
</html>
`;

function crumbs(items) {
  return `<nav class="cp-crumbs" aria-label="Breadcrumb"><ol>${items
    .map((it, i) => (i === items.length - 1 ? `<li aria-current="page">${esc(it.name)}</li>` : `<li><a href="${esc(it.href)}">${esc(it.name)}</a></li>`))
    .join('')}</ol></nav>`;
}

function statusLabel(c) {
  const who = reviewer(c);
  return who
    ? `<p class="cp-label cp-label--reviewed">Reviewed by ${esc(who)}</p>`
    : `<p class="cp-label cp-label--draft">${LABEL_DRAFT}</p>`;
}

function inShort(c) {
  const hasQA = !!(plain(c.question) && plain(c.answer));
  const judge = plain(c.coram);
  const many = Lib.isBench(judge);
  const facts = [];
  if (plain(c.court)) facts.push(['Court', esc(plain(c.court))]);
  if (judge) facts.push([many ? 'Judges' : 'Judge', esc(judge.replace(/\s*;\s*/g, '; '))]);
  const when = whenText(c);
  if (when) facts.push(['Date', c.date && /^\d{4}-\d{2}-\d{2}$/.test(c.date) ? `<time datetime="${esc(c.date)}">${esc(when)}</time>` : esc(when)]);

  let body = '';
  if (hasQA) {
    body += `<p class="cp-q">${esc(plain(c.question))}</p><p class="cp-a">${esc(plain(c.answer))}</p>`;
    const qa = String(c.qaReviewedBy || '').trim();
    if (qa) body += `<p class="cp-qa-note">Question and answer checked by ${esc(qa)}.</p>`;
  } else if (plain(c.outcome)) {
    body += `<p class="cp-a"><span class="cp-a-label">Outcome</span>${esc(plain(c.outcome))}</p>`;
  }
  return `<section class="cp-short" aria-labelledby="cp-short-h"><h2 id="cp-short-h">In short</h2>${body}${
    facts.length ? `<dl class="cp-facts">${facts.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>` : ''
  }</section>`;
}

function textSection(heading, text, cls) {
  const t = plain(text);
  if (!t) return '';
  return `<section class="cp-sec"><h2>${esc(heading)}</h2><p${cls ? ` class="${cls}"` : ''}>${esc(t)}</p></section>`;
}

function relatedBlock(list) {
  if (!list.length) return '';
  const items = list
    .map((r) => {
      const meta = [plain(r.court), whenText(r), plain(r.category)].filter(Boolean).join(' \u00b7 ');
      return `<li><a class="cp-rel" href="${esc(Lib.casePath(r))}"><b>${esc(plain(r.title))}</b><span>${esc(plain(r.suit))}</span><span>${esc(meta)}</span></a></li>`;
    })
    .join('');
  return `<section class="cp-related" aria-labelledby="cp-rel-h"><h2 id="cp-rel-h">Related decisions</h2><ul>${items}</ul></section>`;
}

export function renderCasePage(c, cases) {
  const url = Lib.caseUrl(c);
  const title = `${plain(c.title)} (${plain(c.suit)}), Malaysian Law News, Lawgistics`;
  const link = Lib.judgmentUrl(c);
  const own = Lib.hasOwnJudgmentUrl(c);
  const eyebrow = plain(c.category) ? `<p class="eyebrow">${esc(plain(c.category))}</p>` : '';

  const html =
    head({ title, description: descriptionFor(c), canonical: url, type: 'article', ld: caseStructuredData(c) }) +
    `
<main>
  <div class="cp"><div class="cp-wrap">
    ${crumbs([{ name: 'Home', href: '/' }, { name: 'Malaysian Law News', href: '/court-updates.html' }, { name: plain(c.title) }])}
    <article>
      <header class="cp-head">
        ${eyebrow}
        <h1>${esc(plain(c.title))}</h1>
        <p class="cp-ref">Case number <b>${esc(plain(c.suit))}</b></p>
        ${statusLabel(c)}
      </header>
      ${inShort(c)}
      ${textSection('Summary', c.summary)}
      ${textSection('Key point', c.keyPoint, 'cp-kp')}
      ${textSection('In plain English', c.plain)}
      <section class="cp-source" aria-labelledby="cp-src-h">
        <h2 id="cp-src-h">The judgment</h2>
        <p><a href="${esc(link)}" target="_blank" rel="noopener">${own ? 'Read the judgment on eJudgment' : 'Find the judgment on eJudgment'}</a>${
          own ? '' : `. The portal is a search page: paste the case number <b>${esc(plain(c.suit))}</b> to open it.`
        } Always read the judgment itself before relying on any summary.</p>
      </section>
      ${relatedBlock(Lib.related(cases, c, 3))}
      <p class="cp-back"><a class="link-arrow" href="/court-updates.html?q=${encodeURIComponent(plain(c.suit))}">Back to Malaysian Law News</a></p>
      <p class="cp-disclaimer"><b>${DISCLAIMER}</b> ${reviewer(c) ? 'A lawyer has reviewed this note, but it is a summary and can be wrong or out of date.' : 'This note was drafted by AI and has not yet been checked by a lawyer.'} NRIC and other identity numbers are omitted.</p>
    </article>
  </div></div>
</main>
` +
    TAIL;
  return html;
}

export function renderIndexPage(cases) {
  const url = SITE + '/case/';
  const sorted = [...cases].sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.suit.localeCompare(b.suit));
  const items = sorted
    .map((c) => {
      const meta = [plain(c.court), whenText(c), plain(c.category)].filter(Boolean).join(' \u00b7 ');
      return `<li><a href="${esc(Lib.casePath(c))}"><b>${esc(plain(c.title))}</b><span>${esc(plain(c.suit))}</span><span>${esc(meta)}</span></a></li>`;
    })
    .join('\n');
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: 'Malaysian Law News', item: NEWS_URL },
        { '@type': 'ListItem', position: 3, name: 'Every decision', item: url },
      ],
    },
  ];
  return (
    head({
      title: 'Malaysian Law News: every decision, Lawgistics',
      description: `Every decision in Malaysian Law News (${cases.length} so far), each with its own page: plain-language notes on Malaysian court judgments, searchable by party, court, judge or case number.`,
      canonical: url,
      type: 'website',
      ld,
    }) +
    `
<main>
  <div class="cp"><div class="cp-wrap">
    ${crumbs([{ name: 'Home', href: '/' }, { name: 'Malaysian Law News', href: '/court-updates.html' }, { name: 'Every decision' }])}
    <header class="cp-head">
      <p class="eyebrow">Malaysian Law News</p>
      <h1>Every decision</h1>
      <p class="cp-ref">${cases.length} decisions, newest first. To search them, use <a href="/court-updates.html">Malaysian Law News</a>.</p>
    </header>
    <ul class="cp-index">
${items}
    </ul>
    <p class="cp-disclaimer"><b>${DISCLAIMER}</b> Notes marked "${LABEL_DRAFT}" have not been checked by a lawyer. Always read the judgment itself before relying on any summary.</p>
  </div></div>
</main>
` +
    TAIL
  );
}

/* ------------------------------------------- the rest of the site's pages -- */

function parseRobotsDisallow(root) {
  const file = path.join(root, 'robots.txt');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((l) => /^\s*Disallow:\s*(\S+)/i.exec(l))
    .filter(Boolean)
    .map((m) => m[1]);
}

/** The site's own pages that belong in the sitemap and llms.txt, read from the files. */
export function staticPages(root) {
  const disallow = parseRobotsDisallow(root);
  const pages = [];
  for (const name of readdirSync(root).filter((f) => f.endsWith('.html')).sort()) {
    if (NOT_FOR_INDEXING[name]) continue;
    if (disallow.some((d) => ('/' + name).startsWith(d))) continue;
    const html = readFileSync(path.join(root, name), 'utf8');
    if (/<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(html)) continue;
    const canonical = /<link rel="canonical" href="([^"]+)"/i.exec(html);
    if (!canonical) continue;
    const title = /<title>([^<]*)<\/title>/i.exec(html);
    const description = /<meta name="description" content="([^"]*)"/i.exec(html);
    pages.push({
      file: name,
      url: canonical[1],
      title: plain(unescapeHtml(title ? title[1] : name)).replace(/,\s*Lawgistics$/, ''),
      description: description ? plain(unescapeHtml(description[1])) : '',
    });
  }
  return pages;
}

function unescapeHtml(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export function renderSitemap(statics, cases) {
  const urls = [...statics.map((p) => p.url), SITE + '/case/', ...cases.map((c) => Lib.caseUrl(c))];
  const unique = [...new Set(urls)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${unique.map((u) => `  <url><loc>${xml(u)}</loc></url>`).join('\n')}
</urlset>
`;
}

export function renderLlms(statics, cases) {
  const main = statics
    .filter((p) => p.file !== 'court-updates.html')
    .map((p) => `- [${p.title}](${p.url})${p.description ? ': ' + clip(p.description, 200) : ''}`)
    .join('\n');
  const decisions = [...cases]
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.suit.localeCompare(b.suit))
    .map((c) => {
      const lead = [plain(c.court), whenText(c)].filter(Boolean).join(', ');
      const note = c.question && c.answer ? `${plain(c.question)} ${plain(c.answer)}` : plain(c.outcome);
      return `- [${plain(c.title)} (${plain(c.suit)})](${Lib.caseUrl(c)}): ${clip([lead, note].filter(Boolean).join('. '), 320)}`;
    })
    .join('\n');
  const reviewed = cases.filter((c) => reviewer(c)).length;
  return `# Lawgistics

> Lawgistics is a Malaysian legal platform: lawyer-drafted legal document templates for Malaysian businesses, a way to find a Malaysian-admitted lawyer, and Malaysian Law News, plain-language notes on new Malaysian court decisions. Lawgistics is not a law firm. ${DISCLAIMER}

How to use this site's decision notes: each note is a summary of one judgment, written for a business reader. A note is marked "${LABEL_DRAFT}" until a lawyer has checked it, and "Reviewed by <name>" afterwards (${reviewed} of ${cases.length} so far). A summary can be wrong or out of date, so read the judgment itself, which each page links, before relying on any of it. Notes omit NRIC and other identity numbers.

## Main pages

${main}

## Malaysian Law News: every decision

The list and search are at ${NEWS_URL}. Every decision has its own page, linked below, and there is a plain list at ${SITE}/case/.

${decisions}

## Optional

- [Sitemap](${SITE}/sitemap.xml)
`;
}

/* ------------------------------------------------------------------ build -- */

export function build({ root = ROOT, out = ROOT, dataFile, check = false, log = console.log } = {}) {
  const file = dataFile || path.join(root, 'assets', 'data', 'court-updates.js');
  const data = loadData(file);
  const cases = data.cases;
  const { errors, warnings } = validateCases(cases);
  for (const w of warnings) log(`  warning: ${w}`);
  if (errors.length) {
    for (const e of errors) log(`  ERROR: ${e}`);
    const err = new Error(`${errors.length} problem(s) in ${path.relative(root, file)}; nothing was written.`);
    err.problems = errors;
    throw err;
  }
  const pub = cases.filter(Lib.isPublic);
  const withheld = cases.length - pub.length;
  if (check) {
    log(`  ${cases.length} records checked, ${warnings.length} warning(s), no errors.`);
    return { cases: pub.length, written: 0 };
  }

  const dir = path.join(out, 'case');
  mkdirSync(dir, { recursive: true });
  // Only ever remove what this script wrote: .html files in case/.
  for (const f of readdirSync(dir)) if (f.endsWith('.html')) rmSync(path.join(dir, f));

  let written = 0;
  for (const c of pub) {
    writeFileSync(path.join(dir, Lib.slug(c.suit) + '.html'), renderCasePage(c, pub));
    written++;
  }
  writeFileSync(path.join(dir, 'index.html'), renderIndexPage(pub));
  const statics = staticPages(root);
  writeFileSync(path.join(out, 'sitemap.xml'), renderSitemap(statics, pub));
  writeFileSync(path.join(out, 'llms.txt'), renderLlms(statics, pub));

  log(`  ${written} case pages, case/index.html, sitemap.xml (${statics.length + 1 + written} urls) and llms.txt written to ${out === root ? 'the repository folder' : out}`);
  if (withheld) log(`  ${withheld} withheld record(s) left off the pages, list, sitemap and llms.txt (the data file still serves them)`);
  const unreviewed = pub.filter((c) => !reviewer(c)).length;
  log(`  ${pub.length - unreviewed} reviewed, ${unreviewed} marked "${LABEL_DRAFT}"`);
  return { cases: pub.length, written: written + 1 };
}

function main() {
  const argv = process.argv.slice(2);
  const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  try {
    build({ out: opt('--out') ? path.resolve(opt('--out')) : ROOT, dataFile: opt('--data') ? path.resolve(opt('--data')) : undefined, check: argv.includes('--check') });
  } catch (e) {
    console.error(`\nBuild failed: ${e.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
