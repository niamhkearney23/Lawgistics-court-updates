import { html, raw } from '../html.js';
import { renderText } from '../markdown.js';
import { config } from '../config.js';
import { layout, dateline, errorList, SITE_NAME, TAGLINE, PROMISE, QUESTION, STANDING_NOTE } from './layout.js';
import { TOPICS, TOPIC_BY_SLUG, KINDS, STAGES, SOURCE_TYPES, RECORD_TYPES, PRICE_BANDS, FORMAT_PREFS, artFor } from '../constants.js';
import { parseRecord, reliesOnSecondary } from '../workflow.js';
import { fmtDate, fmtWeekday, fmtTime, rm } from '../format.js';

export const CONSENT_NEWSLETTER =
  'I agree to receive the Lawgistics Malaysia newsletter by email and to my email address being stored for that purpose. I can unsubscribe at any time.';
export const CONSENT_INTEREST =
  'I agree that Lawgistics Malaysia may store these details and email me about this workshop, including when dates and prices are confirmed.';
export const CONSENT_ENQUIRY = 'I agree that my enquiry may be stored and read by the recipient named above, and that they may contact me about it.';
export const CONSENT_SHARE =
  'I also agree that my name, contact details and message may be passed to a lawyer or law firm so they can contact me. I will be told who before this happens.';

export const articleUrl = (a) => `/${KINDS[a.kind].path}/${a.slug}`;
const topicName = (slug) => TOPIC_BY_SLUG[slug]?.name || '';
const checked = (on) => (on ? raw(' checked') : '');
const selected = (on) => (on ? raw(' selected') : '');
const isExplainer = (a) => a.kind === 'explainer';
const courtLine = (a) => [a.court, a.court_place].filter(Boolean).join(', ');

/* ---------- the cover: an Instagram post cover, rebuilt in HTML ---------- */

/** The right-hand label of a cover's header line: court and city for a real case, a plain warning for a hypothetical. */
function coverLabel(a) {
  if (isExplainer(a)) return 'Can they do that? · Hypothetical';
  return [a.court, a.court_place].filter(Boolean).join(' · ') || 'Court update';
}

/**
 * size: 'lead' (front page), 'open' (top of an article). level: heading element for the headline.
 * A real case is navy with a periwinkle headline, like the feed. A hypothetical is the inverse, so the two are never confused.
 */
function cover(a, { size = 'lead', level = 'h2', link = true, dek = true } = {}) {
  const cls = `cover cover--${size} ${isExplainer(a) ? 'cover--hypothetical' : 'cover--case'} ${a.image_path ? 'cover--photo' : 'cover--plain'}`;
  const title = link ? html`<a href="${articleUrl(a)}">${a.title}</a>` : a.title;
  return html`<div class="${cls}">
    ${a.image_path ? html`<div class="cover__photo duo"><img src="${a.image_path}" alt="${a.image_alt}" width="800" height="1000" loading="${size === 'lead' || size === 'open' ? 'eager' : 'lazy'}"></div>` : ''}
    <p class="cover__bar"><span>Lawgistics</span><span>${coverLabel(a)}</span></p>
    <div class="cover__text">
      ${a.hook ? html`<p class="cover__hook hook">${a.hook}</p>` : ''}
      ${raw(`<${level} class="cover__title">`)}${title}${raw(`</${level}>`)}
      <span class="cover__rule" aria-hidden="true"></span>
      ${dek ? html`<p class="cover__dek">${a.dek}</p>` : ''}
    </div>
  </div>`;
}

/** Thumbnail: the photograph in brand duotone if there is one, otherwise the house line drawing for the area. */
function vis(a, { big = false, tag = '' } = {}) {
  return html`<div class="vis${big ? ' big' : ''}${a.image_path ? ' duo' : ''}">
    ${a.image_path
      ? html`<img src="${a.image_path}" alt="" width="320" height="200" loading="lazy">`
      : html`<img src="/assets/img/art/${artFor(a)}.svg" alt="" width="320" height="200" loading="lazy">`}
    ${tag ? html`<span class="tagx">${tag}</span>` : ''}
  </div>`;
}

function kick(a) {
  const kind = KINDS[a.kind];
  const t = TOPIC_BY_SLUG[a.topic];
  return html`<p class="kick${isExplainer(a) ? ' kick--hypothetical' : ''}"><a href="/${kind.path}">${isExplainer(a) ? 'Can they do that?' : 'Court update'}</a>${t ? html`<span><a href="/topics/${t.slug}">${t.name}</a></span>` : ''}</p>`;
}

function metaLine(a) {
  if (isExplainer(a)) return html`<p class="ml"><span>Hypothetical explainer</span><span><time datetime="${a.published_at}">${fmtDate(a.published_at)}</time></span></p>`;
  return html`<p class="ml">${courtLine(a) ? html`<span>${courtLine(a)}</span>` : ''}${a.decision_date ? html`<span><time datetime="${a.decision_date}">${fmtDate(a.decision_date)}</time></span>` : ''}${STAGES[a.procedural_stage]?.open ? html`<span class="ml__open">${STAGES[a.procedural_stage].label}</span>` : ''}</p>`;
}

/** A ruled row with a thumbnail, as in the list view of the case library. */
function storyRow(a) {
  return html`<li class="r story-row">
    <div class="story-row__txt">
      ${kick(a)}
      ${a.hook ? html`<p class="hookline">${a.hook}</p>` : ''}
      <h3><a href="${articleUrl(a)}">${a.title}</a></h3>
      ${a.case_name && !isExplainer(a) ? html`<p class="sc">${a.case_name}</p>` : ''}
      ${metaLine(a)}
    </div>
    ${vis(a)}
  </li>`;
}

