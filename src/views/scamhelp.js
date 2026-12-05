import { html, raw } from '../html.js';
import { renderText } from '../markdown.js';
import { config } from '../config.js';
import { dayIn } from '../analytics.js';
import { fmtDateTime } from '../format.js';
import { RECHECK_DAYS } from '../workflow.js';
import { PAGES, HTML_LANG, LANG_NAME, REVIEW_NOTES, REFERENCE_LANG, pageSources, shareCard, cardPath, origin, linkTo } from '../scamhelp.js';
import { layout } from './layout.js';
import { webPage, row } from './public.js';
import { adminLayout, csrfField } from './admin.js';

const prose = (body) => html`<div class="prose">${body}</div>`;
/** The page's headline without its full stop, for use as the name of a link. */
const nameOf = (page) => page.title.replace(/\.$/, '');
/** A date in the page's own language: "5 December 2026" or "5 Disember 2026". */
const dateIn = (lang, iso) => new Intl.DateTimeFormat(lang === 'ms' ? 'ms-MY' : 'en-GB', { timeZone: config.timezone, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

/**
 * The addresses the pages reach each other by. The public ones are part of the page text. Inside the workspace
 * preview the same links open the previews, so a draft can be read from end to end before anyone signs it off.
 */
const PUBLIC = { page: (l) => PAGES[l].path, about: (l) => PAGES[l].site.path };
const PREVIEW = { page: (l) => `/admin/scam-help/preview/${l}`, about: (l) => `/admin/scam-help/preview/${l}/about` };

/** The page's own words as HTML. They link to the about-and-privacy page by its public address; in a preview the link opens that page's preview. */
function words(lang, preview) {
  const from = `href="${PUBLIC.about(lang)}`;
  const to = `href="${PREVIEW.about(lang)}`;
  return (src) => {
    const out = renderText(src);
    return raw(preview ? out.replaceAll(from, to) : out);
  };
}

/** Who checked the text and when, in the page's language. Before sign-off it says plainly that nobody has. */
function checkedLine(page, lang, signoff) {
  if (!signoff) return html`${page.ui.draft}`;
  return html`${page.ui.checkedBy} ${signoff.signed_by}${signoff.signed_role ? `, ${signoff.signed_role}` : ''}. ${page.ui.lastChecked}: <time datetime="${dayIn(config.timezone, new Date(signoff.created_at))}">${dateIn(lang, signoff.created_at)}</time>.${lang === 'ms' && signoff.language_checked_by ? ` ${page.ui.languageCheckedBy} ${signoff.language_checked_by}.` : ''}`;
}

/** The promise the page makes and who checked it. It is on every one of these pages. */
function pledge(page, lang, signoff) {
  return html`<div class="pledge"><div class="wrap pledge__in">
    <p class="pledge__p"><span class="sq sq--ink" aria-hidden="true"></span>${page.pledge}</p>
    <p class="pledge__check">${checkedLine(page, lang, signoff)}</p>
  </div></div>`;
}

function helps(places, page) {
  return html`<ul class="helps">${places.map((p) => html`<li>
    <b class="helps__name">${p.name}</b>
    <span class="helps__what">${p.what}</span>
    ${p.phone || p.link
      ? html`<span class="helps__act">${p.phone ? html`<a href="tel:${p.phone.tel}">${page.call.verb} ${p.phone.text}</a>` : ''}${p.link ? html`<a href="${p.link.url}" rel="noopener">${p.link.text}</a>` : ''}</span>`
      : ''}
  </li>`)}</ul>`;
}

/**
 * What every one of these pages hands the layout: its language, the plain masthead, and where the pages live.
 * When they have an address of their own, nothing of the publication can be opened from them: the footer lists
 * these pages and no others, in words that are part of the signed text. `langs` are the languages a reader can open.
 */
function frame({ lang, langs, preview, current, open = false }) {
  const page = PAGES[lang];
  const to = preview ? PREVIEW : PUBLIC;
  return {
    lang: HTML_LANG[lang],
    skip: page.ui.skip,
    slim: true,
    origin: origin(),
    banner: preview,
    // Shared links show the headline and the number, not the publication's general card.
    og: {
      ...(shareCard(lang) ? { image: cardPath(lang), imageAlt: `${page.title} ${page.call.verb} ${page.call.number.text}, ${page.call.who}.`, imageWidth: 1200, imageHeight: 630 } : {}),
      // The other language is named only by a page that is public. A draft says nothing of the kind, as with its other tags.
      localeAlternates: open ? langs.filter((l) => l !== lang).map((l) => HTML_LANG[l]) : [],
    },
    standalone: config.scamHelpUrl
      ? {
          label: page.label,
          links: [
            ...langs.map((l) => ({ href: to.page(l), label: nameOf(PAGES[l]), lang: l === lang ? '' : HTML_LANG[l], current: current === 'page' && l === lang })),
            { href: to.about(lang), label: page.site.title, current: current === 'about' },
          ],
        }
      : null,
  };
}

/** What search engines are told about a signed-off page: its language, that it is free, and who checked it and when. */
function reviewed(lang, signoff) {
  return {
    inLanguage: HTML_LANG[lang],
    isAccessibleForFree: true,
    dateModified: signoff.created_at,
    lastReviewed: dayIn(config.timezone, new Date(signoff.created_at)),
    reviewedBy: { '@type': 'Person', name: signoff.signed_by, ...(signoff.signed_role ? { jobTitle: signoff.signed_role } : {}) },
  };
}

/** The same page in each language, for search engines. Offered only when both are public. */
function alternates(lang, other, pathOf) {
  return other ? [{ hreflang: HTML_LANG[lang], path: pathOf(lang) }, { hreflang: HTML_LANG[other], path: pathOf(other) }, { hreflang: 'x-default', path: pathOf(REFERENCE_LANG) }] : [];
}

/** The page's words as plain text: a link is its words, and each item of a list is a line of its own. */
const plain = (src) => String(src).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/^- /gm, '').replace(/\n{2,}/g, '\n').trim();

/** Everything one step says, in the order the page says it. */
export function stepText(s) {
  const say = s.say ? `${s.say.heading}:\n${s.say.lines.map((l) => `“${l.quote}”${l.then ? ` ${l.then}` : ''}`).join('\n')}` : '';
  return [s.body, say, s.after, s.note].filter(Boolean).map(plain).join('\n');
}

/**
 * What search engines and AI assistants are told about a signed-off page, in a form they can read without guessing:
 * who checked it and when, what it rests on, the number to call, and the steps in order with all they say.
 * Every word of it is a word of the page, so the sign-off that covers the page covers this too. A draft has none.
 * `langs` are the languages that are public, and `other` is the other language when it is one of them.
 */
function pageData({ lang, signoff, langs, other, sources }) {
  const page = PAGES[lang];
  const at = origin();
  const pageId = (l) => `${at}${PAGES[l].path}#webpage`;
  const stepsId = `${at}${page.path}#steps`;
  return webPage({
    path: page.path,
    name: page.seoTitle,
    crumb: nameOf(page),
    description: page.description,
    origin: at,
    site: { inLanguage: langs.map((l) => HTML_LANG[l]) },
    extra: {
      headline: page.title,
      ...reviewed(lang, signoff),
      ...(shareCard(lang) ? { primaryImageOfPage: { '@type': 'ImageObject', url: at + cardPath(lang), width: 1200, height: 630 } } : {}),
      mainEntity: { '@id': stepsId },
      mentions: [{ '@type': 'Organization', name: page.call.who, telephone: page.call.number.tel }],
      citation: sources.map((s) => ({ '@type': 'WebPage', name: s.title, url: s.url })),
      // The Bahasa Malaysia page is signed off as checked against the English one.
      ...(other ? { [lang === REFERENCE_LANG ? 'workTranslation' : 'translationOfWork']: { '@id': pageId(other) } } : {}),
    },
    nodes: [{
      '@type': 'HowTo',
      '@id': stepsId,
      name: page.seoTitle,
      description: page.intro,
      inLanguage: HTML_LANG[lang],
      step: page.sections.filter((s) => s.step).map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.heading, text: stepText(s), url: `${at}${page.path}#${s.id}` })),
    }],
  });
}

