import { html, raw } from '../html.js';
import { renderText } from '../markdown.js';
import { config } from '../config.js';
import { layout, errorList, SITE_NAME, TAGLINE, PROMISE, QUESTION, STANDING_NOTE } from './layout.js';
import { TOPICS, TOPIC_BY_SLUG, KINDS, STAGES, SOURCE_TYPES, RECORD_TYPES, PRICE_BANDS, FORMAT_PREFS } from '../constants.js';
import { parseRecord, reliesOnSecondary } from '../workflow.js';
import { fmtDate, fmtDayMonth, fmtYear, fmtWeekday, fmtTime, rm } from '../format.js';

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

function kicker(a, { link = true } = {}) {
  const kind = KINDS[a.kind];
  const t = TOPIC_BY_SLUG[a.topic];
  return html`<p class="kicker${a.kind === 'explainer' ? ' kicker--explainer' : ''}">
    ${link ? html`<a href="/${kind.path}">${kind.label}</a>` : kind.label}${t ? html`<span aria-hidden="true"> / </span>${link ? html`<a href="/topics/${t.slug}">${t.name}</a>` : t.name}` : ''}
  </p>`;
}

/** The "case file" card: the publication's visual signature, built from real case metadata. */
function docket(a, { secondary = false, compact = false } = {}) {
  if (a.kind === 'explainer') {
    return html`<aside class="docket docket--hypothetical${compact ? ' docket--compact' : ''}" aria-label="About this explainer">
      <p class="docket__head">Hypothetical</p>
      <p class="docket__lede">This explainer answers an everyday question using a made-up situation. It does not report a real case or describe a real person.</p>
    </aside>`;
  }
  const stage = STAGES[a.procedural_stage];
  return html`<aside class="docket${compact ? ' docket--compact' : ''}" aria-label="Case details">
    <p class="docket__head">Case file</p>
    <dl class="docket__list">
      ${a.court ? html`<div><dt>Court</dt><dd>${a.court}${a.court_place ? html`<span class="docket__place">, ${a.court_place}</span>` : ''}</dd></div>` : ''}
      ${a.case_name && !compact ? html`<div><dt>Case</dt><dd><cite>${a.case_name}</cite></dd></div>` : ''}
      ${a.case_ref && !compact ? html`<div><dt>Reference</dt><dd>${a.case_ref}</dd></div>` : ''}
      ${a.decision_date ? html`<div><dt>Decided</dt><dd><time datetime="${a.decision_date}">${fmtDate(a.decision_date)}</time></dd></div>` : ''}
      ${stage ? html`<div><dt>Stage</dt><dd><strong class="${stage.open ? 'stage stage--open' : 'stage'}">${stage.label}</strong>${compact ? '' : html`<span class="docket__note">${stage.note}</span>`}</dd></div>` : ''}
    </dl>
    ${compact ? '' : html`<p class="docket__basis">${secondary ? 'Reported from secondary coverage. We have not read the judgment.' : 'Reported from the decision itself.'}</p>`}
  </aside>`;
}

function storyRow(a) {
  return html`<li class="row">
    <p class="row__date"><time datetime="${a.published_at}"><span>${fmtDayMonth(a.published_at)}</span> ${fmtYear(a.published_at)}</time></p>
    <div class="row__main">
      ${kicker(a)}
      <h3 class="row__title"><a href="${articleUrl(a)}">${a.title}</a></h3>
      <p class="row__dek">${a.dek}</p>
    </div>
  </li>`;
}

export function newsletterForm({ values = {}, problems = [], src = '/', mode = 'full', idPrefix = 'nl' } = {}) {
  const chosen = [].concat(values.topics || []);
  return html`<form class="form form--newsletter" method="post" action="/newsletter/subscribe" novalidate>
    ${errorList(problems)}
    <input type="hidden" name="src" value="${src}">
    <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    <div class="field">
      <label for="${idPrefix}-email">Email address</label>
      <input id="${idPrefix}-email" type="email" name="email" required autocomplete="email" inputmode="email" value="${values.email || ''}" placeholder="you@example.com">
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
    <button class="btn" type="submit">Subscribe</button>
  </form>`;
}

function newsletterBlock({ src, heading = PROMISE, idPrefix }) {
  return html`<section class="signup" aria-labelledby="${idPrefix}-h">
    <div class="wrap signup__grid">
      <div>
        <p class="eyebrow">The newsletter</p>
        <h2 class="signup__title" id="${idPrefix}-h">${heading}</h2>
        <p class="signup__text">A short email when there is something worth knowing: what the court did, what it means in plain language, and what it does not mean. Free.</p>
      </div>
      ${newsletterForm({ src, mode: 'compact', idPrefix })}
    </div>
  </section>`;
}