/* ---------- forms ---------- */

export function newsletterForm({ values = {}, problems = [], src = '/', mode = 'full', idPrefix = 'nl' } = {}) {
  const chosen = [].concat(values.topics || []);
  return html`<form class="form form--newsletter" method="post" action="/newsletter/subscribe" novalidate>
    ${errorList(problems)}
    <input type="hidden" name="src" value="${src}">
    <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    <div class="field">
      <label for="${idPrefix}-email">Email address</label>
      <div class="subscribe">
        <input class="input" id="${idPrefix}-email" type="email" name="email" required autocomplete="email" inputmode="email" value="${values.email || ''}" placeholder="you@example.com">
        ${mode === 'full' ? '' : html`<button class="btn btn--primary" type="submit">Subscribe</button>`}
      </div>
    </div>
    ${mode === 'full'
      ? html`<fieldset class="field">
          <legend>What would you like to hear about? <span class="hint">Optional. Leave blank for everything.</span></legend>
          <div class="checks">
            ${TOPICS.map((t) => html`<label class="check"><input type="checkbox" name="topics" value="${t.slug}"${checked(chosen.includes(t.slug))}> <span>${t.name}</span></label>`)}
          </div>
        </fieldset>`
      : ''}
    <label class="check check--consent"><input type="checkbox" name="consent" value="1" required${checked(values.consent)}> <span>${CONSENT_NEWSLETTER} <a href="/privacy">Privacy notice</a>.</span></label>
    ${mode === 'full' ? html`<p><button class="btn btn--primary" type="submit">Subscribe</button></p>` : ''}
  </form>`;
}

/** A labelled section in the house two-column pattern: small-caps label and italic heading on the left, content on the right. */
function hsec({ label, heading, id, body, cls = '' }) {
  return html`<section class="hsec ${cls}" aria-labelledby="${id}">
    <div class="lg-wrap hsec__grid">
      <div><p class="hsec__label">${label}</p><h2 id="${id}">${heading}</h2></div>
      <div class="hsec__body">${body}</div>
    </div>
  </section>`;
}

function newsletterSection({ src, idPrefix }) {
  return hsec({
    label: 'Newsletter',
    heading: PROMISE,
    id: `${idPrefix}-h`,
    cls: 'hsec--signup',
    body: html`<p>A short email when there is something worth knowing: what the court did, what it means in plain language, and what it does not mean. Free.</p>
      ${newsletterForm({ src, mode: 'compact', idPrefix })}`,
  });
}

/* ---------- home ---------- */

export function homePage({ lead, updates, explainers, topics }) {
  if (!lead) {
    return layout({
      path: '/',
      topics,
      body: html`<div class="lg-wrap front front--empty">
          ${dateline()}
          <p class="hsec__label">First edition in preparation</p>
          <h1 class="front__h">${QUESTION}</h1>
          <p class="front__lede">Our first explainers are being checked against their sources. Subscribe and we will send them to you when they are published.</p>
        </div>
        ${newsletterSection({ src: '/', idPrefix: 'home' })}`,
      ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: config.siteUrl, description: `${TAGLINE} ${STANDING_NOTE}`, inLanguage: 'en-MY' },
    });
  }
  const stage = STAGES[lead.procedural_stage];
  const body = html`<div class="lg-wrap front">
      <h1 class="vh">${SITE_NAME}: ${TAGLINE}</h1>
      ${dateline()}
      <section class="lead" aria-label="Latest">
        ${cover(lead, { size: 'lead', level: 'h2', dek: false })}
        <div class="lead__txt">
          <p class="kick">Latest <span><time datetime="${lead.published_at}">${fmtDate(lead.published_at)}</time></span></p>
          <div class="short"><b>In short</b>${lead.dek}</div>
          ${lead.case_name && !isExplainer(lead) ? html`<p class="sc">${lead.case_name}</p>` : ''}
          ${metaLine(lead)}
          ${!isExplainer(lead) && stage ? html`<p class="lead__stage"><strong>${stage.label}.</strong> ${stage.note}</p>` : ''}
          <p class="acts"><a class="btn btn--primary" href="${articleUrl(lead)}">Read the explainer</a></p>
        </div>
      </section>

      ${updates.length
        ? html`<section class="day" aria-labelledby="more-h">
            <div class="dayhead"><h2 id="more-h">From the courts</h2><p class="links"><a href="/explained">All court updates</a></p></div>
            <ul class="rows">${updates.map(storyRow)}</ul>
          </section>`
        : ''}
    </div>

    ${explainers.length
      ? hsec({
          label: 'Hypotheticals',
          heading: 'Can they do that?',
          id: 'ctdt-h',
          cls: 'hsec--ctdt',
          body: html`<p>Everyday questions, answered with the law as it generally stands. These are made-up situations, not reports of real cases.</p>
            <ul class="rows">${explainers.map(storyRow)}</ul>
            <p class="acts"><a class="btn" href="/can-they-do-that">All explainers</a></p>`,
        })
      : ''}

    ${newsletterSection({ src: '/', idPrefix: 'home' })}

    ${topics.length
      ? hsec({
          label: 'Topics',
          heading: 'Find what applies to you',
          id: 'topics-h',
          body: html`<ul class="hublist">${topics.map((slug) => html`<li><a href="/topics/${slug}"><b>${topicName(slug)}</b><span>${TOPIC_BY_SLUG[slug].blurb}</span></a></li>`)}</ul>`,
        })
      : ''}

    ${hsec({
      label: 'About',
      heading: 'What this is',
      id: 'about-h',
      cls: 'hsec--last',
      body: html`<p>Lawgistics reads Malaysian court decisions and explains them for the people they affect: employees, tenants, buyers, families and small business owners.</p>
        <p>We say what happened, what the court decided, and where the limits are. We do not give legal advice, and we do not treat one case as a rule for everyone. <a href="/about">How we report</a>.</p>
        <p>Looking for the decision itself? <a href="${config.libraryUrl}">Search the case library</a> for plain-language summaries of High Court and Court of Appeal decisions.</p>`,
    })}`;

  return layout({
    path: '/',
    topics,
    body,
    ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: config.siteUrl, description: `${TAGLINE} ${STANDING_NOTE}`, inLanguage: 'en-MY' },
  });
}