/**
 * The scam first aid page in one language.
 * `signoff` is the sign-off that makes it public; without one the page is a draft and says so.
 * `langs` are the languages a reader can open, this one included. `preview` is the workspace's banner: with it, the
 * page is the workspace's own copy, and its links stay inside the workspace.
 */
export function scamHelpPage({ lang, signoff = null, langs = [lang], settings = {}, thanks = false, preview = null }) {
  const page = PAGES[lang];
  const draft = !signoff;
  const to = preview ? PREVIEW : PUBLIC;
  const text = words(lang, preview);
  const sources = pageSources(lang);
  const [first, ...rest] = page.title.split('? ');
  const other = langs.includes(page.switchTo.lang) ? page.switchTo.lang : null;
  // A draft cannot be answered, and neither can the workspace's copy: an answer belongs to a reader of the public page.
  const closed = draft || Boolean(preview);

  // The other language sits in the first line of the page, where a reader who cannot read this one will look.
  const hero = html`<header class="sos">
    <div class="wrap sos__grid">
      <div class="sos__top">
        <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>${page.label}</p>
        ${other ? html`<a class="sos__lang" href="${to.page(other)}" lang="${HTML_LANG[other]}" hreflang="${HTML_LANG[other]}">${page.switchTo.label}<span aria-hidden="true">→</span></a>` : ''}
      </div>
      <div class="sos__text">
        <h1 class="sos__title">${rest.length ? html`${first}?<br>${rest.join('? ')}` : page.title}</h1>
        <p class="sos__intro">${page.intro}</p>
      </div>
      <div class="sos__act">
        <a class="call" href="tel:${page.call.number.tel}" data-count="call">
          <span class="call__verb">${page.call.verb}</span>
          <span class="call__num">${page.call.number.text}</span>
          <span class="call__who">${page.call.who}</span>
        </a>
        ${page.call.otherPhone ? html`<p class="sos__alt sos__alt--mark">${page.call.otherPhone}</p>` : ''}
        <p class="sos__alt">${page.call.fallback}</p>
      </div>
    </div>
  </header>
  ${pledge(page, lang, signoff)}`;

  const sections = page.sections.map((s) => row({
    label: s.label,
    heading: s.heading,
    id: s.id,
    cls: `row--sos${s.id === 'second' ? ' row--warn' : ''}`,
    // "Step 1" is part of what the heading means, so it sits inside it.
    inHeading: true,
    body: html`${s.body ? prose(text(s.body)) : ''}
      ${s.say ? html`<div class="say"><h3 class="say__h">${s.say.heading}</h3><ul>${s.say.lines.map((l) => html`<li><q>${l.quote}</q>${l.then ? html` <span>${l.then}</span>` : ''}</li>`)}</ul></div>` : ''}
      ${s.after ? prose(text(s.after)) : ''}
      ${s.places ? helps(s.places, page) : ''}
      ${s.note ? html`<p class="sos__note">${s.note}</p>` : ''}`,
  }));

  const fb = page.ui.feedback;
  const about = row({
    label: page.about.label,
    heading: page.about.heading,
    id: 'about',
    cls: 'row--sos',
    body: html`<dl class="terms terms--sos">
        <div><dt>${page.ui.terms.what}</dt><dd>${text(`${page.about.what}\n\n${page.about.change}`)}</dd></div>
        <div><dt>${page.ui.terms.checked}</dt><dd><p>${checkedLine(page, lang, signoff)}</p></dd></div>
        <div><dt>${page.ui.terms.counting}</dt><dd>${text(page.about.counting)}</dd></div>
        <div><dt>${page.ui.terms.publisher}</dt><dd>${text(page.about.publisher)}${settings.contact_email ? html`<p>${page.about.report} <a href="mailto:${settings.contact_email}">${settings.contact_email}</a>.</p>` : ''}</dd></div>
      </dl>
      <h3 class="sos__h3">${page.ui.sources}</h3>
      <ul class="sources">${sources.map((s) => html`<li><a href="${s.url}" rel="noopener"${(s.lang || 'en') === lang ? '' : raw(` lang="${s.lang || 'en'}" hreflang="${s.lang || 'en'}"`)}>${s.title}</a></li>`)}</ul>
      ${thanks
        ? html`<p class="fb fb--done" id="feedback" role="status">${fb.thanks}</p>`
        : html`<form class="fb" id="feedback" method="post" action="/scam-help/feedback">
            <input type="hidden" name="l" value="${lang}">
            <p class="fb__q" id="fb-q">${fb.question}</p>
            <p class="fb__btns" role="group" aria-labelledby="fb-q">
              <button class="btn" type="submit" name="a" value="yes"${closed ? raw(' disabled') : ''}>${fb.yes}</button>
              <button class="btn" type="submit" name="a" value="no"${closed ? raw(' disabled') : ''}>${fb.no}</button>
            </p>
          </form>`}`,
  });

  const open = !draft && !preview;
  return layout({
    ...frame({ lang, langs, preview, current: 'page', open }),
    path: page.path,
    title: page.seoTitle,
    description: page.description,
    noindex: !open,
    scripts: ['/assets/js/scamhelp.js'],
    alternates: open ? alternates(lang, other, PUBLIC.page) : [],
    ld: open ? pageData({ lang, signoff, langs, other, sources }) : null,
    body: html`${hero}${sections}${about}`,
  });
}