/* ---------- home ---------- */

export function homePage({ lead, updates, explainers, topics }) {
  const empty = !lead;
  const body = empty
    ? html`<section class="wrap empty">
        <p class="eyebrow">First edition in preparation</p>
        <h1 class="display">${QUESTION}</h1>
        <p class="lede">Our first court updates are being checked against their sources. Subscribe and we will send them to you when they are published.</p>
      </section>
      ${newsletterBlock({ src: '/', idPrefix: 'home' })}`
    : html`<section class="lead" aria-labelledby="lead-title">
        <div class="wrap lead__grid">
          <div class="lead__main">
            ${kicker(lead)}
            ${lead.hook ? html`<p class="hook">${lead.hook}</p>` : ''}
            <h1 class="lead__title" id="lead-title"><a href="${articleUrl(lead)}">${lead.title}</a></h1>
            <p class="lead__dek">${lead.dek}</p>
            <p class="lead__meta"><time datetime="${lead.published_at}">${fmtDate(lead.published_at)}</time> <a class="more" href="${articleUrl(lead)}">Read the update</a></p>
          </div>
          <div class="lead__side">
            ${lead.image_path
              ? html`<figure class="lead__figure"><img src="${lead.image_path}" alt="${lead.image_alt}" width="800" height="1000"><figcaption>${lead.image_credit}</figcaption></figure>`
              : docket(lead, { compact: true })}
          </div>
        </div>
      </section>

      ${updates.length
        ? html`<section class="band" aria-labelledby="latest-h">
            <div class="wrap band__grid">
              <header class="band__head">
                <h2 class="band__title" id="latest-h">From the courts</h2>
                <p>Recent Malaysian decisions and hearings, with what was decided kept separate from what was only alleged or argued.</p>
                <a class="more" href="/court-updates">All court updates</a>
              </header>
              <ol class="rows">${updates.map(storyRow)}</ol>
            </div>
          </section>`
        : ''}

      ${explainers.length
        ? html`<section class="ctdt" aria-labelledby="ctdt-h">
            <div class="wrap">
              <header class="ctdt__head">
                <h2 class="ctdt__title" id="ctdt-h">Can they do that?</h2>
                <p>Everyday questions, answered with the law as it generally stands. These are hypotheticals, not reports of real cases.</p>
              </header>
              <ul class="ctdt__list">
                ${explainers.map((a) => html`<li><a href="${articleUrl(a)}"><span class="ctdt__q">${a.title}</span><span class="ctdt__topic">${topicName(a.topic)}</span></a></li>`)}
              </ul>
              <a class="more more--light" href="/can-they-do-that">All explainers</a>
            </div>
          </section>`
        : ''}

      ${newsletterBlock({ src: '/', idPrefix: 'home' })}

      ${topics.length
        ? html`<section class="band band--topics" aria-labelledby="topics-h">
            <div class="wrap band__grid">
              <header class="band__head"><h2 class="band__title" id="topics-h">By topic</h2></header>
              <ul class="topics">
                ${topics.map((slug) => html`<li><a href="/topics/${slug}"><span class="topics__name">${topicName(slug)}</span><span class="topics__blurb">${TOPIC_BY_SLUG[slug].blurb}</span></a></li>`)}
              </ul>
            </div>
          </section>`
        : ''}`;

  return layout({
    path: '/',
    topics,
    description: `${TAGLINE} ${PROMISE}`,
    body: html`${body}
      <section class="about-strip" aria-labelledby="about-h">
        <div class="wrap about-strip__grid">
          <h2 class="about-strip__title" id="about-h">What Lawgistics is</h2>
          <div class="about-strip__text">
            <p>An independent publication that reads Malaysian court decisions and explains them for the people they affect: employees, tenants, buyers, families and small business owners.</p>
            <p>We say what happened, what the court decided, and where the limits are. We do not give legal advice, and we do not treat one case as a rule for everyone. <a href="/about">How we report</a>.</p>
          </div>
        </div>
      </section>`,
    ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: config.siteUrl, description: `${TAGLINE} ${STANDING_NOTE}`, inLanguage: 'en-MY' },
  });
}

/* ---------- listings ---------- */