/* ---------- listings ---------- */

function pageHead({ crumb = '', title, intro = '', note = '' }) {
  return html`<div class="lg-wrap mast">
    ${crumb ? html`<p class="crumb">${crumb}</p>` : ''}
    <div class="hero"><h1>${title}</h1>${intro ? html`<p>${intro}</p>` : ''}</div>
    ${note}
  </div>`;
}

export function listingPage({ path, title, intro, articles, topics, eyebrow = '', page = 1, hasMore = false, explainer = false }) {
  return layout({
    path,
    title,
    description: intro,
    topics,
    body: html`${pageHead({
        crumb: eyebrow,
        title,
        intro,
        note: explainer ? html`<p class="hlbar"><strong>Hypotheticals.</strong> Every explainer in this series uses a made-up situation. None is a report of a real case.</p>` : '',
      })}
      <div class="lg-wrap listing">
        ${articles.length ? html`<ul class="rows">${articles.map(storyRow)}</ul>` : html`<div class="empty"><p>Nothing published here yet.</p></div>`}
        ${page > 1 || hasMore
          ? html`<nav class="pn" aria-label="Pages">
              ${page > 1 ? html`<a href="${path}${page > 2 ? `?page=${page - 1}` : ''}" rel="prev"><small>Newer</small>Previous page</a>` : html`<span></span>`}
              ${hasMore ? html`<a class="n" href="${path}?page=${page + 1}" rel="next"><small>Older</small>Next page</a>` : ''}
            </nav>`
          : ''}
      </div>
      ${newsletterSection({ src: path, idPrefix: 'list' })}`,
  });
}

/* ---------- article ---------- */

const SECTION_LABELS = {
  court_update: { what: 'What happened', decision: 'What the court decided', decisionOpen: 'Where the case stands', why: 'Why it matters', limits: 'What this does not tell you' },
  explainer: { what: 'The situation', decision: 'The general position', why: 'Why it matters', limits: 'What could change the answer' },
};

function nextStep(a, path) {
  const text = a.next_step_text;
  if (a.next_step_kind === 'workshop') {
    return html`<aside class="next" aria-label="Next step">
      <p class="hsec__label">A next step</p>
      <p class="next__text">${text || 'We are planning a practical workshop on questions like this one. Tell us if you would come, and what you would want covered.'}</p>
      <p><a class="btn btn--primary" href="/workshops">Register your interest</a></p>
    </aside>`;
  }
  if (a.next_step_kind === 'help') {
    return html`<aside class="next" aria-label="Next step">
      <p class="hsec__label">A next step</p>
      <p class="next__text">${text || 'If you are dealing with a situation like this, general information only goes so far.'}</p>
      <p><a class="btn btn--primary" href="/legal-help">Where to get legal help</a></p>
    </aside>`;
  }
  if (a.next_step_kind === 'newsletter') {
    return html`<aside class="next next--form" aria-label="Next step">
      <p class="hsec__label">A next step</p>
      <p class="next__text">${text || PROMISE}</p>
      ${newsletterForm({ src: path, mode: 'compact', idPrefix: 'next' })}
    </aside>`;
  }
  return text ? html`<aside class="next" aria-label="Next step"><p class="hsec__label">A next step</p><p class="next__text">${text}</p></aside>` : '';
}