/**
 * The page's own about-and-privacy page: who publishes it, how it is checked and what it records.
 * Its words are part of the same text version, so the same sign-off covers it and it is public exactly when the
 * page is. It runs no script, and opening it is not counted.
 */
export function scamAboutPage({ lang, signoff = null, langs = [lang], settings = {}, preview = null }) {
  const page = PAGES[lang];
  const site = page.site;
  const draft = !signoff;
  const to = preview ? PREVIEW : PUBLIC;
  const text = words(lang, preview);
  const other = langs.includes(page.switchTo.lang) ? page.switchTo.lang : null;
  const back = html`<a class="more more--back" href="${to.page(lang)}"><span class="more__arrow" aria-hidden="true">←</span><span>${site.back}</span></a>`;

  const head = html`<header class="sos">
    <div class="wrap sos__grid">
      <div class="sos__top">
        <p class="label"><span class="sq sq--ink" aria-hidden="true"></span>${page.label}</p>
        ${other ? html`<a class="sos__lang" href="${to.about(other)}" lang="${HTML_LANG[other]}" hreflang="${HTML_LANG[other]}">${page.switchTo.label}<span aria-hidden="true">→</span></a>` : ''}
      </div>
      <div class="sos__text">
        <h1 class="sos__title sos__title--about">${site.title}</h1>
        <p class="sos__back">${back}</p>
      </div>
    </div>
  </header>
  ${pledge(page, lang, signoff)}`;

  const sections = site.sections.map((s) => row({ heading: s.heading, id: s.id, cls: 'row--sos', body: prose(text(s.body)) }));
  // Without a contact email there is nowhere to write to, so the section is left out.
  const contact = settings.contact_email
    ? row({
        heading: site.contact.heading,
        id: site.contact.id,
        cls: 'row--sos',
        body: prose(html`<p>${page.about.report} <a href="mailto:${settings.contact_email}">${settings.contact_email}</a>.</p><p>${site.contact.reply}</p><p>${site.contact.limits}</p>`),
      })
    : '';

  const open = !draft && !preview;
  return layout({
    ...frame({ lang, langs, preview, current: 'about', open }),
    path: site.path,
    title: site.title,
    description: site.description,
    noindex: !open,
    alternates: open ? alternates(lang, other, PUBLIC.about) : [],
    ld: open
      ? webPage({
          type: 'AboutPage',
          path: site.path,
          name: site.title,
          description: site.description,
          origin: origin(),
          via: [[nameOf(page), page.path]],
          site: { inLanguage: langs.map((l) => HTML_LANG[l]) },
          extra: { ...reviewed(lang, signoff), about: { '@id': `${origin()}${page.path}#webpage` } },
        })
      : null,
    body: html`${head}${sections}${contact}<p class="wrap sos__end">${back}</p>`,
  });
}