export function listingPage({ path, title, intro, articles, topics, eyebrow = '', page = 1, hasMore = false, explainer = false }) {
  return layout({
    path,
    title,
    description: intro,
    topics,
    body: html`<section class="wrap listing${explainer ? ' listing--explainer' : ''}">
      <header class="listing__head">
        ${eyebrow ? html`<p class="eyebrow">${eyebrow}</p>` : ''}
        <h1 class="display">${title}</h1>
        <p class="lede">${intro}</p>
      </header>
      ${articles.length
        ? html`<ol class="rows rows--wide">${articles.map(storyRow)}</ol>`
        : html`<p class="empty-note">Nothing published here yet.</p>`}
      ${page > 1 || hasMore
        ? html`<nav class="pager" aria-label="Pages">
            ${page > 1 ? html`<a class="more" href="${path}${page > 2 ? `?page=${page - 1}` : ''}" rel="prev">Newer</a>` : html`<span></span>`}
            ${hasMore ? html`<a class="more" href="${path}?page=${page + 1}" rel="next">Older</a>` : ''}
          </nav>`
        : ''}
    </section>
    ${newsletterBlock({ src: path, idPrefix: 'list' })}`,
  });
}

/* ---------- article ---------- */

const SECTION_LABELS = {
  court_update: { what: 'What happened', decision: 'What the court decided', decisionOpen: 'Where the case stands', why: 'Why it matters', limits: 'What this does not tell you' },
  explainer: { what: 'The situation', decision: 'The general position', why: 'Why it matters', limits: 'What could change the answer' },
};

function section(label, bodyHtml, { id, cls = '' } = {}) {
  return html`<section class="sec ${cls}" aria-labelledby="${id}">
    <h2 class="sec__label" id="${id}">${label}</h2>
    <div class="sec__body prose">${bodyHtml}</div>
  </section>`;
}

function nextStep(a, path) {
  const text = a.next_step_text;
  if (a.next_step_kind === 'workshop') {
    return html`<aside class="next" aria-label="Next step">
      <p class="eyebrow">A next step</p>
      <p class="next__text">${text || 'We are planning a practical workshop on questions like this one. Tell us if you would come, and what you would want covered.'}</p>
      <a class="btn" href="/workshops">Register your interest</a>
    </aside>`;
  }
  if (a.next_step_kind === 'help') {
    return html`<aside class="next" aria-label="Next step">
      <p class="eyebrow">A next step</p>
      <p class="next__text">${text || 'If you are dealing with a situation like this, general information only goes so far.'}</p>
      <a class="btn" href="/legal-help">Where to get legal help</a>
    </aside>`;
  }
  if (a.next_step_kind === 'newsletter') {
    return html`<aside class="next next--form" aria-label="Next step">
      <p class="eyebrow">A next step</p>
      <p class="next__text">${text || PROMISE}</p>
      ${newsletterForm({ src: path, mode: 'compact', idPrefix: 'next' })}
    </aside>`;
  }
  return text ? html`<aside class="next" aria-label="Next step"><p class="eyebrow">A next step</p><p class="next__text">${text}</p></aside>` : '';
}