export function articlePage({ article: a, sources, revisions, related, topics, preview = null }) {
  const path = articleUrl(a);
  const explainer = isExplainer(a);
  const labels = SECTION_LABELS[a.kind];
  const stage = STAGES[a.procedural_stage];
  const secondary = reliesOnSecondary(a, sources);
  const record = explainer ? [] : parseRecord(a.record).items;
  const updated = a.published_at && a.updated_at && a.updated_at.slice(0, 10) > a.published_at.slice(0, 10) && revisions.length;
  const decisionLabel = !explainer && stage?.open ? labels.decisionOpen : labels.decision;
  const t = TOPIC_BY_SLUG[a.topic];

  const toc = [
    ['what', labels.what],
    ['decision', decisionLabel],
    record.length ? ['record', 'The record'] : null,
    ['why', labels.why],
    ['limits', labels.limits],
    ['sources', 'Sources'],
    revisions.length ? ['revisions', 'Corrections'] : null,
  ].filter(Boolean);

  const body = html`<div class="lg-wrap article${explainer ? ' article--explainer' : ''}">
    <p class="crumb"><a href="/${KINDS[a.kind].path}">${explainer ? 'Can they do that?' : 'Court updates'}</a>${t ? html` / <a href="/topics/${t.slug}">${t.name}</a>` : ''}</p>

    <header class="opener">
      ${cover(a, { size: 'open', level: 'h1', link: false, dek: false })}
      <div class="opener__side">
        <div class="short" id="summary"><b>In short</b>${a.dek}</div>
        ${explainer
          ? html`<p class="hlbar"><strong>This is a hypothetical explainer.</strong> It describes the law in general terms using a made-up situation. It is not a report of a real case, and it is not legal advice.</p>`
          : html`<dl class="glance" aria-label="Case at a glance">
              ${a.court ? html`<dt>Court</dt><dd>${a.court}${a.court_place ? html`<span class="docket__place">, ${a.court_place}</span>` : ''}</dd>` : ''}
              ${a.case_name ? html`<dt>Case</dt><dd><i>${a.case_name}</i></dd>` : ''}
              ${a.case_ref ? html`<dt>Reference</dt><dd>${a.case_ref}</dd>` : ''}
              ${a.decision_date ? html`<dt>Decided</dt><dd><time datetime="${a.decision_date}">${fmtDate(a.decision_date)}</time></dd>` : ''}
              ${stage ? html`<dt>Stage</dt><dd><strong class="${stage.open ? 'stage stage--open' : 'stage'}">${stage.label}</strong><span class="glance__note">${stage.note}</span></dd>` : ''}
            </dl>`}
        <p class="ml byline">
          ${a.author ? html`<span>By ${a.author}</span>` : ''}
          ${a.published_at ? html`<span>Published <time datetime="${a.published_at}">${fmtDate(a.published_at)}</time></span>` : html`<span>Not yet published</span>`}
          ${updated ? html`<span>Updated <time datetime="${a.updated_at}">${fmtDate(a.updated_at)}</time></span>` : ''}
        </p>
        ${a.image_path && a.image_credit ? html`<p class="ml credit">Photograph: ${a.image_credit}</p>` : ''}
      </div>
    </header>

    <div class="artgrid">
      <nav class="toc" aria-label="On this page"><b>On this page</b>${toc.map(([id, label]) => html`<a href="#${id}">${label}</a>`)}</nav>
      <article class="art">
        ${!explainer && stage?.open ? html`<p class="hlbar hlbar--open"><strong>${stage.label}.</strong> ${stage.note}</p>` : ''}

        <h2 id="what">${labels.what}</h2>
        <div class="prose">${raw(renderText(a.what_happened))}</div>

        <h2 id="decision">${decisionLabel}</h2>
        <div class="prose">${raw(renderText(a.decision))}</div>

        ${record.length
          ? html`<h2 id="record">The record</h2>
              <p class="note">What was claimed is not the same as what a court found. Each line is labelled.</p>
              <ul class="record">
                ${record.map((r) => html`<li class="record__item record__item--${r.type}"><span class="record__type">${RECORD_TYPES[r.type]}</span><span class="record__text">${r.text}</span></li>`)}
              </ul>`
          : ''}

        <h2 id="why">${labels.why}</h2>
        <div class="prose">${raw(renderText(a.why_it_matters))}</div>

        <h2 id="limits">${labels.limits}</h2>
        <div class="limits prose">${raw(renderText(a.limits))}</div>

        <h2 id="sources">Sources</h2>
        ${secondary && !explainer
          ? html`<p class="sn"><strong>A limit on this report.</strong> It relies on secondary coverage of the case. We have not been able to read the judgment itself, so details may be incomplete.</p>`
          : ''}
        <ul class="rel sources">
          ${sources.map((s) => html`<li>${s.url ? html`<a href="${s.url}" rel="noopener">${s.title}</a>` : html`<strong>${s.title}</strong>`}<small>${SOURCE_TYPES[s.source_type]?.label || 'Source'}</small></li>`)}
        </ul>

        ${revisions.length
          ? html`<h2 id="revisions">Corrections and updates</h2>
              <ul class="rel revisions">
                ${revisions.map((r) => html`<li><strong>${r.kind === 'correction' ? 'Correction' : 'Update'}, <time datetime="${r.created_at}">${fmtDate(r.created_at)}</time></strong><small>${r.note}</small></li>`)}
              </ul>`
          : ''}

        ${nextStep(a, path)}

        <h2 class="art__about">About this explainer</h2>
        <p class="note">${STANDING_NOTE} This is general information: laws change, and courts decide each case on its own facts. <a href="/legal-help">Where to get legal help</a>. Spotted an error? <a href="/corrections">Tell us</a>.</p>
      </article>
    </div>

    ${related.length
      ? html`<section class="day" aria-labelledby="rel-h">
          <div class="dayhead"><h2 id="rel-h">Keep reading</h2></div>
          <ul class="rows">${related.map(storyRow)}</ul>
        </section>`
      : ''}
  </div>
  ${a.next_step_kind === 'newsletter' ? '' : newsletterSection({ src: path, idPrefix: 'art' })}`;

  const description = a.seo_description || a.dek;
  return layout({
    path,
    title: a.seo_title || a.title,
    description,
    topics,
    body,
    noindex: Boolean(preview),
    banner: preview,
    og: {
      type: 'article',
      title: a.title,
      image: a.image_path || '',
      publishedTime: a.published_at || '',
      modifiedTime: a.updated_at || '',
      section: topicName(a.topic),
    },
    ld: preview
      ? null
      : {
          '@context': 'https://schema.org',
          '@type': explainer ? 'Article' : 'NewsArticle',
          headline: a.title,
          description,
          datePublished: a.published_at,
          dateModified: a.updated_at,
          inLanguage: 'en-MY',
          articleSection: topicName(a.topic) || undefined,
          mainEntityOfPage: config.siteUrl + path,
          image: a.image_path ? [config.siteUrl + a.image_path] : undefined,
          author: a.author ? { '@type': 'Person', name: a.author } : { '@type': 'Organization', name: SITE_NAME },
          publisher: { '@type': 'Organization', name: SITE_NAME, url: config.siteUrl },
          isAccessibleForFree: true,
        },
  });
}

/* ---------- newsletter ---------- */