/**
 * "No page here" and "that did not work", for an address that holds these pages and nothing else. They show the
 * way to the pages a reader can open, each in its own language and in words that are part of the signed text.
 * When no page is public there is nothing to point to, and the page says only that.
 */
function lost({ title, big, heading, langs }) {
  return layout({
    path: '/404',
    title,
    noindex: true,
    slim: true,
    origin: origin(),
    standalone: { links: [] },
    body: html`<section class="msg"><div class="wrap msg__inner">
      <p class="msg__big" aria-hidden="true">${big}</p>
      ${heading}
      ${langs.length
        ? html`<p class="msg__act">${langs.map((l, i) => html`<a class="btn ${i ? 'btn--line' : 'btn--ink'}" href="${PAGES[l].path}" lang="${HTML_LANG[l]}" hreflang="${HTML_LANG[l]}">${nameOf(PAGES[l])}</a>`)}</p>`
        : ''}
    </div></section>`,
  });
}

export function scamNotFoundPage({ langs = [] } = {}) {
  const [first, ...more] = langs;
  return lost({
    title: 'Page not found',
    big: '404',
    langs,
    heading: first
      ? html`<h1 class="msg__title" lang="${HTML_LANG[first]}">${PAGES[first].ui.notFound}</h1>${more.map((l) => html`<p class="msg__p" lang="${HTML_LANG[l]}">${PAGES[l].ui.notFound}</p>`)}`
      : html`<h1 class="msg__title">Page not found</h1>`,
  });
}