export function articlePage({ article: a, sources, revisions, related, topics, preview = null }) {
  const path = articleUrl(a);
  const labels = SECTION_LABELS[a.kind];
  const stage = STAGES[a.procedural_stage];
  const secondary = reliesOnSecondary(a, sources);
  const record = a.kind === 'court_update' ? parseRecord(a.record).items : [];
  const updated = a.published_at && a.updated_at && a.updated_at.slice(0, 10) > a.published_at.slice(0, 10) && revisions.length;
  const isExplainer = a.kind === 'explainer';

  const body = html`<article class="article${isExplainer ? ' article--explainer' : ''}">
    <header class="article__head">
      <div class="wrap article__headgrid">
        <div class="article__headmain">
          ${kicker(a)}
          ${a.hook ? html`<p class="hook">${a.hook}</p>` : ''}
          <h1 class="article__title">${a.title}</h1>
          <p class="article__dek">${a.dek}</p>
          <p class="byline">
            ${a.author ? html`<span>By ${a.author}</span>` : ''}
            ${a.published_at ? html`<span>Published <time datetime="${a.published_at}">${fmtDate(a.published_at)}</time></span>` : html`<span>Not yet published</span>`}
            ${updated ? html`<span>Updated <time datetime="${a.updated_at}">${fmtDate(a.updated_at)}</time></span>` : ''}
          </p>
        </div>
        <div class="article__headside">${docket(a, { secondary })}</div>
      </div>
    </header>

    ${a.image_path
      ? html`<figure class="article__figure wrap"><img src="${a.image_path}" alt="${a.image_alt}" width="1600" height="900"><figcaption>${a.image_credit}</figcaption></figure>`
      : ''}

    <div class="wrap article__body">
      ${isExplainer ? html`<p class="callout callout--hypothetical"><strong>This is a hypothetical explainer.</strong> It describes the law in general terms. It is not a report of a real case, and it is not legal advice.</p>` : ''}
      ${!isExplainer && stage?.open ? html`<p class="callout callout--open"><strong>${stage.label}.</strong> ${stage.note}</p>` : ''}

      ${section(labels.what, raw(renderText(a.what_happened)), { id: 's-what' })}
      ${section(!isExplainer && stage?.open ? labels.decisionOpen : labels.decision, raw(renderText(a.decision)), { id: 's-decision' })}

      ${record.length
        ? html`<section class="sec sec--record" aria-labelledby="s-record">
            <h2 class="sec__label" id="s-record">The record</h2>
            <div class="sec__body">
              <p class="sec__hint">What was claimed is not the same as what a court found. Each line is labelled.</p>
              <ul class="record">
                ${record.map((r) => html`<li class="record__item record__item--${r.type}"><span class="record__type">${RECORD_TYPES[r.type]}</span><span class="record__text">${r.text}</span></li>`)}
              </ul>
            </div>
          </section>`
        : ''}

      ${section(labels.why, raw(renderText(a.why_it_matters)), { id: 's-why' })}
      ${section(labels.limits, raw(renderText(a.limits)), { id: 's-limits', cls: 'sec--limits' })}

      <section class="sec sec--sources" aria-labelledby="s-sources">
        <h2 class="sec__label" id="s-sources">Sources</h2>
        <div class="sec__body">
          ${secondary && !isExplainer
            ? html`<p class="callout callout--secondary"><strong>A limit on this report.</strong> It relies on secondary coverage of the case. We have not been able to read the judgment itself, so details may be incomplete.</p>`
            : ''}
          <ul class="sources">
            ${sources.map((s) => html`<li><span class="sources__type">${SOURCE_TYPES[s.source_type]?.label || 'Source'}</span>${s.url ? html`<a href="${s.url}" rel="noopener">${s.title}</a>` : html`<span>${s.title}</span>`}</li>`)}
          </ul>
        </div>
      </section>

      ${revisions.length
        ? html`<section class="sec sec--revisions" aria-labelledby="s-rev">
            <h2 class="sec__label" id="s-rev">Corrections and updates</h2>
            <div class="sec__body">
              <ul class="revisions">
                ${revisions.map((r) => html`<li><strong>${r.kind === 'correction' ? 'Correction' : 'Update'}, <time datetime="${r.created_at}">${fmtDate(r.created_at)}</time>.</strong> ${r.note}</li>`)}
              </ul>
            </div>
          </section>`
        : ''}

      <div class="sec sec--next"><div class="sec__label" aria-hidden="true"></div><div class="sec__body">${nextStep(a, path)}
        <p class="disclaimer">${STANDING_NOTE} This is general information: laws change, and courts decide each case on its own facts. <a href="/legal-help">Where to get legal help</a>. Spotted an error? <a href="/corrections">Tell us</a>.</p>
      </div></div>
    </div>
  </article>

  ${related.length
    ? html`<section class="band" aria-labelledby="rel-h">
        <div class="wrap band__grid">
          <header class="band__head"><h2 class="band__title" id="rel-h">Keep reading</h2></header>
          <ol class="rows">${related.map(storyRow)}</ol>
        </div>
      </section>`
    : ''}
  ${a.next_step_kind === 'newsletter' ? '' : newsletterBlock({ src: path, idPrefix: 'art' })}`;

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
          '@type': isExplainer ? 'Article' : 'NewsArticle',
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

export function newsletterPage({ topics, values, problems, status = 200 }) {
  return layout({
    path: '/newsletter',
    title: 'Newsletter',
    description: PROMISE,
    topics,
    body: html`<section class="wrap page page--split">
      <header class="page__head">
        <p class="eyebrow">The newsletter</p>
        <h1 class="display">${PROMISE}</h1>
        <p class="lede">A short email when there is something worth knowing. Free, and you can leave whenever you like.</p>
        <dl class="promise">
          <div><dt>What you get</dt><dd>The court updates and explainers we publish, selected and summarised so you can read them in a few minutes.</dd></div>
          <div><dt>How often</dt><dd>When there is something useful to say. We will not email you every day.</dd></div>
          <div><dt>What you will not get</dt><dd>Legal advice, sales pressure, or your address passed to anyone else.</dd></div>
        </dl>
      </header>
      <div class="page__form">${newsletterForm({ values, problems, src: values?.src || '/newsletter', mode: 'full', idPrefix: 'page' })}</div>
    </section>`,
  });
}

export function messagePage({ path, title, heading, paragraphs = [], topics, action = null, noindex = true, extra = '' }) {
  return layout({
    path,
    title,
    topics,
    noindex,
    body: html`<section class="wrap page page--message">
      <h1 class="display display--sm" tabindex="-1">${heading}</h1>
      ${paragraphs.map((p) => html`<p class="lede">${p}</p>`)}
      ${extra}
      ${action ? html`<p><a class="btn" href="${action.href}">${action.label}</a></p>` : ''}
    </section>`,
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
    body: html`<section class="wrap page page--narrow">
      <p class="eyebrow">Newsletter</p>
      <h1 class="display display--sm">Your preferences</h1>
      ${saved ? html`<p class="form-ok" role="status">Saved. Your preferences have been updated.</p>` : ''}
      <p class="lede">Subscribed as <strong>${subscriber.email}</strong>.</p>
      <form class="form" method="post" action="/newsletter/preferences${tokenQ}">
        <fieldset class="field">
          <legend>Topics you want to hear about <span class="hint">Leave all blank for everything.</span></legend>
          <div class="checks">
            ${TOPICS.map((t) => html`<label class="check"><input type="checkbox" name="topics" value="${t.slug}"${checked(chosen.includes(t.slug))}> <span>${t.name}</span></label>`)}
          </div>
        </fieldset>
        <button class="btn" type="submit">Save preferences</button>
      </form>
      <p class="page__aside"><a href="/newsletter/unsubscribe${tokenQ}">Unsubscribe from all emails</a></p>
    </section>`,
  });
}

export function unsubscribePage({ subscriber, topics }) {
  return layout({
    path: '/newsletter/unsubscribe',
    title: 'Unsubscribe',
    topics,
    noindex: true,
    body: html`<section class="wrap page page--narrow">
      <p class="eyebrow">Newsletter</p>
      <h1 class="display display--sm">Unsubscribe?</h1>
      <p class="lede">We will stop emailing <strong>${subscriber.email}</strong>.</p>
      <form class="form" method="post" action="/newsletter/unsubscribe?token=${encodeURIComponent(subscriber.token)}">
        <button class="btn" type="submit">Yes, unsubscribe me</button>
        <a class="more" href="/newsletter/preferences?token=${encodeURIComponent(subscriber.token)}">Change topics instead</a>
      </form>
    </section>`,
  });
}

/* ---------- workshops ---------- */

function workshopFacts(w) {
  return html`<dl class="facts">
    <div><dt>When</dt><dd>${fmtWeekday(w.starts_at)}, ${fmtTime(w.starts_at)} Malaysia time${w.duration_minutes ? `, ${w.duration_minutes} minutes` : ''}</dd></div>
    <div><dt>Presenter</dt><dd>${w.presenter}${w.presenter_bio ? html`<span class="facts__note">${w.presenter_bio}</span>` : ''}</dd></div>
    <div><dt>Format</dt><dd>${w.delivery}<span class="facts__note">${w.delivery_details}</span></dd></div>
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
          <select id="wi-workshop" name="workshop_id">
            <option value="">Any of them</option>
            ${concepts.map((w) => html`<option value="${w.id}"${selected(String(selectedId || values.workshop_id) === String(w.id))}>${w.title}</option>`)}
          </select></div>`
      : concepts.length === 1
        ? html`<input type="hidden" name="workshop_id" value="${concepts[0].id}">`
        : ''}
    <div class="field"><label for="wi-email">Email address</label>
      <input id="wi-email" type="email" name="email" required autocomplete="email" value="${values.email || ''}"></div>
    <div class="field"><label for="wi-name">Name <span class="hint">Optional</span></label>
      <input id="wi-name" type="text" name="name" autocomplete="name" maxlength="120" value="${values.name || ''}"></div>
    <div class="field"><label for="wi-q">What would you want answered? <span class="hint">Optional. Please do not include private details about a dispute.</span></label>
      <textarea id="wi-q" name="question" rows="4" maxlength="1000">${values.question || ''}</textarea></div>
    <div class="field"><label for="wi-format">Which format suits you best?</label>
      <select id="wi-format" name="format_pref">
        <option value="">No preference</option>
        ${Object.entries(FORMAT_PREFS).map(([k, v]) => html`<option value="${k}"${selected(values.format_pref === k)}>${v}</option>`)}
      </select></div>
    <div class="field"><label for="wi-price">What would you expect to pay for a 90 minute live session? <span class="hint">This helps us decide whether to run it. It is not a commitment.</span></label>
      <select id="wi-price" name="price_band">
        <option value="">Prefer not to say</option>
        ${Object.entries(PRICE_BANDS).map(([k, v]) => html`<option value="${k}"${selected(values.price_band === k)}>${v}</option>`)}
      </select></div>
    <label class="check check--consent"><input type="checkbox" name="consent" value="1" required${checked(values.consent)}> <span>${CONSENT_INTEREST} <a href="/privacy">Privacy notice</a>.</span></label>
    <label class="check"><input type="checkbox" name="newsletter" value="1"${checked(values.newsletter)}> <span>Also send me the newsletter. ${CONSENT_NEWSLETTER}</span></label>
    <button class="btn" type="submit">Register my interest</button>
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
    body: html`<section class="wrap page">
      <header class="page__head page__head--wide">
        <p class="eyebrow">Workshops</p>
        <h1 class="display">Practical sessions on the questions you keep asking.</h1>
        <p class="lede">Our court updates stay free. Workshops go further on one subject, with time for questions. We only advertise a session once its presenter, date, price and format are confirmed.</p>
      </header>

      ${confirmed.length
        ? html`<h2 class="page__h2">Open for booking</h2>
            <ul class="workshops">
              ${confirmed.map((w) => html`<li class="workshop workshop--confirmed">
                <h3 class="workshop__title"><a href="/workshops/${w.slug}">${w.title}</a></h3>
                <p>${w.summary}</p>
                ${workshopFacts(w)}
                <a class="btn" href="/workshops/${w.slug}">Details and booking</a>
              </li>`)}
            </ul>`
        : ''}

      ${concepts.length
        ? html`<h2 class="page__h2">Being planned</h2>
            <ul class="workshops">
              ${concepts.map((w) => html`<li class="workshop">
                <p class="tag">Proposed. Not yet scheduled.</p>
                <h3 class="workshop__title">${w.title}</h3>
                <p>${w.summary}</p>
                ${w.description ? html`<div class="prose">${raw(renderText(w.description))}</div>` : ''}
                <p class="workshop__note">No date, presenter or price has been set. If enough readers want this, we will confirm the details and write to everyone who registered.</p>
              </li>`)}
            </ul>`
        : ''}

      <div class="page--split page__interest">
        <div>
          <h2 class="page__h2">${concepts.length ? 'Tell us if you would come' : 'Tell us what you would come to'}</h2>
          <p>${concepts.length ? 'Registering is free and does not commit you to anything.' : 'We have not announced a workshop yet. Tell us which questions you would want covered, and we will write to you when one is confirmed.'}</p>
        </div>
        ${interestForm({ workshops, values, problems })}
      </div>
    </section>`,
  });
}