export function newsletterPage({ topics, values, problems }) {
  return layout({
    path: '/newsletter',
    title: 'Newsletter',
    description: PROMISE,
    topics,
    body: html`${pageHead({ title: 'Newsletter', intro: PROMISE })}
      ${hsec({
        label: 'Subscribe',
        heading: 'A short email, when it is worth it',
        id: 'nl-h',
        cls: 'hsec--last',
        body: html`<dl class="hsteps">
            <div><dt>What you get</dt><dd>The court updates and explainers we publish, selected and summarised so you can read them in a few minutes.</dd></div>
            <div><dt>How often</dt><dd>When there is something useful to say. We will not email you every day.</dd></div>
            <div><dt>What you will not get</dt><dd>Legal advice, sales pressure, or your address passed to anyone else.</dd></div>
          </dl>
          <div class="happly">${newsletterForm({ values, problems, src: values?.src || '/newsletter', mode: 'full', idPrefix: 'page' })}</div>`,
      })}`,
  });
}

export function messagePage({ path, title, heading, paragraphs = [], topics, action = null, noindex = true, extra = '' }) {
  return layout({
    path,
    title,
    topics,
    noindex,
    body: html`<div class="lg-wrap page page--message">
      <h1 class="h1p" tabindex="-1">${heading}</h1>
      ${paragraphs.map((p) => html`<p class="intro">${p}</p>`)}
      ${extra}
      ${action ? html`<p class="acts"><a class="btn btn--primary" href="${action.href}">${action.label}</a></p>` : ''}
    </div>`,
  });
}

export function preferencesPage({ subscriber, topics, saved = false }) {
  const chosen = subscriber.topics ? subscriber.topics.split(',') : [];
  const tokenQ = `?token=${encodeURIComponent(subscriber.token)}`;
  return layout({
    path: '/newsletter/preferences',
    title: 'Newsletter preferences',
    topics,
    noindex: true,
    body: html`<div class="lg-wrap page page--message">
      <h1 class="h1p">Your preferences</h1>
      ${saved ? html`<p class="form-status is-ok" role="status">Saved. Your preferences have been updated.</p>` : ''}
      <p class="intro">Subscribed as <strong>${subscriber.email}</strong>.</p>
      <form class="form happly" method="post" action="/newsletter/preferences${tokenQ}">
        <fieldset class="field">
          <legend>Topics you want to hear about <span class="hint">Leave all blank for everything.</span></legend>
          <div class="checks">
            ${TOPICS.map((t) => html`<label class="check"><input type="checkbox" name="topics" value="${t.slug}"${checked(chosen.includes(t.slug))}> <span>${t.name}</span></label>`)}
          </div>
        </fieldset>
        <p><button class="btn btn--primary" type="submit">Save preferences</button></p>
      </form>
      <p class="hnote"><a href="/newsletter/unsubscribe${tokenQ}">Unsubscribe from all emails</a></p>
    </div>`,
  });
}

export function unsubscribePage({ subscriber, topics }) {
  return layout({
    path: '/newsletter/unsubscribe',
    title: 'Unsubscribe',
    topics,
    noindex: true,
    body: html`<div class="lg-wrap page page--message">
      <h1 class="h1p">Unsubscribe?</h1>
      <p class="intro">We will stop emailing <strong>${subscriber.email}</strong>.</p>
      <form class="form" method="post" action="/newsletter/unsubscribe?token=${encodeURIComponent(subscriber.token)}">
        <p class="acts"><button class="btn btn--primary" type="submit">Yes, unsubscribe me</button>
        <a class="btn" href="/newsletter/preferences?token=${encodeURIComponent(subscriber.token)}">Change topics instead</a></p>
      </form>
    </div>`,
  });
}

/* ---------- workshops ---------- */

function workshopFacts(w) {
  return html`<dl class="hsteps">
    <div><dt>When</dt><dd>${fmtWeekday(w.starts_at)}, ${fmtTime(w.starts_at)} Malaysia time${w.duration_minutes ? `, ${w.duration_minutes} minutes` : ''}</dd></div>
    <div><dt>Presenter</dt><dd>${w.presenter}${w.presenter_bio ? html`<span class="hsteps__note">${w.presenter_bio}</span>` : ''}</dd></div>
    <div><dt>Format</dt><dd>${w.delivery}<span class="hsteps__note">${w.delivery_details}</span></dd></div>
    <div><dt>Price</dt><dd>${Number(w.price_cents) === 0 ? 'Free' : rm(w.price_cents)}</dd></div>
    <div><dt>Places</dt><dd>${w.capacity}</dd></div>
  </dl>`;
}