export function scamErrorPage({ status, message, langs = [] }) {
  return lost({ title: 'Something went wrong', big: status, langs, heading: html`<h1 class="msg__title">${message}</h1>` });
}

/* ---------- workspace ---------- */

const STATE = {
  none: { pill: 'draft', label: 'Not public' },
  withdrawn: { pill: 'draft', label: 'Not public' },
  changed: { pill: 'warn', label: 'Not public: text changed' },
  live: { pill: 'published', label: 'Public' },
  recheck_due: { pill: 'warn', label: 'Public: recheck due' },
};

function stateLine(st) {
  const s = st.signoff;
  const who = s ? html`<strong>${s.signed_by}</strong>${s.signed_role ? ` (${s.signed_role})` : ''}` : '';
  if (st.state === 'none') return html`No sign-off has been recorded. The public sees a "page not found" at this address.`;
  if (st.state === 'withdrawn') return html`Taken down on ${fmtDateTime(s.withdrawn_at)} by ${s.withdrawn_by}: ${s.withdrawn_note}`;
  if (st.state === 'changed') {
    return st.lang === REFERENCE_LANG
      ? html`The text or its share picture has changed since ${who} signed it off on ${fmtDateTime(s.created_at)}. The page is down until the new text has its own sign-off.`
      : html`This text, its share picture, or the English it was checked against has changed since ${who} signed it off on ${fmtDateTime(s.created_at)}. The page is down until it has been checked against the current English and signed off again.`;
  }
  if (st.state === 'recheck_due') return html`Signed off by ${who} on ${fmtDateTime(s.created_at)}, more than ${RECHECK_DAYS} days ago. The page stays up and shows that date. Read it against its sources again and record a new sign-off.`;
  return html`Signed off by ${who} on ${fmtDateTime(s.created_at)}. Recorded by ${s.recorded_by}.`;
}

/** The statement a sign-off records, with the names in it. The form shows the same words without the names. */
export function signoffStatement(lang, { signedBy = 'The lawyer named above', languageCheckedBy = 'The person named above' } = {}) {
  const base = `${signedBy} has read every line of the ${LANG_NAME[lang]} text of this page against its sources, and approves it for the public.`;
  return lang === 'ms' ? `${base} ${languageCheckedBy} has checked the Bahasa Malaysia against the English.` : base;
}

function notesFor(lang) {
  const page = PAGES[lang];
  const groups = [['The whole page', [...REVIEW_NOTES.all, ...(lang === 'ms' ? REVIEW_NOTES.ms : [])]]];
  for (const s of page.sections) if (REVIEW_NOTES[s.id]?.length) groups.push([`${s.label}: ${s.heading}`, REVIEW_NOTES[s.id]]);
  if (REVIEW_NOTES.site?.length) groups.push([`The about-and-privacy page: ${page.site.title}`, REVIEW_NOTES.site]);
  return groups;
}