export function workshopPage({ workshop: w, topics, seatsLeft, values = {}, problems = [] }) {
  const confirmed = w.status === 'confirmed';
  return layout({
    path: `/workshops/${w.slug}`,
    title: w.title,
    description: w.summary,
    topics,
    body: html`<section class="wrap page">
      <header class="page__head page__head--wide">
        <p class="eyebrow"><a href="/workshops">Workshops</a></p>
        <h1 class="display display--sm">${w.title}</h1>
        <p class="lede">${w.summary}</p>
      </header>
      ${confirmed
        ? html`${workshopFacts(w)}
            <div class="page--split">
              <div class="prose">
                <h2>What it covers</h2>
                ${raw(renderText(w.scope))}
                ${w.description ? raw(renderText(w.description)) : ''}
                <p class="disclaimer">Workshops give general information and education. They are not legal advice on your situation.</p>
              </div>
              <div>
                <h2 class="page__h2">Request a place</h2>
                ${seatsLeft > 0
                  ? html`<form class="form" method="post" action="/workshops/${w.slug}/book" novalidate>
                      ${errorList(problems)}
                      <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
                      <div class="field"><label for="bk-name">Name</label><input id="bk-name" type="text" name="name" required autocomplete="name" maxlength="120" value="${values.name || ''}"></div>
                      <div class="field"><label for="bk-email">Email address</label><input id="bk-email" type="email" name="email" required autocomplete="email" value="${values.email || ''}"></div>
                      <label class="check check--consent"><input type="checkbox" name="consent" value="1" required${checked(values.consent)}> <span>I agree that Lawgistics Malaysia may store these details to manage my booking and email me about this workshop. <a href="/privacy">Privacy notice</a>.</span></label>
                      <button class="btn" type="submit">Request a place</button>
                      <p class="hint">${Number(w.price_cents) > 0 ? 'No payment is taken on this page. Your place is confirmed when payment is received; you will see how to pay on the next screen.' : 'This session is free.'} ${seatsLeft} ${seatsLeft === 1 ? 'place' : 'places'} left.</p>
                    </form>`
                  : html`<p class="callout">This workshop is full. <a href="/workshops#interest">Register your interest</a> and we will tell you about the next one.</p>`}
              </div>
            </div>`
        : html`<p class="tag">Proposed. Not yet scheduled.</p>
            ${w.description ? html`<div class="prose">${raw(renderText(w.description))}</div>` : ''}
            <p><a class="btn" href="/workshops#interest">Register your interest</a></p>`}
    </section>`,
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
    description: 'Lawgistics Malaysia is a publication and does not give legal advice. Here is where to turn if you need help with your own situation.',
    topics,
    body: html`<section class="wrap page">
      <header class="page__head page__head--wide">
        <p class="eyebrow">Legal help</p>
        <h1 class="display">Reading about the law is not the same as getting advice on your situation.</h1>
        <p class="lede">Lawgistics Malaysia is a publication. Nothing on this site is legal advice, and we cannot tell you what to do about a dispute through an article, an email or a comment.</p>
      </header>
      <div class="page--split">
        <div>
          <h2 class="page__h2">Places that can help</h2>
          <ul class="places">${HELP_PLACES.map(([name, what]) => html`<li><strong>${name}</strong><span>${what}</span></li>`)}</ul>
          <p class="hint">Eligibility rules and claim limits change. Check with each body directly. If you have a deadline, such as a court date or a time limit to bring a claim, speak to a lawyer promptly.</p>
        </div>
        <div>
          <h2 class="page__h2">Ask to be put in touch with a lawyer</h2>
          ${open
            ? html`<div class="disclosure">
                <h3>Before you write</h3>
                <dl>
                  <div><dt>Who receives this</dt><dd>${settings.help_recipient}</dd></div>
                  <div><dt>What happens next</dt><dd>${settings.help_process || 'Someone will read your message and reply by email. A reply is not legal advice and does not make anyone your lawyer.'}</dd></div>
                  <div><dt>Sharing</dt><dd>${share ? 'Your details are passed to a lawyer or law firm only if you tick the second box below.' : 'Your details are not passed to any law firm or other third party.'}</dd></div>
                  <div><dt>Money</dt><dd>Sending an enquiry is free. Lawgistics Malaysia is not paid for introductions.</dd></div>
                </dl>
              </div>
              <form class="form" method="post" action="/legal-help" novalidate>
                ${errorList(problems)}
                <div class="hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
                <div class="field"><label for="lh-name">Name</label><input id="lh-name" type="text" name="name" required autocomplete="name" maxlength="120" value="${values.name || ''}"></div>
                <div class="field"><label for="lh-email">Email address</label><input id="lh-email" type="email" name="email" required autocomplete="email" value="${values.email || ''}"></div>
                <div class="field"><label for="lh-phone">Phone <span class="hint">Optional</span></label><input id="lh-phone" type="tel" name="phone" autocomplete="tel" maxlength="40" value="${values.phone || ''}"></div>
                <div class="field"><label for="lh-topic">What is it about?</label>
                  <select id="lh-topic" name="topic"><option value="">Something else</option>${TOPICS.map((t) => html`<option value="${t.slug}"${selected(values.topic === t.slug)}>${t.name}</option>`)}</select></div>
                <div class="field"><label for="lh-msg">What do you need help with? <span class="hint">A short outline is enough. Do not send documents, IC numbers or bank details.</span></label>
                  <textarea id="lh-msg" name="message" rows="6" required maxlength="3000">${values.message || ''}</textarea></div>
                <label class="check check--consent"><input type="checkbox" name="consent_contact" value="1" required${checked(values.consent_contact)}> <span>${CONSENT_ENQUIRY} <a href="/privacy">Privacy notice</a>.</span></label>
                ${share ? html`<label class="check"><input type="checkbox" name="consent_share" value="1"${checked(values.consent_share)}> <span>${CONSENT_SHARE} <span class="hint">Optional.</span></span></label>` : ''}
                <button class="btn" type="submit">Send enquiry</button>
              </form>`
            : html`<p class="callout">We are not taking enquiries through this page at the moment. The organisations listed here can help directly.</p>`}
        </div>
      </div>
    </section>`,
  });
}