export function interestForm({ workshops = [], values = {}, problems = [], selectedId = '' }) {
  const concepts = workshops.filter((w) => w.status === 'concept');
  return html`<form class="form happly" method="post" action="/workshops/interest" novalidate id="interest">
    ${errorList(problems)}
    <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    ${concepts.length > 1
      ? html`<div class="field"><label for="wi-workshop">Which workshop?</label>
          <select class="select" id="wi-workshop" name="workshop_id">
            <option value="">Any of them</option>
            ${concepts.map((w) => html`<option value="${w.id}"${selected(String(selectedId || values.workshop_id) === String(w.id))}>${w.title}</option>`)}
          </select></div>`
      : concepts.length === 1
        ? html`<input type="hidden" name="workshop_id" value="${concepts[0].id}">`
        : ''}
    <div class="field"><label for="wi-email">Email address</label>
      <input class="input" id="wi-email" type="email" name="email" required autocomplete="email" value="${values.email || ''}"></div>
    <div class="field"><label for="wi-name">Name <span class="hint">(optional)</span></label>
      <input class="input" id="wi-name" type="text" name="name" autocomplete="name" maxlength="120" value="${values.name || ''}"></div>
    <div class="field"><label for="wi-q">What would you want answered? <span class="hint">(optional; please do not include private details about a dispute)</span></label>
      <textarea class="textarea" id="wi-q" name="question" rows="4" maxlength="1000">${values.question || ''}</textarea></div>
    <div class="field"><label for="wi-format">Which format suits you best?</label>
      <select class="select" id="wi-format" name="format_pref">
        <option value="">No preference</option>
        ${Object.entries(FORMAT_PREFS).map(([k, v]) => html`<option value="${k}"${selected(values.format_pref === k)}>${v}</option>`)}
      </select></div>
    <div class="field"><label for="wi-price">What would you expect to pay for a 90 minute live session? <span class="hint">(this helps us decide whether to run it; it is not a commitment)</span></label>
      <select class="select" id="wi-price" name="price_band">
        <option value="">Prefer not to say</option>
        ${Object.entries(PRICE_BANDS).map(([k, v]) => html`<option value="${k}"${selected(values.price_band === k)}>${v}</option>`)}
      </select></div>
    <label class="check check--consent"><input type="checkbox" name="consent" value="1" required${checked(values.consent)}> <span>${CONSENT_INTEREST} <a href="/privacy">Privacy notice</a>.</span></label>
    <label class="check check--consent"><input type="checkbox" name="newsletter" value="1"${checked(values.newsletter)}> <span>Also send me the newsletter. ${CONSENT_NEWSLETTER}</span></label>
    <p><button class="btn btn--primary" type="submit">Register my interest</button></p>
  </form>`;
}

export function workshopsPage({ workshops, topics, values, problems }) {
  const confirmed = workshops.filter((w) => w.status === 'confirmed');
  const concepts = workshops.filter((w) => w.status === 'concept');
  return layout({
    path: '/workshops',
    title: 'Workshops',
    description: 'Practical sessions on the legal questions our readers ask most. Register your interest and help shape the first one.',
    topics,
    body: html`${pageHead({
        title: 'Workshops',
        intro: 'Our court updates stay free. Workshops go further on one subject, with time for questions. We only advertise a session once its presenter, date, price and format are confirmed.',
      })}

      ${confirmed.length
        ? hsec({
            label: 'Booking',
            heading: 'Open for booking',
            id: 'wk-open',
            body: html`<ul class="wklist">
              ${confirmed.map((w) => html`<li class="wk wk--confirmed">
                <h3><a href="/workshops/${w.slug}">${w.title}</a></h3>
                <p>${w.summary}</p>
                ${workshopFacts(w)}
                <p class="acts"><a class="btn btn--primary" href="/workshops/${w.slug}">Details and booking</a></p>
              </li>`)}
            </ul>`,
          })
        : ''}

      ${concepts.length
        ? hsec({
            label: 'Proposed',
            heading: 'Being planned',
            id: 'wk-planned',
            body: html`<ul class="wklist">
              ${concepts.map((w) => html`<li class="wk">
                <p class="wk__tag">Proposed. Not yet scheduled.</p>
                <h3>${w.title}</h3>
                <p>${w.summary}</p>
                ${w.description ? html`<div class="prose prose--small">${raw(renderText(w.description))}</div>` : ''}
                <p class="hnote">No date, presenter or price has been set. If enough readers want this, we will confirm the details and write to everyone who registered.</p>
              </li>`)}
            </ul>`,
          })
        : ''}

      ${hsec({
        label: 'Register',
        heading: concepts.length ? 'Tell us if you would come' : 'Tell us what you would come to',
        id: 'wk-interest',
        cls: 'hsec--last',
        body: html`<p>${concepts.length ? 'Registering is free and does not commit you to anything.' : 'We have not announced a workshop yet. Tell us which questions you would want covered, and we will write to you when one is confirmed.'}</p>
          ${interestForm({ workshops, values, problems })}`,
      })}`,
  });
}

