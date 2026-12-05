import { html, raw } from '../html.js';
import { config, mailConfigured } from '../config.js';
import {
  TOPICS, TOPIC_BY_SLUG, KINDS, STATUSES, STATUS_LABEL, STAGES, SOURCE_TYPES, FLAG_TYPES, NEXT_STEPS,
  SOCIAL_FORMATS, LANGS, PRICE_BANDS, FORMAT_PREFS, AUDIENCES, lookup,
} from '../constants.js';
import { fmtDate, fmtDateTime, rm, toLocalInput } from '../format.js';
import { articleUrl } from './public.js';
import { parseSlides, draftWarnings, slideKind } from '../social.js';
import { helpOpen } from '../workflow.js';

const sel = (on) => (on ? raw(' selected') : '');
const chk = (on) => (on ? raw(' checked') : '');
export const csrfField = (csrf) => html`<input type="hidden" name="_csrf" value="${csrf}">`;

const MESSAGES = lookup({
  saved: 'Saved.',
  created: 'Draft created.',
  moved: 'Status updated.',
  source: 'Sources updated.',
  flag: 'Checks updated.',
  generated: 'Drafts generated. They are unreviewed until a person marks them reviewed.',
  sentback: 'Saved. Because the text changed after checks were done, the article has gone back to Draft and the checks must be repeated.',
  deleted: 'Deleted.',
  demoted: 'Saved. The workshop is no longer complete, so it has gone back to "proposed" and is not open for booking.',
  signedoff: 'Sign-off recorded. That language of the scam help page is now public.',
  withdrawn: 'Sign-off withdrawn. That language of the scam help page is no longer public.',
  partners: 'Partner names saved.',
});

export function adminLayout({ title, body, user, csrf, active = '', msg = '', problems = [] }) {
  const nav = [
    ['/admin', 'Dashboard', 'dashboard'],
    ['/admin/articles', 'Articles', 'articles'],
    ['/admin/newsletter', 'Newsletter', 'newsletter'],
    ['/admin/workshops', 'Workshops', 'workshops'],
    ['/admin/enquiries', 'Enquiries', 'enquiries'],
    ['/admin/scam-help', 'Scam help', 'scamhelp'],
    ['/admin/settings', 'Settings', 'settings'],
  ];
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} | Lawgistics editorial</title>
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/css/admin.css">
<script src="/assets/js/admin.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${config.demoMode ? html`<p class="bar bar--demo"><span class="wrap"><strong>Preview mode:</strong> sample content is visible on the public site and marked "Sample" here.</span></p>` : ''}
${user
  ? html`<header class="top">
      <div class="wrap top__bar">
        <a class="brand" href="/admin">Lawgistics<span class="brand__dot" aria-hidden="true"></span> <span class="brand__desk">editorial</span></a>
        <div class="top__user">
          <a href="/" target="_blank" rel="noopener">View site</a>
          <form method="post" action="/admin/logout">${csrfField(csrf)}<button class="linkbtn" type="submit">Sign out <span class="top__who">${user.name}</span></button></form>
        </div>
      </div>
      <nav class="top__sub" aria-label="Workspace"><ul class="wrap tabs">${nav.map(([href, label, key]) => html`<li><a href="${href}"${active === key ? raw(' aria-current="page"') : ''}>${label}</a></li>`)}</ul></nav>
    </header>`
  : ''}