export function scamHelpAdminPage({ user, csrf, statuses, history, counts, partners = [], msg, problems = [], values = {} }) {
  const block = (st) => {
    const page = PAGES[st.lang];
    const state = STATE[st.state];
    const v = values.lang === st.lang ? values : {};
    const current = st.signoff && !st.signoff.withdrawn_at;
    return html`<section class="stack narrow" aria-labelledby="sh-${st.lang}">
      <h2 id="sh-${st.lang}">${LANG_NAME[st.lang]} <span class="pill pill--${state.pill}">${state.label}</span></h2>
      <p>${stateLine(st)}</p>
      <p class="row row--gap"><a class="btn btn--quiet" href="${PREVIEW.page(st.lang)}" target="_blank" rel="noopener">Read the exact text</a>${st.live ? html`<a href="${linkTo(page.path)}" target="_blank" rel="noopener">Public page: ${linkTo(page.path)}</a>` : ''}<span class="small muted">Text version <code>${st.hash}</code></span></p>

      <h3>Also covered by this sign-off</h3>
      <p class="small">The page's own about-and-privacy page, which says who publishes it, how it is checked and what it records: <a href="${PREVIEW.about(st.lang)}" target="_blank" rel="noopener"${st.lang === REFERENCE_LANG ? '' : raw(` lang="${HTML_LANG[st.lang]}"`)}>${page.site.title}</a>. It is public while this page is, at <code>${page.site.path}</code>.</p>
      <p class="small">The line shown with stories about scams: <q${st.lang === REFERENCE_LANG ? '' : raw(` lang="${HTML_LANG[st.lang]}"`)}><strong>${page.teaser.lead}</strong> ${page.teaser.line}</q></p>
      ${shareCard(st.lang)
        ? html`<figure class="cardshot"><img src="/admin/scam-help/card/${st.lang}?v=${st.hash}" width="1200" height="630" loading="lazy" alt="${page.title} ${page.call.verb} ${page.call.number.text}, ${page.call.who}."><figcaption class="small muted">The picture shown when a link to the page is shared. If it is redrawn, the page comes down until it is signed off again.</figcaption></figure>`
        : html`<p class="small"><strong>No share picture.</strong> The picture on file was drawn with other words, so it is not used. Redraw it with <code>node scripts/scam-share-cards.mjs</code> before the sign-off: a new picture changes the text version.</p>`}
      ${st.lang === REFERENCE_LANG ? '' : html`<p class="small">The ${LANG_NAME[REFERENCE_LANG]} text this page was checked against. If a word of the ${LANG_NAME[REFERENCE_LANG]} changes, this page comes down until it has been checked against the new ${LANG_NAME[REFERENCE_LANG]} and signed off again.</p>`}

      <details${st.live ? '' : raw(' open')}>
        <summary><strong>Check before sign-off</strong></summary>
        ${notesFor(st.lang).map(([heading, notes]) => html`<h3>${heading}</h3><ul class="warnings">${notes.map((n) => html`<li>${n}</li>`)}</ul>`)}
      </details>

      ${st.state === 'live'
        ? ''
        : html`<form method="post" action="/admin/scam-help/${st.lang}/signoff" class="stack">${csrfField(csrf)}
            <input type="hidden" name="hash" value="${st.hash}">
            <h3>Record a sign-off</h3>
            <label>Lawyer who checked this text <span class="hint">Shown to readers on the page.</span><input type="text" name="signed_by" maxlength="200" value="${v.signed_by || ''}"></label>
            <label>What they are <span class="hint">${st.lang === 'ms' ? 'Shown to readers on the Bahasa Malaysia page, so write it in Bahasa Malaysia. For example: Peguam Bela dan Peguam Cara Mahkamah Tinggi Malaya.' : 'Shown to readers. For example: Advocate and Solicitor of the High Court of Malaya.'}</span><input type="text" name="signed_role" maxlength="200" value="${v.signed_role || ''}"></label>
            ${st.lang === 'ms' ? html`<label>Who checked the Bahasa Malaysia against the English <span class="hint">Shown to readers. It can be the same person.</span><input type="text" name="language_checked_by" maxlength="200" value="${v.language_checked_by || ''}"></label>` : ''}
            <label class="check"><input type="checkbox" name="points" value="1"> <span>Every point listed under "Check before sign-off" has been settled: confirmed against its source, or corrected in the text.</span></label>
            <label class="check"><input type="checkbox" name="confirm" value="1"> <span>${signoffStatement(st.lang)}</span></label>
            <p class="small muted">The sign-off covers text version <code>${st.hash}</code> only. If a word of the page changes, or its share picture is redrawn, the page comes down until the new text is signed off.</p>
            <p><button class="btn" type="submit">Sign off and make public</button></p>
          </form>`}

      ${current
        ? html`<form method="post" action="/admin/scam-help/${st.lang}/withdraw" class="stack" data-confirm="Take the ${LANG_NAME[st.lang]} page down now?">${csrfField(csrf)}
            <h3>Take the page down</h3>
            <p class="small muted">Each language is taken down on its own. If the reason applies to both, take both down.</p>
            <label>Why <span class="hint">Kept with the record. For example: a phone number has changed.</span><input type="text" name="note" maxlength="600"></label>
            <p><button class="btn btn--quiet" type="submit">Withdraw the sign-off</button></p>
          </form>`
        : ''}
    </section>`;
  };

  return adminLayout({
    title: 'Scam help', user, csrf, active: 'scamhelp', msg, problems,
    body: html`<h1>Scam first aid</h1>
    <p class="muted">One public page in two languages for a person who has just been scammed. Each language is public only while a named lawyer's sign-off of its exact text stands. The text lives in <code>src/scamhelp.js</code>.</p>
    ${config.scamHelpUrl
      ? html`<p class="muted">The page has an address of its own: <strong>${config.scamHelpUrl}</strong>. That address shows the scam first aid pages and nothing else from this site. The publication's own addresses for the page send readers there.</p>`
      : ''}

    ${statuses.map(block)}

    <section>
      <h2>What the page has counted</h2>
      <p class="muted small">The last ${counts.days} days. Counts only: no names, addresses or devices. A tap is counted only when the reader's browser runs scripts, so some calls are missed. A script could also add to these numbers. Read them as a rough guide.${config.scamHelpUrl ? html` You are not signed in at ${config.scamHelpHost}, so your own visits there are counted like any reader's.` : ''}</p>
      <div class="scroll"><table><thead><tr><th>Page</th><th class="num">Opens</th><th class="num">Taps on the call button</th><th class="num">Helped: yes</th><th class="num">Helped: no</th></tr></thead><tbody>
        ${counts.pages.map((p) => html`<tr><td>${p.path}</td><td class="num">${p.opens}</td><td class="num">${p.calls}</td><td class="num">${p.yes}</td><td class="num">${p.no}</td></tr>`)}
      </tbody></table></div>
      ${counts.sources.length
        ? html`<h3>Where readers came from</h3><div class="scroll"><table><thead><tr><th>Source</th><th class="num">Opens</th></tr></thead><tbody>${counts.sources.map((s) => html`<tr><td>${s.source}</td><td class="num">${s.visits}</td></tr>`)}</tbody></table></div>`
        : ''}
    </section>

    <section class="stack narrow" aria-labelledby="sh-partners">
      <h2 id="sh-partners">Partner links</h2>
      <p class="muted small">To see how many readers a partner sends, list a short name for the partner here and give them the link shown below. Use the organisation's name, never a person's. A link's tag is stored only if it is on this list, so nothing typed into a link can identify a reader.</p>
      <form method="post" action="/admin/scam-help/partners" class="stack">${csrfField(csrf)}
        <label>Partner names <span class="hint">One on each line. Lower-case letters and hyphens only, for example legal-aid-kl. No numbers.</span><textarea name="partners" rows="4" spellcheck="false">${(values.partners ?? partners.join('\n'))}</textarea></label>
        <p><button class="btn btn--quiet" type="submit">Save partner names</button></p>
      </form>
      ${partners.length
        ? html`<div class="scroll scroll--wide"><table><thead><tr><th>Partner</th>${statuses.map((st) => html`<th>${LANG_NAME[st.lang]} link</th>`)}</tr></thead><tbody>
            ${partners.map((name) => html`<tr><td>${name}</td>${statuses.map((st) => html`<td><code>${origin()}${PAGES[st.lang].path}?utm_source=${name}</code></td>`)}</tr>`)}
          </tbody></table></div>`
        : html`<p class="empty">No partner names yet. Visits are still counted, by where the reader came from.</p>`}
    </section>

    <section>
      <h2>Sign-off record</h2>
      ${history.length
        ? html`<div class="scroll scroll--wide"><table><thead><tr><th>Recorded</th><th>Language</th><th>Text version</th><th>Signed off by</th><th>Recorded by</th><th>Withdrawn</th></tr></thead><tbody>
            ${history.map((h) => html`<tr><td>${fmtDateTime(h.created_at)}</td><td>${LANG_NAME[h.lang] || h.lang}</td><td><code>${h.content_hash}</code></td><td>${h.signed_by}${h.signed_role ? html`<br><span class="small muted">${h.signed_role}</span>` : ''}${h.language_checked_by ? html`<br><span class="small muted">Bahasa Malaysia checked by ${h.language_checked_by}</span>` : ''}</td><td>${h.recorded_by}</td><td>${h.withdrawn_at ? html`${fmtDateTime(h.withdrawn_at)} by ${h.withdrawn_by}<br><span class="small muted">${h.withdrawn_note}</span>` : ''}</td></tr>`)}
          </tbody></table></div>`
        : html`<p class="empty">No sign-off has been recorded.</p>`}
    </section>`,
  });
}