export function workshopPage({ workshop: w, topics, seatsLeft, values = {}, problems = [] }) {
  const confirmed = w.status === 'confirmed';
  return layout({
    path: `/workshops/${w.slug}`,
    title: w.title,
    description: w.summary,
    topics,
    body: html`${pageHead({ crumb: html`<a href="/workshops">Workshops</a>`, title: w.title, intro: w.summary })}
      ${confirmed
        ? html`${hsec({
              label: 'Details',
              heading: 'What it covers',
              id: 'wk-scope',
              body: html`${workshopFacts(w)}
                <div class="prose">${raw(renderText(w.scope))}${w.description ? raw(renderText(w.description)) : ''}</div>
                <p class="hnote">Workshops give general information and education. They are not legal advice on your situation.</p>`,
            })}
            ${hsec({
              label: 'Booking',
              heading: 'Request a place',
              id: 'wk-book',
              cls: 'hsec--last',
              body: seatsLeft > 0
                ? html`<form class="form happly" method="post" action="/workshops/${w.slug}/book" novalidate>
                    ${errorList(problems)}
                    <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
                    <div class="field"><label for="bk-name">Name</label><input class="input" id="bk-name" type="text" name="name" required autocomplete="name" maxlength="120" value="${values.name || ''}"></div>
                    <div class="field"><label for="bk-email">Email address</label><input class="input" id="bk-email" type="email" name="email" required autocomplete="email" value="${values.email || ''}"></div>
                    <label class="check check--consent"><input type="checkbox" name="consent" value="1" required${checked(values.consent)}> <span>I agree that Lawgistics Malaysia may store these details to manage my booking and email me about this workshop. <a href="/privacy">Privacy notice</a>.</span></label>
                    <p><button class="btn btn--primary" type="submit">Request a place</button></p>
                    <p class="hnote">${Number(w.price_cents) > 0 ? 'No payment is taken on this page. Your place is confirmed when payment is received; you will see how to pay on the next screen.' : 'This session is free.'} ${seatsLeft} ${seatsLeft === 1 ? 'place' : 'places'} left.</p>
                  </form>`
                : html`<div class="empty"><p>This workshop is full. <a href="/workshops#interest">Register your interest</a> and we will tell you about the next one.</p></div>`,
            })}`
        : hsec({
            label: 'Proposed',
            heading: 'Not yet scheduled',
            id: 'wk-concept',
            cls: 'hsec--last',
            body: html`<p class="wk__tag">Proposed. Not yet scheduled.</p>
              ${w.description ? html`<div class="prose">${raw(renderText(w.description))}</div>` : ''}
              <p class="acts"><a class="btn btn--primary" href="/workshops#interest">Register your interest</a></p>`,
          })}`,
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

export function legalHelpPage({ topics, settings, values = {}, problems = [] }) {
  const open = settings.help_enabled === '1' && settings.help_recipient;
  const share = open && settings.introductions_enabled === '1';
  return layout({
    path: '/legal-help',
    title: 'Need legal help?',
    description: 'Lawgistics is a publication and does not give legal advice. Here is where to turn if you need help with your own situation.',
    topics,
    body: html`${pageHead({
        title: 'Need legal help?',
        intro: 'Reading about the law is not the same as getting advice on your situation. Nothing on this site is legal advice, and we cannot tell you what to do about a dispute through an article, an email or a comment.',
      })}
      ${hsec({
        label: 'Where to turn',
        heading: 'Places that can help',
        id: 'lh-places',
        body: html`<ul class="hublist">${HELP_PLACES.map(([name, what]) => html`<li><div><b>${name}</b><span>${what}</span></div></li>`)}</ul>
          <p class="hnote">Eligibility rules and claim limits change. Check with each body directly. If you have a deadline, such as a court date or a time limit to bring a claim, speak to a lawyer promptly.</p>`,
      })}
      ${hsec({
        label: 'Enquiries',
        heading: 'Ask to be put in touch with a lawyer',
        id: 'lh-form',
        cls: 'hsec--last',
        body: open
          ? html`<dl class="hsteps">
                <div><dt>Who receives this</dt><dd>${settings.help_recipient}</dd></div>
                <div><dt>What happens next</dt><dd>${settings.help_process || 'Someone will read your message and reply by email. A reply is not legal advice and does not make anyone your lawyer.'}</dd></div>
                <div><dt>Sharing</dt><dd>${share ? 'Your details are passed to a lawyer or law firm only if you tick the second box below.' : 'Your details are not passed to any law firm or other third party.'}</dd></div>
                <div><dt>Money</dt><dd>Sending an enquiry is free. Lawgistics is not paid for introductions.</dd></div>
              </dl>
              <form class="form happly" method="post" action="/legal-help" novalidate>
                ${errorList(problems)}
                <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
                <div class="field"><label for="lh-name">Name</label><input class="input" id="lh-name" type="text" name="name" required autocomplete="name" maxlength="120" value="${values.name || ''}"></div>
                <div class="field"><label for="lh-email">Email address</label><input class="input" id="lh-email" type="email" name="email" required autocomplete="email" value="${values.email || ''}"></div>
                <div class="field"><label for="lh-phone">Phone <span class="hint">(optional)</span></label><input class="input" id="lh-phone" type="tel" name="phone" autocomplete="tel" maxlength="40" value="${values.phone || ''}"></div>
                <div class="field"><label for="lh-topic">What is it about?</label>
                  <select class="select" id="lh-topic" name="topic"><option value="">Something else</option>${TOPICS.map((t) => html`<option value="${t.slug}"${selected(values.topic === t.slug)}>${t.name}</option>`)}</select></div>
                <div class="field"><label for="lh-msg">What do you need help with? <span class="hint">(a short outline is enough; do not send documents, IC numbers or bank details)</span></label>
                  <textarea class="textarea" id="lh-msg" name="message" rows="6" required maxlength="3000">${values.message || ''}</textarea></div>
                <label class="check check--consent"><input type="checkbox" name="consent_contact" value="1" required${checked(values.consent_contact)}> <span>${CONSENT_ENQUIRY} <a href="/privacy">Privacy notice</a>.</span></label>
                ${share ? html`<label class="check check--consent"><input type="checkbox" name="consent_share" value="1"${checked(values.consent_share)}> <span>${CONSENT_SHARE} <span class="hint">(optional)</span></span></label>` : ''}
                <p><button class="btn btn--primary" type="submit">Send enquiry</button></p>
              </form>`
          : html`<div class="empty"><p>We are not taking enquiries through this page at the moment. The organisations listed here can help directly.</p></div>`,
      })}`,
  });
}

/* ---------- static pages ---------- */

function proseePage({ path, title, intro, description, topics, content }) {
  return layout({
    path,
    title,
    description: description || intro,
    topics,
    body: html`${pageHead({ title, intro })}<div class="lg-wrap"><div class="art art--page">${content}</div></div>`,
  });
}

export function aboutPage({ topics, settings }) {
  return proseePage({
    path: '/about',
    title: 'About and editorial standards',
    intro: QUESTION,
    description: 'What Lawgistics court explainers are, how we report court decisions, and how we correct mistakes.',
    topics,
    content: html`
      <h2>What we do</h2>
      <p>Lawgistics reads Malaysian court decisions and explains them for the people they affect: employees, tenants, homebuyers, consumers, families and small business owners. These explainers are free to read.</p>
      <p>We also publish <a href="/can-they-do-that">Can they do that?</a>, a series that answers everyday questions using made-up situations. Those explainers are always labelled as hypothetical.</p>
      <p>For lawyers, and for anyone who wants the decision itself, the <a href="${config.libraryUrl}">case library</a> holds plain-language summaries checked against the full judgments.</p>
      ${settings.org_name ? html`<p>Lawgistics is published by ${settings.org_name}.</p>` : ''}

      <h2>How we report</h2>
      <ul>
        <li><strong>Sources first.</strong> We work from judgments, court releases and legislation wherever we can, and we link to them. When we have had to rely on news reports or commentary, the article says so.</li>
        <li><strong>Allegations are not findings.</strong> Each court update separates what was alleged or argued from what the court found and ordered, and says whether an appeal is possible or pending.</li>
        <li><strong>One case is one case.</strong> A decision turns on its facts. Every article says what the decision does not tell you.</li>
        <li><strong>Care with people.</strong> We check for reporting restrictions, and we do not name children or people the law protects.</li>
        <li><strong>A named person approves every article</strong> after its sources have been checked and it has been reviewed.</li>
      </ul>

      <h2>What we are not</h2>
      <p>We are not your lawyer, and nothing here is legal advice. If you need help with your own situation, see <a href="/legal-help">where to get legal help</a>.</p>

      <h2>Corrections</h2>
      <p>If we get something wrong, we fix it and say so on the article. Corrections and significant updates are listed on our <a href="/corrections">corrections page</a>.${settings.contact_email ? html` To report an error, write to <a href="mailto:${settings.contact_email}">${settings.contact_email}</a>.` : ''}</p>

      <h2>How we are funded</h2>
      <p>Court updates are free. We plan to offer paid workshops on subjects readers ask about most. We do not accept payment for coverage, and we are not paid for introducing readers to lawyers.</p>`,
  });
}

export function privacyPage({ topics, settings }) {
  const org = settings.org_name || 'the publisher of Lawgistics';
  const contact = settings.contact_email;
  return proseePage({
    path: '/privacy',
    title: 'Privacy notice',
    intro: 'We collect as little as we can. This notice explains what, why, and what you can do about it.',
    description: 'What personal data Lawgistics collects from readers of its court explainers, why, and your choices.',
    topics,
    content: html`
      <h2>Who we are</h2>
      <p>This site is operated by ${org}.${contact ? html` You can reach us about your personal data at <a href="mailto:${contact}">${contact}</a>.` : ''}</p>

      <h2>What we collect, and why</h2>
      <ul>
        <li><strong>Newsletter.</strong> Your email address and any topics you choose, so we can send you the newsletter you asked for. We also keep the date you agreed and the wording you agreed to.</li>
        <li><strong>Workshop interest and bookings.</strong> Your email address, and your name, question and preferences if you give them, so we can plan workshops and tell you when one is confirmed. For a booking we also keep your name and the payment reference.</li>
        <li><strong>Legal help enquiries.</strong> Your name, contact details and message, so the recipient named on that page can reply. Please do not send identity card numbers, bank details or documents.</li>
      </ul>
      <p>You do not need to give us any personal data to read our articles.</p>

      <h2>Reader statistics</h2>
      <p>We count page views to understand what readers find useful. These counts are aggregate. We do not record your IP address or browser details with them, and they are never linked to your email address.</p>
      <p>To tell a first visit from a return visit, we set one cookie that holds two dates: the day you first visited and the day you last visited. It contains no identifier. If your browser sends a Do Not Track or Global Privacy Control signal, we do not count your visit or set the cookie.</p>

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

export function correctionsPage({ topics, revisions, settings }) {
  return layout({
    path: '/corrections',
    title: 'Corrections and updates',
    description: 'A running list of corrections and significant updates to Lawgistics court explainers.',
    topics,
    body: html`${pageHead({
        title: 'Corrections and updates',
        intro: html`When we get something wrong, or a case moves on, we change the article and record it here.${settings.contact_email ? html` To report an error, write to <a href="mailto:${settings.contact_email}">${settings.contact_email}</a>.` : ''}`,
      })}
      <div class="lg-wrap listing">
        ${revisions.length
          ? html`<ul class="rel revisions">
              ${revisions.map((r) => html`<li><a href="${articleUrl(r)}">${r.title}</a><small><b>${r.kind === 'correction' ? 'Correction' : 'Update'}, <time datetime="${r.created_at}">${fmtDate(r.created_at)}</time>.</b> ${r.note}</small></li>`)}
            </ul>`
          : html`<div class="empty"><p>No corrections or updates have been recorded.</p></div>`}
      </div>`,
  });
}

export function notFoundPage({ topics }) {
  return layout({
    path: '/404',
    title: 'Page not found',
    topics,
    noindex: true,
    body: html`<div class="lg-wrap page page--message">
      <p class="hsec__label">Not found</p>
      <h1 class="h1p">We could not find that page.</h1>
      <p class="intro">It may have moved, or the address may be mistyped.</p>
      <p class="acts"><a class="btn btn--primary" href="/">Go to the front page</a> <a class="btn" href="${config.libraryUrl}">Search the case library</a></p>
    </div>`,
  });
}

export function errorPage({ topics = [], status, message }) {
  return layout({
    path: '/error',
    title: 'Something went wrong',
    topics,
    noindex: true,
    body: html`<div class="lg-wrap page page--message">
      <p class="hsec__label">Error ${status}</p>
      <h1 class="h1p">${message}</h1>
      <p class="acts"><a class="btn btn--primary" href="/">Go to the front page</a></p>
    </div>`,
  });
}