/* ---------- static pages ---------- */

export function aboutPage({ topics, settings }) {
  return layout({
    path: '/about',
    title: 'About and editorial standards',
    description: 'What Lawgistics Malaysia is, how we report court decisions, and how we correct mistakes.',
    topics,
    body: html`<section class="wrap page">
      <header class="page__head page__head--wide">
        <p class="eyebrow">About</p>
        <h1 class="display">${QUESTION}</h1>
      </header>
      <div class="longform prose">
        <h2>What we do</h2>
        <p>Lawgistics Malaysia reads Malaysian court decisions and explains them for the people they affect: employees, tenants, homebuyers, consumers, families and small business owners. Our court updates are free to read.</p>
        <p>We also publish <a href="/can-they-do-that">Can they do that?</a>, a series that answers everyday questions using made-up situations. Those explainers are always labelled as hypothetical.</p>
        ${settings.org_name ? html`<p>Lawgistics Malaysia is published by ${settings.org_name}.</p>` : ''}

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
        <p>Court updates are free. We plan to offer paid workshops on subjects readers ask about most. We do not accept payment for coverage, and we are not paid for introducing readers to lawyers.</p>
      </div>
    </section>`,
  });
}

export function privacyPage({ topics, settings }) {
  const org = settings.org_name || 'the publisher of Lawgistics Malaysia';
  const contact = settings.contact_email;
  return layout({
    path: '/privacy',
    title: 'Privacy notice',
    description: 'What personal data Lawgistics Malaysia collects, why, and your choices.',
    topics,
    body: html`<section class="wrap page">
      <header class="page__head page__head--wide">
        <p class="eyebrow">Privacy</p>
        <h1 class="display display--sm">Privacy notice</h1>
        <p class="lede">We collect as little as we can. This notice explains what, why, and what you can do about it.</p>
      </header>
      <div class="longform prose">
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
        <p>If we change this notice in a way that matters, we will say so here and, where appropriate, by email.</p>
      </div>
    </section>`,
  });
}