<main id="main" class="main wrap${user ? '' : ' main--bare'}">
${msg && MESSAGES[msg] ? html`<p class="flash" role="status">${MESSAGES[msg]}</p>` : ''}
${problems.length ? html`<div class="errors" role="alert"><p><strong>That did not go through.</strong></p><ul>${problems.map((p) => html`<li>${p}</li>`)}</ul></div>` : ''}
${body}
</main>
<footer class="foot"><div class="wrap foot__in"><p class="brand brand--light">Lawgistics<span class="brand__dot" aria-hidden="true"></span></p><p>Editorial workspace</p></div></footer>
</body>
</html>`;
}

export function loginPage({ problem = '', noUsers = false }) {
  return adminLayout({
    title: 'Sign in',
    body: html`<section class="login">
      <h1 class="brand login__brand">Lawgistics<span class="brand__dot" aria-hidden="true"></span> <span class="brand__desk">editorial</span></h1>
      <p class="muted">Sign in to the editorial workspace.</p>
      ${noUsers ? html`<div class="errors"><p>No editor account exists yet. Set <code>ADMIN_EMAIL</code> and <code>ADMIN_PASSWORD</code> in the server environment and restart.</p></div>` : ''}
      ${problem ? html`<div class="errors" role="alert"><p>${problem}</p></div>` : ''}
      <form method="post" action="/admin/login" class="stack">
        <label>Email <input type="email" name="email" autocomplete="username" required></label>
        <label>Password <input type="password" name="password" autocomplete="current-password" required></label>
        <button class="btn" type="submit">Sign in</button>
      </form>
    </section>`,
  });
}

/* ---------- dashboard ---------- */

function stat(label, value, note = '') {
  return html`<div class="stat"><dt>${label}</dt><dd class="stat__n">${value}</dd>${note ? html`<dd class="stat__note">${note}</dd>` : ''}</div>`;
}
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : 'n/a');

export function dashboardPage({ user, csrf, d, counts, readiness, msg }) {
  const maxVisits = Math.max(1, ...d.daily.map((x) => x.visits));
  return adminLayout({
    title: 'Dashboard', user, csrf, active: 'dashboard', msg,
    body: html`<h1>Dashboard</h1>
    <p class="muted">Figures are real activity recorded by this site over the last ${d.days} days (since ${fmtDate(d.since)}). Sample content creates no figures. Subscriber details are never part of these counts.</p>

    <h2>The journey</h2>
    <dl class="stats">
      ${stat('Visits', d.visits, `${d.views} page views`)}
      ${stat('Article views', d.articleViews)}
      ${d.apartViews ? stat('Scam first aid opens', d.apartViews, html`Not in the visits or page views above. That page sets no cookie, so an open cannot be told from a visit. <a href="/admin/scam-help">Its own counts</a>`) : ''}
      ${stat('Returning visits', d.visits ? pct(d.returningVisits, d.visits) : 'n/a', `${d.returningVisits} of ${d.visits} visits came from a browser that had been here on an earlier day`)}
      ${stat('Newsletter signups', d.signups, `${pct(d.signups, d.visits)} of visits. ${d.subscribersTotal} subscribed in total${d.pending ? `, ${d.pending} awaiting confirmation` : ''}${d.unsubscribed ? `, ${d.unsubscribed} unsubscribed in period` : ''}`)}
      ${stat('Workshop interest', d.interest, `${d.interestTotal} in total`)}
      ${stat('Confirmed bookings', d.bookings, `${d.bookingsAll} in total${d.bookingsRequested ? `, ${d.bookingsRequested} awaiting payment` : ''}`)}
      ${stat('Revenue received', rm(d.revenueCents), `${rm(d.revenueAllCents)} in total, from bookings marked paid`)}
      ${stat('Legal help enquiries', d.enquiries)}
    </dl>

    <div class="cols">
      <section>
        <h2>Where visits come from</h2>
        ${d.sources.length
          ? html`<div class="scroll"><table><thead><tr><th>Source</th><th class="num">Visits</th><th class="num">Share</th></tr></thead><tbody>
              ${d.sources.map((s) => html`<tr><td>${s.source || 'unknown'}</td><td class="num">${s.visits}</td><td class="num">${pct(s.visits, d.visits)}</td></tr>`)}
            </tbody></table></div>
            <p class="muted small">Tag links you post with <code>?utm_source=instagram&amp;utm_campaign=name</code> to separate posts. Instagram's in-app browser often hides the referrer, so untagged links show as "direct".</p>`
          : html`<p class="empty">No visits recorded yet.</p>`}
      </section>
      <section>
        <h2>Most read</h2>
        ${d.topArticles.length
          ? html`<div class="scroll"><table><thead><tr><th>Article</th><th class="num">Views</th></tr></thead><tbody>
              ${d.topArticles.map((a) => html`<tr><td class="cell-title"><a href="/admin/articles/${a.id}">${a.title}</a></td><td class="num">${a.views}</td></tr>`)}
            </tbody></table></div>`
          : html`<p class="empty">No article views recorded yet.</p>`}
        <h2>Who subscribes</h2>
        ${d.audiences && d.audiences.some((r) => r.n)
          ? html`<div class="scroll"><table><thead><tr><th>Reading as</th><th class="num">Subscribers</th><th class="num">Share</th></tr></thead><tbody>${d.audiences.map((r) => html`<tr><td>${AUDIENCES[r.audience] || 'Did not say'}</td><td class="num">${r.n}</td><td class="num">${pct(r.n, d.subscribersTotal)}</td></tr>`)}</tbody></table></div>
              <p class="muted small">From the optional "I am reading as" choice on the signup form. Use it to see whether the public and lawyers are both subscribing.</p>`
          : html`<p class="empty">No subscribers yet.</p>`}
        <h2>Where signups happen</h2>
        ${d.signupPaths.length
          ? html`<div class="scroll"><table><thead><tr><th>Page</th><th class="num">Signups</th></tr></thead><tbody>${d.signupPaths.map((s) => html`<tr><td>${s.path || '/'}</td><td class="num">${s.n}</td></tr>`)}</tbody></table></div>`
          : html`<p class="empty">No signups recorded yet.</p>`}
      </section>
    </div>

    <section>
      <h2>Visits by day</h2>
      ${d.daily.length
        ? html`<div class="scroll"><table class="bars"><thead><tr><th>Day</th><th>Visits</th><th class="num">Visits</th><th class="num">Views</th></tr></thead><tbody>
            ${d.daily.map((x) => html`<tr><td>${x.day}</td><td><meter min="0" max="${maxVisits}" value="${x.visits}">${x.visits}</meter></td><td class="num">${x.visits}</td><td class="num">${x.views}</td></tr>`)}
          </tbody></table></div>`
        : html`<p class="empty">No visits recorded yet.</p>`}
    </section>

    <div class="cols">
      <section>
        <h2>Willingness to pay</h2>
        ${d.priceBands.length
          ? html`<div class="scroll"><table><thead><tr><th>Answer on the interest form</th><th class="num">People</th></tr></thead><tbody>${d.priceBands.map((b) => html`<tr><td>${PRICE_BANDS[b.price_band] || 'No answer'}</td><td class="num">${b.n}</td></tr>`)}</tbody></table></div>
            <p class="muted small">Stated willingness overstates real demand. The test that counts is confirmed, paid bookings.</p>`
          : html`<p class="empty">No workshop interest registered yet.</p>`}
      </section>
      <section>
        <h2>Editorial queue</h2>
        <div class="scroll"><table><tbody>${STATUSES.map((s) => html`<tr><td><a href="/admin/articles?status=${s}">${STATUS_LABEL[s]}</a></td><td class="num">${counts[s] || 0}</td></tr>`)}</tbody></table></div>
      </section>
    </div>

    <section>
      <h2>Launch readiness</h2>
      <ul class="ready">${readiness.map((r) => html`<li class="${r.ok ? 'is-ok' : r.optional ? 'is-opt' : 'is-todo'}"><strong>${r.ok ? 'Done' : r.optional ? 'Optional' : 'To do'}</strong> <span>${r.label}</span>${r.ok ? '' : html`<em>${r.how}</em>`}</li>`)}</ul>
    </section>`,
  });
}

/* ---------- articles ---------- */

const pill = (status) => html`<span class="pill pill--${status}">${STATUS_LABEL[status] || status}</span>`;

export function articlesPage({ user, csrf, articles, filter, msg }) {
  const rows = filter ? articles.filter((a) => a.status === filter) : articles;
  return adminLayout({
    title: 'Articles', user, csrf, active: 'articles', msg,
    body: html`<div class="head"><h1>Articles</h1>
      <form method="post" action="/admin/articles" class="inline">${csrfField(csrf)}
        <select name="kind" aria-label="Type"><option value="court_update">Court update</option><option value="explainer">Can they do that?</option></select>
        <button class="btn" type="submit">New draft</button>
      </form></div>
    <p class="filters"><a href="/admin/articles"${!filter ? raw(' aria-current="true"') : ''}>All <span class="n">(${articles.length})</span></a>
      ${STATUSES.map((s) => html`<a href="/admin/articles?status=${s}"${filter === s ? raw(' aria-current="true"') : ''}>${STATUS_LABEL[s]} <span class="n">(${articles.filter((a) => a.status === s).length})</span></a>`)}</p>
    ${rows.length
      ? html`<div class="scroll scroll--wide"><table><thead><tr><th>Headline</th><th>Type</th><th>Status</th><th>Checks</th><th>Updated</th></tr></thead><tbody>
          ${rows.map((a) => html`<tr>
            <td class="cell-title"><a href="/admin/articles/${a.id}">${a.title || '(untitled draft)'}</a>${a.is_demo ? html` <span class="sample">Sample</span>` : ''}</td>
            <td>${KINDS[a.kind].label}${a.topic ? ` / ${TOPIC_BY_SLUG[a.topic]?.name}` : ''}</td>
            <td>${pill(a.status)}${a.status === 'scheduled' ? html`<br><span class="small muted">${fmtDateTime(a.scheduled_for)}</span>` : ''}</td>
            <td>${a.open_flags ? html`<span class="warn">${a.open_flags} open</span>` : 'None open'}<br><span class="small muted">${a.source_count} ${a.source_count === 1 ? 'source' : 'sources'}</span></td>
            <td class="small">${fmtDateTime(a.updated_at)}</td>
          </tr>`)}
        </tbody></table></div>`
      : html`<p class="empty">No articles here yet.</p>`}`,
  });
}

function pipeline(status) {
  const idx = STATUSES.indexOf(status);
  return html`<ol class="pipeline" aria-label="Workflow stage">
    ${STATUSES.map((s, i) => html`<li class="${i < idx ? 'is-done' : i === idx ? 'is-current' : ''}"${i === idx ? raw(' aria-current="step"') : ''}>${STATUS_LABEL[s]}</li>`)}
  </ol>`;
}

function textarea(name, label, value, { rows = 6, hint = '' } = {}) {
  return html`<label>${label}${hint ? html`<span class="hint">${hint}</span>` : ''}<textarea name="${name}" rows="${rows}">${value}</textarea></label>`;
}

export function articleEditor({ user, csrf, article: a, sources, flags, history, revisions, blockers, values = null, problems = [], msg = '' }) {
  const v = values || a;
  const isCourt = v.kind === 'court_update';
  const published = a.status === 'published';
  const openFlags = flags.filter((f) => !f.resolved);
  const action = `/admin/articles/${a.id}`;
  const canSocial = ['reviewed', 'scheduled', 'published'].includes(a.status);

  const workflow = (() => {
    const note = html`<label>Note <span class="hint">Recorded in the history.</span><textarea name="note" rows="2"></textarea></label>`;
    const back = (to, label) => html`<form method="post" action="${action}/transition" class="stack minor">${csrfField(csrf)}<input type="hidden" name="to" value="${to}">
      <label>Reason<textarea name="note" rows="2" required></textarea></label><button class="btn btn--quiet" type="submit">${label}</button></form>`;
    const approve = html`<label class="check"><input type="checkbox" name="approve" value="1" required> <span>I, ${user.name}, have read this article against its sources and approve it for publication.</span></label>`;
    if (a.status === 'draft') {
      return html`<form method="post" action="${action}/transition" class="stack">${csrfField(csrf)}<input type="hidden" name="to" value="source_checked">
        <p>Confirms that every listed source has been read and the article matches them.</p>${note}<button class="btn" type="submit">Mark source checked</button></form>`;
    }
    if (a.status === 'source_checked') {
      return html`<form method="post" action="${action}/transition" class="stack">${csrfField(csrf)}<input type="hidden" name="to" value="reviewed">
        <p>Source check by ${a.source_checked_by}, ${fmtDateTime(a.source_checked_at)}. Review covers accuracy, fairness, tone, and every check listed above.</p>
        <label>Review note <span class="hint">Required. What was checked, and anything changed.</span><textarea name="note" rows="3" required></textarea></label>
        <button class="btn" type="submit">Mark reviewed</button></form>
        ${back('draft', 'Send back to draft')}`;
    }
    if (a.status === 'reviewed') {
      return html`<p>Reviewed by ${a.reviewed_by}, ${fmtDateTime(a.reviewed_at)}. Publication needs a named person's approval.</p>
        <form method="post" action="${action}/transition" class="stack">${csrfField(csrf)}<input type="hidden" name="to" value="published">${approve}
          <button class="btn" type="submit">Approve and publish now</button></form>
        <form method="post" action="${action}/transition" class="stack">${csrfField(csrf)}<input type="hidden" name="to" value="scheduled">
          <label>Publish at (Malaysia time)<input type="datetime-local" name="scheduled_for" required></label>${approve}
          <button class="btn btn--quiet" type="submit">Approve and schedule</button></form>
        ${back('draft', 'Send back to draft')}`;
    }
    if (a.status === 'scheduled') {
      return html`<p>Approved by ${a.approved_by}, ${fmtDateTime(a.approved_at)}. Will publish at <strong>${fmtDateTime(a.scheduled_for)}</strong> Malaysia time.</p>
        <form method="post" action="${action}/transition" class="stack">${csrfField(csrf)}<input type="hidden" name="to" value="published"><button class="btn" type="submit">Publish now</button></form>
        ${back('reviewed', 'Cancel schedule')}`;
    }
    return html`<p>Published ${fmtDateTime(a.published_at)}. Approved by ${a.approved_by}.</p>
      <p><a href="${articleUrl(a)}" target="_blank" rel="noopener">View the published page</a></p>
      ${back('reviewed', 'Unpublish')}`;
  })();

  return adminLayout({
    title: a.title || 'Untitled draft', user, csrf, active: 'articles', msg, problems,
    body: html`<div class="head">
      <div><p class="crumb"><a href="/admin/articles">Articles</a></p><h1 class="h1--long">${a.title || 'Untitled draft'} ${a.is_demo ? html`<span class="sample">Sample</span>` : ''}</h1></div>
      <p class="head__links"><a href="${action}/preview" target="_blank" rel="noopener">Preview</a>
        ${canSocial ? html`<a href="${action}/social">Social drafts</a>` : html`<span class="muted" title="Available once the article is reviewed">Social drafts (after review)</span>`}</p>
    </div>
    ${pipeline(a.status)}

    <div class="editor">
      <form method="post" action="${action}" class="stack editor__main" id="content">
        ${csrfField(csrf)}
        <h2>Content</h2>
        ${published ? html`<div class="notice"><p><strong>This article is live.</strong> A change to its substance must be recorded as a correction or an update, and the note is shown to readers.</p>
          <div class="grid2"><label>Kind of change<select name="revision_kind"><option value="">Choose</option><option value="correction">Correction (we got something wrong)</option><option value="update">Update (the case has moved on, or new information)</option></select></label>
          <label>Public note<input type="text" name="revision_note" maxlength="400" placeholder="e.g. An earlier version gave the wrong decision date."></label></div></div>` : ''}
        ${['source_checked', 'reviewed', 'scheduled'].includes(a.status) ? html`<p class="notice">Changing the substance now sends this article back to Draft, because the completed checks would no longer cover the text.</p>` : ''}
        <div class="grid2">
          <label>Type<select name="kind">${Object.entries(KINDS).map(([k, x]) => html`<option value="${k}"${sel(v.kind === k)}>${x.label}${k === 'explainer' ? ' (hypothetical explainer)' : ' (report of a real case)'}</option>`)}</select></label>
          <label>Topic<select name="topic"><option value="">Choose</option>${TOPICS.map((t) => html`<option value="${t.slug}"${sel(v.topic === t.slug)}>${t.name}</option>`)}</select></label>
        </div>
        <label>Hook line <span class="hint">Optional. The one short line that sits above the headline on a post cover, e.g. "Paid parking. The car was stolen anyway." Up to 90 characters.</span><input type="text" name="hook" value="${v.hook || ''}" maxlength="120" data-count="90"></label>
        <label>Headline <span class="hint">Accurate before clever. Up to 110 characters. For a case still being heard, do not state an outcome.</span><input type="text" name="title" value="${v.title}" maxlength="140" data-count="110"></label>
        <label>Search title <span class="hint">${v.kind === 'explainer' ? 'Optional: the question usually works as it is.' : 'Recommended for court updates. In plain words, what the court decided, e.g. "Used car dealer loses odometer appeal in the High Court". Without it, search shows the headline with the court and year.'} Up to 60 characters. For a case still being heard, do not state an outcome. Changing it after review counts as a change to the text.</span><input type="text" name="seo_title" value="${v.seo_title}" maxlength="70" data-count="60"></label>
        <label>Summary <span class="hint">One or two sentences, up to 300 characters. Lead with the answer or the outcome in plain words: search engines and AI answers quote this line.</span><textarea name="dek" rows="2" data-count="300">${v.dek}</textarea></label>
        <div class="grid2">
          <label>Reporter or author<input type="text" name="author" value="${v.author}"></label>
          <label>Web address <span class="hint">${a.published_at ? 'Fixed once published.' : 'Editable while in draft.'}</span><input type="text" name="slug" value="${a.slug}"${a.status === 'draft' && !a.published_at ? '' : raw(' disabled')}></label>
        </div>

        <fieldset class="case"${isCourt ? '' : raw(' data-explainer')}>
          <legend>Case details <span class="hint">Court updates only.</span></legend>
          <div class="grid2">
            <label>Court<input type="text" name="court" value="${v.court}" placeholder="e.g. Federal Court"></label>
            <label>Where the court sat <span class="hint">City, as shown on the post cover.</span><input type="text" name="court_place" value="${v.court_place || ''}" placeholder="e.g. Putrajaya"></label>
            <label>Jurisdiction<input type="text" name="jurisdiction" value="${v.jurisdiction}"></label>
            <label>Case name<input type="text" name="case_name" value="${v.case_name}"></label>
            <label>Case reference or citation<input type="text" name="case_ref" value="${v.case_ref}"></label>
            <label>Decision date<input type="date" name="decision_date" value="${v.decision_date}"></label>
            <label>Procedural stage<select name="procedural_stage"><option value="">Choose</option>${Object.entries(STAGES).map(([k, s]) => html`<option value="${k}"${sel(v.procedural_stage === k)}>${s.label}</option>`)}</select></label>
          </div>
        </fieldset>

        <p class="hint">Text fields accept blank lines between paragraphs, "- " for list items, **bold**, *italic* and [links](https://...).</p>
        ${textarea('what_happened', isCourt ? 'What happened' : 'The situation (hypothetical)', v.what_happened, { rows: 7, hint: isCourt ? 'Facts as found or as alleged. Say which.' : 'An invented, everyday scenario. No real people.' })}
        ${textarea('decision', isCourt ? 'What the court decided, or the current procedural stage' : 'The general position', v.decision, { rows: 7 })}
        ${isCourt || v.record
          ? textarea('record', 'The record', v.record, {
              rows: 6,
              hint: 'One line each, starting with a label: Allegation, Argument, Finding, Order, Appeal, Law or Unknown. Example: "Finding: The court held that the clause was void."',
            })
          : ''}
        ${textarea('why_it_matters', 'Why it matters', v.why_it_matters, { rows: 6 })}
        ${textarea('limits', isCourt ? 'Important limits and unresolved questions' : 'What could change the answer', v.limits, { rows: 5, hint: 'What this does not decide. Who it may not apply to. What is still open.' })}
        <div class="grid2">
          <label>Next step for the reader<select name="next_step_kind">${Object.entries(NEXT_STEPS).map(([k, l]) => html`<option value="${k}"${sel(v.next_step_kind === k)}>${l}</option>`)}</select></label>
          <label>Next step wording <span class="hint">Optional. A default is used if blank.</span><input type="text" name="next_step_text" value="${v.next_step_text}" maxlength="240"></label>
        </div>
        <details><summary>Search description</summary>
          <label>Search description <span class="hint">Defaults to the summary.</span><textarea name="seo_description" rows="2" data-count="160">${v.seo_description}</textarea></label>
        </details>
        <details${a.image_path ? raw(' open') : ''}><summary>Photograph</summary>
          <p class="hint">Use only photography you have the right to publish. Without one, the story gets a typographic cover. The treatment is applied automatically: black and white for work, business and scams; natural colour for property, consumers and family; cobalt for every Can they do that? explainer. JPEG, PNG or WebP up to 5 MB.</p>
          ${a.image_path ? html`<img class="thumb" src="${a.image_path}" alt="">` : ''}
          <p><input type="file" accept="image/jpeg,image/png,image/webp" data-upload="${action}/image" data-csrf="${csrf}" aria-label="Upload image"> <span data-upload-status role="status"></span></p>
          <label>Alt text <span class="hint">Describe what the image shows.</span><input type="text" name="image_alt" value="${v.image_alt}"></label>
          <div class="grid2"><label>Credit <span class="hint">If the picture does not show the actual place or people, begin with a note and a colon: Illustrative, not the house in this case: Name, Source</span><input type="text" name="image_credit" value="${v.image_credit}" placeholder="Photographer, source"></label>
          <label>Licence or permission<input type="text" name="image_licence" value="${v.image_licence}" placeholder="e.g. Own photo; CC BY 4.0; written permission 12 Jan"></label></div>
          <label>Source link <span class="hint">Where the original can be found, such as its Wikimedia Commons page. Needed for Creative Commons pictures. Starts with https://</span><input type="url" name="image_source" value="${v.image_source}" inputmode="url" placeholder="https://commons.wikimedia.org/wiki/File:..."></label>
        </details>
        <p class="savebar"><button class="btn" type="submit">Save</button></p>
      </form>

      <aside class="editor__side">
        <section class="panel panel--flow">
          <h2>Workflow</h2>
          ${blockers.length && ['draft', 'source_checked'].includes(a.status)
            ? html`<div class="todo"><p><strong>Before this can move on:</strong></p><ul>${blockers.map((b) => html`<li>${b}</li>`)}</ul></div>`
            : ''}
          ${workflow}
        </section>

        <section class="panel" id="sources">
          <h2>Sources</h2>
          <p class="hint">Judgments, court releases and legislation first. If only news or commentary is available, the published article says so.</p>
          ${sources.length
            ? html`<ul class="list">${sources.map((s) => html`<li>
                <p><span class="type${SOURCE_TYPES[s.source_type]?.primary ? ' type--primary' : ''}">${SOURCE_TYPES[s.source_type]?.label}</span> ${s.url ? html`<a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.title}</a>` : s.title}</p>
                ${s.note ? html`<p class="small muted">${s.note}</p>` : ''}
                <div class="row">
                  <form method="post" action="${action}/sources/${s.id}/check">${csrfField(csrf)}<input type="hidden" name="checked" value="${s.checked ? '0' : '1'}">
                    <button class="linkbtn" type="submit">${s.checked ? html`Read and checked by ${s.checked_by} (undo)` : 'Mark as read and checked'}</button></form>
                  <form method="post" action="${action}/sources/${s.id}/delete">${csrfField(csrf)}<button class="linkbtn linkbtn--danger" type="submit">Remove</button></form>
                </div></li>`)}</ul>`
            : html`<p class="empty">No sources yet.</p>`}
          <details${sources.length ? '' : raw(' open')}><summary>Add a source</summary>
            <form method="post" action="${action}/sources" class="stack">${csrfField(csrf)}
              <label>Type<select name="source_type" required><option value="">Choose</option>${Object.entries(SOURCE_TYPES).map(([k, t]) => html`<option value="${k}">${t.label}${t.primary ? '' : ' (secondary)'}</option>`)}</select></label>
              <label>Title<input type="text" name="title" required></label>
              <label>URL<input type="url" name="url" placeholder="https://"></label>
              <label>Note <span class="hint">Paragraph numbers, or where the document is held if there is no URL.</span><input type="text" name="note"></label>
              <button class="btn btn--quiet" type="submit">Add source</button></form>
          </details>
        </section>

        <section class="panel" id="checks">
          <h2>Checks ${openFlags.length ? html`<span class="warn">${openFlags.length} open</span>` : ''}</h2>
          <p class="hint">All checks must be resolved, with a note, before review can be completed.</p>
          ${flags.length
            ? html`<ul class="list">${flags.map((f) => html`<li class="${f.resolved ? 'is-resolved' : 'is-open'}">
                <p><strong>${FLAG_TYPES[f.flag_type] || f.flag_type}</strong>${f.auto ? html` <span class="small muted">(raised automatically)</span>` : ''}</p>
                ${f.note ? html`<p class="small">${f.note}</p>` : ''}
                ${f.resolved
                  ? html`<p class="small muted">Resolved by ${f.resolved_by}, ${fmtDateTime(f.resolved_at)}: ${f.resolution_note}</p>`
                  : html`<form method="post" action="${action}/flags/${f.id}/resolve" class="stack">${csrfField(csrf)}
                      <label>How was this resolved?<textarea name="note" rows="2" required></textarea></label><button class="btn btn--quiet" type="submit">Resolve</button></form>`}
              </li>`)}</ul>`
            : html`<p class="empty">No checks raised.</p>`}
          <details><summary>Raise a check</summary>
            <form method="post" action="${action}/flags" class="stack">${csrfField(csrf)}
              <label>Type<select name="flag_type" required>${Object.entries(FLAG_TYPES).filter(([k]) => k !== 'secondary_only').map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
              <label>Note<textarea name="note" rows="2"></textarea></label>
              <button class="btn btn--quiet" type="submit">Raise check</button></form>
          </details>
        </section>

        ${revisions.length
          ? html`<section class="panel"><h2>Corrections and updates</h2><ul class="list">${revisions.map((r) => html`<li><p><strong>${r.kind}</strong>, ${fmtDateTime(r.created_at)}, ${r.created_by}</p><p class="small">${r.note}</p></li>`)}</ul></section>`
          : ''}

        <section class="panel">
          <h2>History</h2>
          <ol class="history">${history.map((h) => html`<li><span class="small muted">${fmtDateTime(h.created_at)}</span> <strong>${h.actor}</strong> ${h.action}${h.note ? html`<span class="small">: ${h.note}</span>` : ''}</li>`)}</ol>
        </section>

        ${a.image_path ? html`<form method="post" action="${action}/image/remove" class="minor minor--first">${csrfField(csrf)}<button class="linkbtn" type="submit">Remove the image</button></form>` : ''}
        ${!a.published_at || a.is_demo
          ? html`<form method="post" action="${action}/delete" class="minor" data-confirm="Delete this draft permanently?">${csrfField(csrf)}<button class="linkbtn linkbtn--danger" type="submit">Delete this ${a.is_demo ? 'sample' : 'draft'}</button></form>`
          : ''}
      </aside>
    </div>`,
  });
}

/* ---------- social ---------- */

export function socialPage({ user, csrf, article: a, drafts, lang, msg, problems = [], aiEnabled }) {
  const action = `/admin/articles/${a.id}/social`;
  const byFormat = Object.fromEntries(drafts.filter((d) => d.lang === lang).map((d) => [d.format, d]));
  const has = Object.keys(byFormat).length > 0;
  const other = drafts.filter((d) => d.lang !== lang);
  return adminLayout({
    title: `Social drafts: ${a.title}`, user, csrf, active: 'articles', msg, problems,
    body: html`<div class="head"><div><p class="crumb"><a href="/admin/articles">Articles</a> / <a href="/admin/articles/${a.id}">${a.title}</a></p><h1>Social drafts</h1></div></div>
    <p class="muted lede">Structure: hook, what happened, legal point, why it matters, useful next step. Drafts are built from the reviewed article. Nothing is posted from here: copy the text into each platform by hand once it is marked reviewed.</p>
    <p class="filters">${Object.entries(LANGS).map(([k, l]) => {
      const set = drafts.filter((d) => d.lang === k);
      const done = set.filter((d) => d.review_status === 'reviewed').length;
      return html`<a href="${action}?lang=${k}"${k === lang ? raw(' aria-current="true"') : ''}>${l} ${set.length ? `(${done}/${set.length} reviewed)` : '(none yet)'}</a>`;
    })}</p>

    <div class="row row--gap actions">
      <form method="post" action="${action}/generate">${csrfField(csrf)}<input type="hidden" name="lang" value="${lang}"><input type="hidden" name="engine" value="template">
        <button class="btn btn--quiet" type="submit"${has ? raw(' data-confirm="Replace the current drafts in this language? Edits and review marks will be lost."') : ''}>${has ? 'Regenerate from article' : 'Generate drafts from article'}</button></form>
      ${aiEnabled
        ? html`<form method="post" action="${action}/generate">${csrfField(csrf)}<input type="hidden" name="lang" value="${lang}"><input type="hidden" name="engine" value="ai">
            <button class="btn btn--quiet" type="submit"${has ? raw(' data-confirm="Replace the current drafts in this language? Edits and review marks will be lost."') : ''}>${lang === 'ms' ? 'Draft a Bahasa Malaysia version with AI' : 'Redraft with AI'}</button></form>`
        : html`<p class="small muted">AI drafting and translation is off (no <code>ANTHROPIC_API_KEY</code>). ${lang === 'ms' ? 'Template drafts keep the article text in English, marked [TERJEMAH], for a person to translate.' : ''}</p>`}
      ${byFormat.carousel ? html`<a href="${action}/carousel?lang=${lang}" target="_blank" rel="noopener">Preview carousel slides</a>` : ''}
    </div>

    ${has
      ? Object.entries(SOCIAL_FORMATS).map(([format, label]) => {
          const d = byFormat[format];
          if (!d) return '';
          const warnings = draftWarnings(format, d.content);
          return html`<form method="post" action="${action}/save" class="draft stack" id="${format}">
            ${csrfField(csrf)}<input type="hidden" name="lang" value="${lang}"><input type="hidden" name="format" value="${format}">
            <div class="draft__head"><h2>${label}</h2>
              <p class="draft__state">${d.review_status === 'reviewed'
                ? html`<span class="pill pill--published">Reviewed</span> <span class="small muted">by ${d.reviewed_by}, ${fmtDateTime(d.reviewed_at)}</span>`
                : html`<span class="pill pill--draft">Unreviewed</span>`}
                ${lang === 'ms' && !d.translated ? html` <span class="pill pill--warn">Translation not complete</span>` : ''}
                <span class="small muted">Origin: ${d.origin === 'ai' ? 'AI draft' : d.origin === 'template' ? 'template' : 'edited by hand'}</span></p></div>
            ${warnings.length ? html`<ul class="warnings">${warnings.map((w) => html`<li>${w}</li>`)}</ul>` : ''}
            ${format === 'carousel' ? html`<p class="hint">One slide per block. Separate slides with a line containing only <code>---</code>. The first line of each block is the slide heading.</p>` : ''}
            <label class="sr">${label} text</label>
            <textarea name="content" rows="${format === 'carousel' ? 22 : format === 'reel' ? 20 : format === 'caption' ? 10 : 6}" aria-label="${label} text" data-copy-source>${d.content}</textarea>
            <div class="row row--gap draft__acts">
              <button class="btn btn--quiet" type="submit">Save</button>
              ${lang === 'ms' && !d.translated ? html`<label class="check"><input type="checkbox" name="mark_translated" value="1"> <span>Translation complete</span></label>` : ''}
              <button class="btn" type="submit" name="mark_reviewed" value="1">Save and mark reviewed</button>
              <button class="linkbtn" type="button" data-copy>Copy text</button>
            </div>
          </form>`;
        })
      : html`<p class="empty">No ${LANGS[lang]} drafts yet. Generate them from the article.</p>`}
    ${other.length && !has ? html`<p class="small muted">Drafts exist in the other language.</p>` : ''}`,
  });
}

export function carouselPreview({ article: a, draft, lang }) {
  const slides = parseSlides(draft.content);
  const explainer = a.kind === 'explainer';
  const reviewed = draft.review_status === 'reviewed';
  const hasHook = Boolean(String(a.hook || '').trim());
  // Cover lines, in order: the hook (when the article has one), the headline, then any small lines.
  const treat = explainer ? 'cobalt' : { work: 'mono', business: 'mono', scams: 'mono' }[a.topic] || 'natural';
  const cover = (lines) => {
    const hook = hasHook && lines.length > 1 ? lines[0] : '';
    const [headline = '', ...notes] = hook ? lines.slice(1) : lines;
    const fit = headline.length > 80 ? ' cz__headline--xs' : headline.length > 52 ? ' cz__headline--s' : headline.length > 30 ? ' cz__headline--m' : '';
    return html`${a.image_path ? html`<div class="cz__photo cz__photo--${treat}"><img src="${a.image_path}" alt=""></div>` : explainer ? html`<span class="cz__glyph" aria-hidden="true">?</span>` : html`<div class="cz__band" aria-hidden="true"></div>`}
    <div class="cz__body">
      ${hook ? html`<p class="cz__hook">${hook}</p>` : ''}
      <p class="cz__headline${fit}">${headline}</p>
      ${notes.length ? html`<div class="cz__notes">${notes.map((l) => html`<p>${l}</p>`)}</div>` : ''}
    </div>`;
  };
  // Inner slides use the site's own devices: the section marker, the stage tag, a key figure, the reading face.
  const stage = !explainer && STAGES[a.procedural_stage] ? STAGES[a.procedural_stage].label : '';
  // A key figure is set large only when an editor puts it on a line of its own, such as "RM27,706.65".
  const FIGURE = /^(?:RM\s?)?\d[\d,]*(?:\.\d+)?\s?(?:%|km|years?|months?|days?)?$/i;
  const inner = (s) => {
    const kind = slideKind(s.heading);
    const fig = s.lines.length > 1 && FIGURE.test(s.lines[0].trim()) ? s.lines[0].trim() : '';
    const [lead = '', ...notes] = fig ? s.lines.slice(1) : s.lines;
    // "Why it matters" opens with its first sentence set large.
    const split = kind === 'why' ? /^(.+?[.?!])\s+(.+)$/.exec(lead) : null;
    return html`<div class="cz__body cz__body--${kind || 'plain'}">
      <p class="cz__mk"><span class="cz__mksq" aria-hidden="true"></span>${s.heading}</p>
      ${fig ? html`<p class="cz__fig">${fig}</p>` : ''}
      ${kind === 'point' && stage ? html`<p class="cz__tag">${stage}</p>` : ''}
      ${split
        ? html`<p class="cz__first">${split[1]}</p><p class="cz__lead">${split[2]}</p>`
        : html`<p class="cz__lead${lead.length > 200 ? ' cz__lead--long' : ''}">${lead}</p>`}
      ${notes.length ? html`<div class="cz__notes">${notes.map((l) => html`<p>${l}</p>`)}</div>` : ''}
    </div>`;
  };
  return html`<!doctype html><html lang="${lang === 'ms' ? 'ms' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Carousel preview</title><link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/css/carousel.css"></head>
<body class="cz${explainer ? ' cz--explainer' : ''}">
<header class="cz__top"><div class="cz__wrap cz__topin">
  <a class="cz__site" href="/admin">Lawgistics<span class="cz__dot" aria-hidden="true"></span><span class="cz__desk">Editorial</span></a>
  <a class="cz__back" href="/admin/articles/${a.id}/social?lang=${lang}">Back to drafts</a>
</div></header>
<main class="cz__wrap cz__main">
<div class="cz__title">
  <p class="cz__kick">${KINDS[a.kind]?.label} <span>${LANGS[lang] || ''}</span></p>
  <h1>Carousel preview</h1>
  <p class="cz__for">${a.title}</p>
</div>
<p class="cz__bar ${reviewed ? 'cz__bar--ok' : 'cz__bar--hold'}"><span class="cz__state">${reviewed ? 'Reviewed draft.' : html`<strong>Unreviewed draft.</strong> Do not post.`} ${lang === 'ms' && !draft.translated ? html`<strong>Translation not complete.</strong>` : ''}</span> <span class="cz__meta">${slides.length} slides, 4:5. Preview for layout only; export from your design tool.</span></p>
<ol class="cz__grid">
${slides.map((s, i) => html`<li class="cz__slide${i === 0 ? ' cz__slide--cover' : ''}${i > 0 && i === slides.length - 1 ? ' cz__slide--end' : ''}"><div class="cz__in">
  <p class="cz__head"><span class="cz__brand">Lawgistics<span class="cz__sq" aria-hidden="true"></span></span><span class="cz__where">${i === 0 || !explainer ? slides[0].heading : KINDS[a.kind]?.label}</span></p>
  <p class="cz__count">${i + 1} / ${slides.length}</p>
  ${i === 0 ? cover(s.lines) : inner(s)}
</div></li>`)}
</ol>
</main></body></html>`;
}

/* ---------- newsletter ---------- */

export function newsletterAdminPage({ user, csrf, subscribers, articles, selected, withEdit = false, composed, msg }) {
  const active = subscribers.filter((s) => s.status === 'subscribed');
  const byAudience = [...Object.entries(AUDIENCES).map(([k, label]) => [k, label, active.filter((s) => s.audience === k).length]), ['none', 'Did not say', active.filter((s) => !s.audience).length]];
  const topicCounts = TOPICS.map((t) => [t.name, active.filter((s) => s.topics.split(',').includes(t.slug)).length]);
  const all = active.filter((s) => !s.topics).length;
  return adminLayout({
    title: 'Newsletter', user, csrf, active: 'newsletter', msg,
    body: html`<h1>Newsletter</h1>
    <dl class="stats">
      ${stat('Subscribed', active.length)}
      ${stat('Awaiting confirmation', subscribers.filter((s) => s.status === 'pending').length)}
      ${stat('Unsubscribed', subscribers.filter((s) => s.status === 'unsubscribed').length)}
      ${stat('Want everything', all, 'No topic preference set')}
    </dl>
    <p class="small muted">Topic preferences: ${topicCounts.map(([n, c]) => `${n} ${c}`).join(' · ')}</p>
    <p class="small muted">Reading as: ${byAudience.map(([, label, c]) => `${label} ${c}`).join(' · ')}</p>
    <p class="notice">${mailConfigured()
      ? 'Email is configured: new subscribers confirm by email before they are added (double opt-in).'
      : 'Email sending is not configured. Signups are saved immediately (single opt-in) and no confirmation is sent. Editions are sent from your email provider: export the list, paste the edition below.'}</p>
    <p class="export"><a class="btn btn--quiet" href="/admin/subscribers.csv">Export subscribed addresses (CSV)</a> <span class="small muted">Includes each person's unsubscribe link for your provider's merge field. Unsubscribed and unconfirmed addresses are left out.</span></p>
    <p class="small">Export one group: ${byAudience.map(([k, label, c], i) => html`${i ? ' · ' : ''}<a href="/admin/subscribers.csv?audience=${k}">${label}</a> (${c})`)}</p>

    <h2>Compose an edition</h2>
    <p class="muted">Pick published articles. The edition uses each article's reviewed English newsletter paragraph where one exists. For an edition for lawyers, add The Court Edit and send it to the lawyers export.</p>
    <form method="get" action="/admin/newsletter" class="stack">
      ${articles.length
        ? html`<ul class="picklist">${articles.map((a) => html`<li><label class="check"><input type="checkbox" name="a" value="${a.id}"${chk(selected.includes(a.id))}> <span>${a.title} <span class="small muted">${fmtDate(a.published_at)}${a.is_demo ? ' · Sample' : ''}</span></span></label></li>`)}</ul>
            <label class="check"><input type="checkbox" name="edit" value="1"${chk(withEdit)}> <span>Add The Court Edit: the five latest decisions added to the case library</span></label>
            <p><button class="btn btn--quiet" type="submit">Compose</button></p>`
        : html`<p class="empty">Nothing has been published yet.</p>
            <label class="check"><input type="checkbox" name="edit" value="1"${chk(withEdit)}> <span>Compose The Court Edit on its own: the five latest decisions added to the case library</span></label>
            <p><button class="btn btn--quiet" type="submit">Compose</button></p>`}
    </form>
    ${composed
      ? html`<div class="draft stack">
          ${composed.warnings.length ? html`<ul class="warnings">${composed.warnings.map((w) => html`<li>${w}</li>`)}</ul>` : ''}
          ${composed.text
            ? html`<label>Subject line<input type="text" value="${composed.subject}" readonly data-copy-source></label>
              <label>Edition text<textarea rows="24" readonly data-copy-source>${composed.text}</textarea></label>
              <p class="small muted">Your email provider must add a working unsubscribe link and your postal or contact details to every send.</p>`
            : ''}
        </div>`
      : ''}

    <h2>Subscribers</h2>
    ${subscribers.length
      ? html`<div class="scroll scroll--wide"><table><thead><tr><th>Email</th><th>Status</th><th>Reading as</th><th>Topics</th><th>Signed up from</th><th>Date</th><th></th></tr></thead><tbody>
          ${subscribers.map((s) => html`<tr><td class="cell-main">${s.email}</td><td><span class="pill pill--sub-${s.status}">${s.status}</span></td><td class="small">${AUDIENCES[s.audience] || ''}</td><td>${s.topics ? s.topics.split(',').map((t) => TOPIC_BY_SLUG[t]?.name).join(', ') : 'Everything'}</td><td class="small">${s.source_path}</td><td class="small">${fmtDate(s.created_at)}</td>
            <td><form method="post" action="/admin/subscribers/${s.id}/delete" data-confirm="Erase this person's record permanently? Use this for a deletion request.">${csrfField(csrf)}<button class="linkbtn linkbtn--danger" type="submit">Erase</button></form></td></tr>`)}
        </tbody></table></div>`
      : html`<p class="empty">No subscribers yet.</p>`}`,
  });
}

/* ---------- workshops ---------- */

export function workshopsAdminPage({ user, csrf, workshops, interest, bookings, msg, problems = [] }) {
  return adminLayout({
    title: 'Workshops', user, csrf, active: 'workshops', msg, problems,
    body: html`<div class="head"><h1>Workshops</h1><a class="btn" href="/admin/workshops/new">New workshop</a></div>
    <p class="muted">A workshop is shown as "proposed" until every detail is real. Only a confirmed workshop shows a date, a price and a booking form.</p>
    ${workshops.length
      ? html`<div class="scroll scroll--wide"><table><thead><tr><th>Title</th><th>Status</th><th>When</th><th>Price</th><th>Interest</th><th>Bookings</th></tr></thead><tbody>
          ${workshops.map((w) => html`<tr><td class="cell-title"><a href="/admin/workshops/${w.id}">${w.title}</a>${w.is_demo ? html` <span class="sample">Sample</span>` : ''}</td>
            <td><span class="pill pill--${w.status === 'confirmed' ? 'published' : 'draft'}">${w.status === 'concept' ? 'Proposed' : w.status}</span></td>
            <td class="small">${w.starts_at ? fmtDateTime(w.starts_at) : 'Not set'}</td><td>${w.price_cents === null ? 'Not set' : rm(w.price_cents)}</td>
            <td class="num">${interest.filter((i) => i.workshop_id === w.id).length}</td>
            <td class="num">${bookings.filter((b) => b.workshop_id === w.id && b.status === 'confirmed').length} paid / ${bookings.filter((b) => b.workshop_id === w.id && b.status === 'requested').length} requested</td></tr>`)}
        </tbody></table></div>`
      : html`<p class="empty">No workshops yet. Readers can still register general interest on the public page.</p>`}

    <h2>Bookings</h2>
    ${bookings.length
      ? html`<div class="scroll scroll--wide"><table><thead><tr><th>Person</th><th>Workshop</th><th>Requested</th><th>Record payment</th></tr></thead><tbody>
          ${bookings.map((b) => html`<tr><td class="cell-main">${b.name}<br><span class="small">${b.email}</span></td><td>${b.workshop_title}<br><span class="small muted">List price ${rm(b.price_cents)}</span></td><td class="small">${fmtDateTime(b.created_at)}</td>
            <td class="cell-form"><form method="post" action="/admin/bookings/${b.id}" class="inline">${csrfField(csrf)}
              <select name="status" aria-label="Status">${['requested', 'confirmed', 'cancelled', 'refunded'].map((s) => html`<option value="${s}"${sel(b.status === s)}>${s}</option>`)}</select>
              <input type="number" name="amount_myr" step="0.01" min="0" value="${b.amount_cents ? b.amount_cents / 100 : ''}" placeholder="RM received" aria-label="Amount received in ringgit">
              <input type="text" name="payment_ref" value="${b.payment_ref}" placeholder="Payment reference" aria-label="Payment reference">
              <button class="btn btn--quiet" type="submit">Save</button></form></td></tr>`)}
        </tbody></table></div>
        <p class="small muted">Revenue on the dashboard counts only bookings marked "confirmed" with an amount received.</p>`
      : html`<p class="empty">No bookings yet.</p>`}

    <h2>Registered interest (${interest.length})</h2>
    ${interest.length
      ? html`<div class="scroll scroll--wide"><table><thead><tr><th>Person</th><th>Workshop</th><th>Would pay</th><th>Format</th><th>Question</th><th>Date</th></tr></thead><tbody>
          ${interest.map((i) => html`<tr><td class="cell-main">${i.name || ''}<br><span class="small">${i.email}</span></td><td>${i.workshop_title || 'General'}</td><td>${PRICE_BANDS[i.price_band] || ''}</td><td>${FORMAT_PREFS[i.format_pref] || ''}</td><td class="small">${i.question}</td><td class="small">${fmtDate(i.created_at)}</td></tr>`)}
        </tbody></table></div>`
      : html`<p class="empty">No one has registered interest yet.</p>`}`,
  });
}

export function workshopEditor({ user, csrf, workshop: w, confirmCheck, msg, problems = [] }) {
  const isNew = !w.id;
  const action = isNew ? '/admin/workshops' : `/admin/workshops/${w.id}`;
  return adminLayout({
    title: isNew ? 'New workshop' : w.title, user, csrf, active: 'workshops', msg, problems,
    body: html`<div class="head"><div><p class="crumb"><a href="/admin/workshops">Workshops</a></p>
    <h1 class="h1--long">${isNew ? 'New workshop' : w.title} ${w.is_demo ? html`<span class="sample">Sample</span>` : ''}</h1></div></div>
    <div class="editor">
      <form method="post" action="${action}" class="stack editor__main">${csrfField(csrf)}
        <h2>Concept <span class="hint">Shown publicly as "Proposed. Not yet scheduled."</span></h2>
        <label>Title<input type="text" name="title" value="${w.title || ''}" required></label>
        <label>Summary<textarea name="summary" rows="2">${w.summary || ''}</textarea></label>
        <label>Description<textarea name="description" rows="6">${w.description || ''}</textarea></label>
        <h2>Confirmed details <span class="hint">All required before the workshop can be advertised or booked. Leave blank until real.</span></h2>
        <div class="grid2">
          <label>Presenter<input type="text" name="presenter" value="${w.presenter || ''}"></label>
          <label>Presenter's credentials<input type="text" name="presenter_bio" value="${w.presenter_bio || ''}"></label>
          <label>Date and start time (Malaysia time)<input type="datetime-local" name="starts_at_local" value="${toLocalInput(w.starts_at)}"></label>
          <label>Duration in minutes<input type="number" name="duration_minutes" min="0" value="${w.duration_minutes ?? ''}"></label>
          <label>Price in ringgit <span class="hint">0 for free.</span><input type="number" name="price_myr" min="0" step="0.01" value="${w.price_cents === null || w.price_cents === undefined ? '' : w.price_cents / 100}"></label>
          <label>Capacity<input type="number" name="capacity" min="0" value="${w.capacity ?? ''}"></label>
          <label>Format<input type="text" name="delivery" value="${w.delivery || ''}" placeholder="e.g. Live online"></label>
          <label>Platform or venue<input type="text" name="delivery_details" value="${w.delivery_details || ''}" placeholder="e.g. Zoom; link sent on booking"></label>
        </div>
        <label>Scope: what is and is not covered<textarea name="scope" rows="5">${w.scope || ''}</textarea></label>
        <label>Payment link <span class="hint">An https:// page on your payment provider. Optional if instructions are given.</span><input type="url" name="payment_url" value="${w.payment_url || ''}"></label>
        <label>Payment instructions <span class="hint">Shown after someone requests a place.</span><textarea name="payment_instructions" rows="2">${w.payment_instructions || ''}</textarea></label>
        <p class="savebar"><button class="btn" type="submit">Save</button></p>
      </form>
      ${isNew
        ? ''
        : html`<aside class="editor__side"><section class="panel panel--flow">
            <h2>Status: ${w.status === 'concept' ? 'Proposed' : w.status}</h2>
            ${w.status === 'confirmed'
              ? html`<p>Confirmed by ${w.confirmed_by}, ${fmtDateTime(w.confirmed_at)}. Open for booking requests.</p>
                  <form method="post" action="${action}/status">${csrfField(csrf)}<input type="hidden" name="status" value="concept"><button class="btn btn--quiet" type="submit">Withdraw to "proposed"</button></form>`
              : html`${confirmCheck.ok
                  ? html`<p>Every required detail is present.</p>`
                  : html`<div class="todo"><p><strong>Before this can be advertised:</strong></p><ul>${confirmCheck.problems.map((p) => html`<li>${p}</li>`)}</ul></div>`}
                  <form method="post" action="${action}/status" class="stack">${csrfField(csrf)}<input type="hidden" name="status" value="confirmed">
                    <label class="check"><input type="checkbox" name="confirm" value="1" required> <span>I confirm the presenter has agreed, and the date, price and delivery arrangements above are real.</span></label>
                    <button class="btn" type="submit">Confirm and open for booking</button></form>`}
            <form method="post" action="${action}/status" class="minor">${csrfField(csrf)}<input type="hidden" name="status" value="${w.status === 'hidden' ? 'concept' : 'hidden'}"><button class="linkbtn" type="submit">${w.status === 'hidden' ? 'Show on the public page as proposed' : 'Hide from the public page'}</button></form>
          </section></aside>`}
    </div>`,
  });
}

/* ---------- enquiries ---------- */

export function enquiriesPage({ user, csrf, enquiries, settings, msg }) {
  return adminLayout({
    title: 'Enquiries', user, csrf, active: 'enquiries', msg,
    body: html`<h1>Legal help enquiries</h1>
    <p class="notice">${helpOpen(settings) ? html`The enquiry form is open. Readers are told it is received by: <strong>${settings.help_recipient}</strong>` : html`The enquiry form is closed. Open it in <a href="/admin/settings">Settings</a> once you have decided who receives enquiries and how they are connected to Lawgistics.`}
      Passing enquiries to lawyers is ${settings.introductions_enabled === '1' ? 'enabled for readers who give separate consent' : 'disabled'}. This system has no feature for referral fees.</p>
    <p class="small muted">These messages can contain sensitive personal information. Erase them when they are no longer needed.</p>
    ${enquiries.length
      ? html`<ul class="list list--cards">${enquiries.map((e) => html`<li>
          <p class="enq__who"><strong>${e.name}</strong> · <a href="mailto:${e.email}">${e.email}</a>${e.phone ? ` · ${e.phone}` : ''} · <span class="small muted">${fmtDateTime(e.created_at)}</span></p>
          <p class="small muted">Topic: ${TOPIC_BY_SLUG[e.topic]?.name || 'Other'}. Told it would be received by: ${e.recipient_snapshot}.${e.connection_snapshot ? html` Told of the connection to Lawgistics: ${e.connection_snapshot}.` : ''} Consent to pass to a lawyer: ${e.consent_share_at ? `yes, ${fmtDateTime(e.consent_share_at)}` : 'no'}.</p>
          <p class="pre">${e.message}</p>
          <div class="row row--gap">
            <form method="post" action="/admin/enquiries/${e.id}" class="inline">${csrfField(csrf)}<select name="status" aria-label="Status">${['new', 'in_progress', 'closed'].map((s) => html`<option value="${s}"${sel(e.status === s)}>${s.replace('_', ' ')}</option>`)}</select><button class="btn btn--quiet" type="submit">Update</button></form>
            <form method="post" action="/admin/enquiries/${e.id}/delete" data-confirm="Erase this enquiry permanently?">${csrfField(csrf)}<button class="linkbtn linkbtn--danger" type="submit">Erase</button></form>
          </div></li>`)}</ul>`
      : html`<p class="empty">No enquiries.</p>`}`,
  });
}

/* ---------- settings ---------- */

export function settingsPage({ user, csrf, settings: s, msg, problems = [] }) {
  return adminLayout({
    title: 'Settings', user, csrf, active: 'settings', msg, problems,
    body: html`<h1>Settings</h1>
    <form method="post" action="/admin/settings" class="stack narrow">${csrfField(csrf)}
      <h2>Publisher</h2>
      <label>Legal name of the publisher <span class="hint">Shown on the About and Privacy pages.</span><input type="text" name="org_name" value="${s.org_name || ''}"></label>
      <label>Public contact email <span class="hint">For corrections and personal data requests.</span><input type="email" name="contact_email" value="${s.contact_email || ''}"></label>
      <label>Independence statement <span class="hint">Shown on the About and For lawyers pages, word for word. Write only what is true and will stay true, for example: "We do not accept payment for coverage, and whether a lawyer or firm works with the Lawgistics platform has no bearing on what we report." Leave empty to make no statement.</span><textarea name="independence_statement" rows="3">${s.independence_statement || ''}</textarea></label>

      <h2>Legal help enquiries</h2>
      ${s.help_enabled === '1' && !helpOpen(s) ? html`<p class="notice">The enquiry form is closed. It opens only when the recipient and their connection to Lawgistics are both filled in below. Introductions stay off while the form is closed.</p>` : ''}
      <label class="check"><input type="checkbox" name="help_enabled" value="1"${chk(s.help_enabled === '1')}> <span>Accept enquiries on the legal help page</span></label>
      <label>Who receives an enquiry <span class="hint">Shown to the reader word for word before they write. Name the person or organisation and say whether they are a law firm. Required to open the form.</span><textarea name="help_recipient" rows="2">${s.help_recipient || ''}</textarea></label>
      <label>Connection to Lawgistics <span class="hint">Shown to the reader word for word. Say how the recipient, and any lawyer an enquiry may be passed to, is connected to Lawgistics, including through its practice platform for lawyers and any fee or referral arrangement. If there is no connection, say so. Required to open the form.</span><textarea name="help_connection" rows="3">${s.help_connection || ''}</textarea></label>
      <label>What happens next <span class="hint">Optional. Shown to the reader.</span><textarea name="help_process" rows="2">${s.help_process || ''}</textarea></label>
      <label>Notify this address when an enquiry arrives <span class="hint">Needs email configured. The notification never contains the enquiry.</span><input type="email" name="help_notify_email" value="${s.help_notify_email || ''}"></label>

      <h2>Introductions to lawyers</h2>
      <p class="notice">Disabled by default. When enabled, readers see a second, optional consent box allowing their enquiry to be passed to a lawyer. Lawgistics also runs a practice platform that refers matters to lawyers in its network, so an introduction from this site may reach a lawyer who has a commercial relationship with Lawgistics. Readers are shown the connection you describe above. This system has no feature for referral fees. Do not enable until the arrangement, and the professional conduct rules on publicity, touting and fee sharing that apply to the receiving lawyers, have been checked.</p>
      <label class="check"><input type="checkbox" name="introductions_enabled" value="1"${chk(s.introductions_enabled === '1')}> <span>Offer readers the option of being introduced to a lawyer</span></label>
      <div class="grid2"><label>Verified by <span class="hint">Required to enable.</span><input type="text" name="introductions_verified_by" value="${s.introductions_verified_by || ''}"></label>
      <label>What was verified, and when <span class="hint">Required to enable.</span><input type="text" name="introductions_verified_note" value="${s.introductions_verified_note || ''}"></label></div>
      <p class="savebar"><button class="btn" type="submit">Save settings</button></p>
    </form>`,
  });
}