export function correctionsPage({ topics, revisions, settings }) {
  return layout({
    path: '/corrections',
    title: 'Corrections and updates',
    description: 'A running list of corrections and significant updates to Lawgistics Malaysia articles.',
    topics,
    body: html`<section class="wrap page">
      <header class="page__head page__head--wide">
        <p class="eyebrow">Standards</p>
        <h1 class="display display--sm">Corrections and updates</h1>
        <p class="lede">When we get something wrong, or a case moves on, we change the article and record it here.${settings.contact_email ? html` To report an error, write to <a href="mailto:${settings.contact_email}">${settings.contact_email}</a>.` : ''}</p>
      </header>
      ${revisions.length
        ? html`<ul class="revisions revisions--page">
            ${revisions.map((r) => html`<li><p class="revisions__meta">${r.kind === 'correction' ? 'Correction' : 'Update'}, <time datetime="${r.created_at}">${fmtDate(r.created_at)}</time></p>
              <p><a href="${articleUrl(r)}">${r.title}</a></p><p>${r.note}</p></li>`)}
          </ul>`
        : html`<p class="empty-note">No corrections or updates have been recorded.</p>`}
    </section>`,
  });
}

export function notFoundPage({ topics }) {
  return layout({
    path: '/404',
    title: 'Page not found',
    topics,
    noindex: true,
    body: html`<section class="wrap page page--message">
      <p class="eyebrow">404</p>
      <h1 class="display display--sm">We could not find that page.</h1>
      <p class="lede">It may have moved, or the address may be mistyped.</p>
      <p><a class="btn" href="/">Go to the front page</a></p>
    </section>`,
  });
}

export function errorPage({ topics = [], status, message }) {
  return layout({
    path: '/error',
    title: 'Something went wrong',
    topics,
    noindex: true,
    body: html`<section class="wrap page page--message">
      <p class="eyebrow">${status}</p>
      <h1 class="display display--sm">${message}</h1>
      <p><a class="btn" href="/">Go to the front page</a></p>
    </section>`,
  });
}
