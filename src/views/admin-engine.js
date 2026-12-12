import { html, raw } from '../html.js';
import {
  EDITIONS, CANDIDATE_STATUSES, TEXT_STATUSES, SOURCE_PERMISSIONS, COMPLAINT_KINDS, USER_ROLES, FLAG_TYPES, STATUS_LABEL,
} from '../constants.js';
import { fmtDate, fmtDateTime } from '../format.js';
import { adminLayout, noLawyerBanner } from './admin.js';
import {
  sel, chk, csrfField, severityPill, findingList, judgmentGateForm, editionName, permissionLabel,
} from './admin-parts.js';

/*
 * The engine, register, complaints and users pages (DESIGN.md "Admin pages", with A1, A2, A11, A25, A26, A29,
 * A30 and A37). Judgment text is never shown in a list: only its status and length.
 */

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const yesNo = (v) => (v ? 'Yes' : 'No');
const asList = (v) => {
  if (Array.isArray(v)) return v;
  try {
    const x = JSON.parse(String(v ?? '[]'));
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
};

/** The tabs on /admin/engine, in the order DESIGN.md gives. Drafting appears only while something is drafting. */
export const CANDIDATE_TABS = ['new', 'blocked', 'triaged', 'rejected', 'drafted', 'dismissed'];

function readyList(items) {
  return html`<ul class="ready">${items.map((r) => html`<li class="${r.ok ? 'is-ok' : r.optional ? 'is-opt' : 'is-todo'}"><strong>${r.ok ? 'Done' : r.optional ? 'Optional' : 'To do'}</strong> <span>${r.label}</span>${r.ok ? '' : html`<em>${r.how}</em>`}</li>`)}</ul>`;
}

function engineLinks() {
  return html`<p class="head__links"><a href="/admin/engine/intake">Enter a judgment</a> <a href="/admin/engine/sources">Sources</a> <a href="/admin/engine/rules">Rules</a> <a href="/admin/restrictions">Register</a></p>`;
}

/* ---------- candidates ---------- */

function scoresBlock(scores) {
  if (!scores) return html`<p class="small muted">Not scored yet.</p>`;
  const parts = [['fresh', 'Fresh'], ['searchable', 'Searchable'], ['brand', 'Known name'], ['relatable', 'Relatable']].filter(([k]) => scores[k] !== undefined);
  const reasons = scores.reasons && typeof scores.reasons === 'object' ? scores.reasons : {};
  return html`<p class="small"><strong>Score ${scores.total ?? 'not worked out'}</strong>${parts.length ? html`: ${parts.map(([k, l], i) => html`${i ? ', ' : ''}${l} ${scores[k]}`)}` : ''}${scores.by ? html` <span class="muted">(by ${scores.by === 'ai' ? 'AI' : 'the rules'})</span>` : ''}</p>
    ${Object.keys(reasons).length ? html`<ul class="small">${Object.entries(reasons).map(([k, r]) => html`<li>${k}: ${r}</li>`)}</ul>` : ''}`;
}

function releaseForm({ c, csrf, values = {}, seenKeys = [] }) {
  return html`<form method="post" action="/admin/engine/candidates/${c.id}/release" class="stack">${csrfField(csrf)}
    ${seenKeys.map((k) => html`<input type="hidden" name="seen_key" value="${k}">`)}
    <label>Why it may be drafted <span class="hint">Required. Your advice as a lawyer, recorded with your name.</span><textarea name="note" rows="3" required>${values.note || ''}</textarea></label>
    <label>What may not be published <span class="hint">Required. One name, word or item on each line. It goes on the register and every draft is checked against it. Write "Nothing further" only if that is your advice.</span><textarea name="may_not_publish" rows="4" required>${values.may_not_publish || ''}</textarea></label>
    <label>Instruction for the draft <span class="hint">Optional. Added to the drafting instructions, for example what to leave out.</span><textarea name="instruction" rows="2">${values.instruction || ''}</textarea></label>
    <button class="btn" type="submit">Release for drafting</button></form>`;
}

const draftForm = (c, csrf) =>
  html`<form method="post" action="/admin/engine/candidates/${c.id}/draft" class="inline">${csrfField(csrf)}<button class="btn btn--quiet" type="submit">Draft this</button></form>`;
const dismissForm = (c, csrf) =>
  html`<details><summary>Dismiss</summary><form method="post" action="/admin/engine/candidates/${c.id}/dismiss" class="stack">${csrfField(csrf)}
    <label>Why it is dismissed<textarea name="reason" rows="2" required></textarea></label><button class="btn btn--quiet" type="submit">Dismiss</button></form></details>`;

/** The actions a candidate offers at its status. Release is shown to lawyers only; the server refuses anyone else. */
function candidateActions({ c, csrf, canLawyer, compact = false, releaseValues = {}, seenKeys = [] }) {
  const out = [];
  if (c.status === 'triaged') out.push(draftForm(c, csrf));
  if (c.status === 'blocked') {
    out.push(canLawyer
      ? compact
        ? html`<p class="small"><a href="/admin/engine/candidates/${c.id}#release">Release, as a lawyer</a></p>`
        : html`<details id="release" open><summary>Release, as a lawyer</summary>${releaseForm({ c, csrf, values: releaseValues, seenKeys })}</details>`
      : html`<p class="small warn">Only a lawyer can release this.</p>`);
  }
  if (['new', 'blocked', 'triaged', 'rejected'].includes(c.status)) out.push(dismissForm(c, csrf));
  return out.length ? html`<div class="stack">${out}</div>` : compact ? '' : html`<p class="small muted">No actions at this stage.</p>`;
}

function candidateHeading(c, link = true) {
  const name = [c.citation, c.case_name].filter(Boolean).join(' ') || c.title || `Candidate ${c.id}`;
  return link ? html`<a href="/admin/engine/candidates/${c.id}">${name}</a>` : name;
}

function candidateCard({ c, csrf, source, findings, scores, canLawyer }) {
  return html`<li>
    <p><strong>${candidateHeading(c)}</strong> <span class="pill pill--draft">${CANDIDATE_STATUSES[c.status] || c.status}</span></p>
    <p class="small muted">${[c.court, c.decision_date, editionName(c.edition)].filter(Boolean).join(', ')}</p>
    <p class="small">Source: ${source ? html`${source.name} (${permissionLabel(source.permission)}${Number(source.ai_allowed) === 1 ? ', AI allowed' : ', no AI'})` : html`${c.source_key || 'not recorded'} (not in the registry)`}.
      Text: ${TEXT_STATUSES[c.text_status] || c.text_status}${c.text_length ? `, ${Number(c.text_length).toLocaleString('en')} characters` : ''}${c.text_cleared_at ? ', cleared' : ''}.</p>
    ${scoresBlock(scores)}
    ${c.reason ? html`<p class="small">${c.reason}</p>` : ''}
    ${c.article_id ? html`<p class="small"><a href="/admin/articles/${c.article_id}">Open the drafted article</a></p>` : ''}
    <details${findings.length && c.status === 'blocked' ? raw(' open') : ''}><summary>${plural(findings.length, 'finding')} from the legal gate</summary>${findingList(findings, { empty: 'The legal gate found nothing.' })}</details>
    ${candidateActions({ c, csrf, canLawyer, compact: true })}
  </li>`;
}

/* ---------- /admin/engine ---------- */

function gatePanel({ gate, canOwner, csrf, gateKey = '' }) {
  if (gate.error) {
    return html`<div class="errors" role="alert"><p><strong>The dry run could not be made.</strong> ${gate.error}</p><p>The legal gate cannot be applied until the dry run works.</p></div>`;
  }
  const r = gate.report;
  const withFindings = r.articles.filter((x) => x.wouldRaise.length);
  const articleRow = (x) => html`<li>
    <p><a href="/admin/articles/${x.id}">${x.title || `Article ${x.id}`}</a> <span class="small muted">${STATUS_LABEL[x.status] || x.status}, ${editionName(x.edition)}</span>${x.wouldComeDown ? html` <span class="warn">Would come down</span>` : ''}</p>
    ${x.wouldRaise.length ? findingList(x.wouldRaise) : html`<p class="small">An open check already needs a lawyer.</p>`}
  </li>`;
  const list = html`<p>${plural(r.articles.length, 'article')} checked. ${plural(r.comeDown.length, 'live article')} would come down. ${plural(withFindings.length, 'article')} would get new checks.</p>
    ${r.comeDown.length ? html`<h3>Live articles that would come down</h3><ul class="list">${r.comeDown.map(articleRow)}</ul>` : ''}
    ${withFindings.length ? html`<details><summary>Every article that would get new checks (${withFindings.length})</summary><ul class="list">${withFindings.map(articleRow)}</ul></details>` : ''}`;
  if (r.gate_applied_at) {
    return html`<p>Applied on ${fmtDateTime(r.gate_applied_at)}. Live articles are checked again every day, after every change and when the rules change.</p>
      <details><summary>What the gate would raise if it ran now</summary>${list}</details>`;
  }
  return html`<div class="notice"><p><strong>Not applied yet.</strong> Until an owner applies it, the engine does not run, the register takes nothing down, and live articles are not checked again. Read the dry run below first. It changes nothing.</p></div>
    ${list}
    ${canOwner
      ? html`<form method="post" action="/admin/engine/apply-gate" class="stack" data-confirm="Apply the legal gate to every existing article now? Articles listed as coming down are taken down at once.">${csrfField(csrf)}<input type="hidden" name="seen" value="${gateKey}">
          <label class="check"><input type="checkbox" name="confirm" value="1" required> <span>I have read the list above. Articles it says would come down are taken down at once.</span></label>
          <button class="btn" type="submit">Apply the legal gate to existing articles</button></form>`
      : html`<p class="small warn">Only an owner can apply it.</p>`}`;
}

function runsTable(runs) {
  if (!runs.length) return html`<p class="empty">No runs yet.</p>`;
  return html`<div class="scroll scroll--wide"><table><thead><tr><th>Started</th><th>Edition</th><th>How</th><th>Status</th><th class="num">Collected</th><th class="num">Held</th><th class="num">Triaged</th><th class="num">Drafted</th></tr></thead><tbody>
    ${runs.map((r) => {
      const errors = asList(r.errors);
      return html`<tr><td class="small">${fmtDateTime(r.started_at)}${r.started_by ? html`<br><span class="muted">${r.started_by}</span>` : ''}</td><td>${r.edition}</td><td>${r.trigger}</td><td>${r.status}${r.finished_at ? html`<br><span class="small muted">${fmtDateTime(r.finished_at)}</span>` : ''}</td>
        <td class="num">${r.collected}</td><td class="num">${r.blocked}</td><td class="num">${r.triaged}</td><td class="num">${r.drafted}</td></tr>
        ${r.report || errors.length ? html`<tr><td colspan="8" class="small">${r.report}${errors.length ? html`<details><summary>${plural(errors.length, 'problem')}</summary><ul>${errors.map((e) => html`<li>${e}</li>`)}</ul></details>` : ''}</td></tr>` : ''}`;
    })}
  </tbody></table></div>`;
}

export function enginePage({
  user, csrf, msg, problems = [], noLawyer, readiness, gate, canOwner, canLawyer, runs, runEditions, locks = {}, gateApplied,
  dryRun = null, tab, edition, counts, candidates, sourcesByKey, dropped, libraryStats, judgmentSourcesByEdition = {}, gateKey = '',
}) {
  const tabs = [...CANDIDATE_TABS, ...(counts.drafting ? ['drafting'] : [])];
  const tabLink = (s) => `/admin/engine?status=${s}${edition ? `&edition=${edition}` : ''}#candidates`;
  const neverChecked = gate.report ? gate.report.neverChecked : [];
  return adminLayout({
    title: 'Engine', user, csrf, active: 'engine', msg, problems,
    body: html`<div class="head"><h1>The engine</h1>${engineLinks()}</div>
    <p class="muted lede">The engine collects judgments from sources with a recorded permission, holds anything the legal gate finds, scores the rest and drafts the best. Nothing it drafts is published without a person's review and approval.</p>
    ${noLawyer ? noLawyerBanner() : ''}

    <section>
      <h2>Before the engine runs</h2>
      ${readyList(readiness)}
    </section>

    <section id="gate">
      <h2>The legal gate and existing articles</h2>
      ${gatePanel({ gate, canOwner, csrf, gateKey })}
    </section>

    <section id="never-checked">
      <h2>Live court updates never checked against the judgment</h2>
      ${neverChecked.length
        ? html`<p class="hint">Published before the legal gate was applied, so no judgment has been read for them. Paste each judgment and the gate reads it.</p>
          <ul class="list">${neverChecked.map((x) => html`<li>
            <p><a href="/admin/articles/${x.id}">${x.title || `Article ${x.id}`}</a> <span class="small muted">${editionName(x.edition)}</span></p>
            <details><summary>Run the legal gate on the judgment</summary>${judgmentGateForm({ action: `/admin/articles/${x.id}/judgment`, csrf, article: null, sources: judgmentSourcesByEdition[x.edition] || [] })}</details>
          </li>`)}</ul>`
        : html`<p class="empty">None.</p>`}
    </section>

    <section id="run">
      <h2>Run the engine</h2>
      ${gateApplied ? '' : html`<p class="notice">A real run waits until an owner applies the legal gate to existing articles. A dry run works now: it fetches nothing, calls no AI and changes nothing.</p>`}
      <div class="row row--gap">${runEditions.map((ed) => html`<form method="post" action="/admin/engine/run" class="inline">${csrfField(csrf)}<input type="hidden" name="edition" value="${ed}">
        <button class="btn btn--quiet" type="submit"${gateApplied && !locks[ed] ? '' : raw(' disabled')}>Run now: ${editionName(ed)}</button>
        <button class="linkbtn" type="submit" name="dry_run" value="1">Dry run</button>${locks[ed] ? html` <span class="small warn">A run is in progress</span>` : ''}</form>`)}</div>
      ${dryRun ? html`<h3>Dry run</h3><p class="pre">${dryRun}</p>` : ''}
      <h3>Recent runs</h3>
      ${runsTable(runs)}
    </section>

    <section id="candidates">
      <h2>Candidates</h2>
      <p class="filters">${tabs.map((s) => html`<a href="${tabLink(s)}"${tab === s ? raw(' aria-current="true"') : ''}>${CANDIDATE_STATUSES[s] || s} <span class="n">(${counts[s] || 0})</span></a>`)}</p>
      <p class="small">Edition: <a href="/admin/engine?status=${tab}#candidates"${edition ? '' : raw(' aria-current="true"')}>All</a>${Object.keys(EDITIONS).map((ed) => html` · <a href="/admin/engine?status=${tab}&amp;edition=${ed}#candidates"${edition === ed ? raw(' aria-current="true"') : ''}>${EDITIONS[ed].name}</a>`)}</p>
      ${candidates.length
        ? html`<ul class="list list--cards">${candidates.map((c) => candidateCard({ c, csrf, canLawyer, source: sourcesByKey[c.source_key], findings: c.findings, scores: c.scores }))}</ul>`
        : html`<p class="empty">No candidates here.</p>`}
    </section>

    <section id="library">
      <h2>Library entries the legal gate dropped</h2>
      <p class="hint">Entries in the case library index with a block finding are left out of the site, the newsletter and The Court Edit. ${libraryStats.gatedAt ? `Last checked ${fmtDateTime(libraryStats.gatedAt)}.` : 'Not checked yet.'}${libraryStats.gateError ? ` ${libraryStats.gateError}` : ''}</p>
      ${dropped.length
        ? html`<ul class="list">${dropped.map((d) => html`<li><p><strong>${d.title}</strong> <span class="small muted">${d.court || ''}</span></p>${findingList(d.findings)}</li>`)}</ul>`
        : html`<p class="empty">None dropped.</p>`}
    </section>`,
  });
}

/* ---------- one candidate ---------- */

export function candidatePage({ user, csrf, msg, problems = [], c, source, findings, scores, article, canLawyer, releaseValues = null, noLawyer = false, seenKeys = [] }) {
  const row = (label, value) => (value !== '' && value !== null && value !== undefined ? html`<tr><th scope="row">${label}</th><td>${value}</td></tr>` : '');
  const files = asList(c.file_numbers);
  const released = asList(c.released_keys);
  return adminLayout({
    title: `Candidate ${c.id}`, user, csrf, active: 'engine', msg, problems,
    body: html`<div class="head"><div><p class="crumb"><a href="/admin/engine?status=${c.status}#candidates">Engine</a></p><h1 class="h1--long">${candidateHeading(c, false)}</h1></div></div>
    ${noLawyer && c.status === 'blocked' ? noLawyerBanner() : ''}
    <p><span class="pill pill--draft">${CANDIDATE_STATUSES[c.status] || c.status}</span> ${editionName(c.edition)} edition</p>
    <div class="cols">
      <section>
        <h2>The judgment</h2>
        <div class="scroll"><table><tbody>
          ${row('Citation', c.citation)}
          ${row('Case name', c.case_name)}
          ${row('Court', c.court)}
          ${row('Decision date', c.decision_date)}
          ${row('File numbers', files.join(', '))}
          ${row('Parties', c.parties_text)}
          ${row('Restriction or notice', c.restriction_notice)}
          ${row('Appeal from', c.appeal_from)}
          ${row('Source', source ? `${source.name} (${permissionLabel(source.permission)}${Number(source.ai_allowed) === 1 ? ', AI allowed' : ', no AI'})` : `${c.source_key || 'not recorded'} (not in the registry)`)}
          ${row('Link', c.url ? html`<a href="${c.url}" target="_blank" rel="noopener noreferrer">${c.url}</a>` : '')}
          ${row('Text', `${TEXT_STATUSES[c.text_status] || c.text_status}${c.text_length ? `, ${Number(c.text_length).toLocaleString('en')} characters` : ''}${c.text_cleared_at ? `, cleared ${fmtDate(c.text_cleared_at)}` : ''}`)}
          ${row('Fetch note', c.fetch_note)}
          ${row('Entered by', c.created_by ? `${c.created_by}, ${fmtDateTime(c.created_at)}` : fmtDateTime(c.created_at))}
          ${row('Released by', c.released_by ? `${c.released_by}, ${fmtDateTime(c.released_at)}` : '')}
          ${row('Why it was released', c.release_note)}
          ${row('Instruction for the draft', c.release_instruction)}
          ${row('Findings covered by the release', released.length ? released.join(', ') : '')}
        </tbody></table></div>
        <p class="small muted">The text of the judgment is kept for the legal gate and the draft, and is not shown here.</p>
        ${c.reason ? html`<p>${c.reason}</p>` : ''}
        ${article ? html`<p><a class="btn btn--quiet" href="/admin/articles/${article.id}">Open the article: ${article.title || 'untitled draft'}</a></p>` : ''}
      </section>
      <section>
        <h2>The legal gate</h2>
        ${findingList(findings, { empty: 'The legal gate found nothing.' })}
        <h2>Scores</h2>
        ${scoresBlock(scores)}
        <h2>Actions</h2>
        ${candidateActions({ c, csrf, canLawyer, compact: false, releaseValues: releaseValues || {}, seenKeys })}
      </section>
    </div>`,
  });
}

/* ---------- intake ---------- */

export function intakePage({ user, csrf, msg, problems = [], values = {}, sources, siteEdition }) {
  const v = values || {};
  // No edition is chosen for the editor: the one a judgment belongs to depends on the court (review F13).
  const ed = v.edition || '';
  return adminLayout({
    title: 'Enter a judgment', user, csrf, active: 'engine', msg, problems,
    body: html`<div class="head"><div><p class="crumb"><a href="/admin/engine">Engine</a></p><h1>Enter a judgment</h1></div></div>
    <p class="muted lede">Paste a judgment you hold a copy of. The legal gate reads all of it first. If it finds something only a lawyer can clear, the judgment is held. Otherwise it is scored and drafted in the background, and you go to its record at once.</p>
    ${sources.length ? '' : html`<div class="errors"><p>No judgment source has a recorded permission yet, so nothing can be entered. An owner records permissions on <a href="/admin/engine/sources">Sources</a>.</p></div>`}
    <form method="post" action="/admin/engine/intake" class="stack narrow">${csrfField(csrf)}
      <div class="grid2">
        <label>Edition <span class="hint">The country of the court that gave the judgment.</span><select name="edition" required><option value="">Choose</option>${Object.entries(EDITIONS).map(([k, e]) => html`<option value="${k}"${sel(ed === k)}>${e.name}</option>`)}</select></label>
        <label>Where the judgment came from<select name="source_key" required><option value="">Choose</option>${sources.map((s) => html`<option value="${s.key}"${sel(v.source_key === s.key)}>${s.name} (${editionName(s.edition)}, ${permissionLabel(s.permission)})</option>`)}</select></label>
      </div>
      <label>Link to the judgment <span class="hint">Optional. Starts with https://. It is not fetched: paste the text below.</span><input type="url" name="url" value="${v.url || ''}" inputmode="url"></label>
      <div class="grid2">
        <label>Citation<input type="text" name="citation" value="${v.citation || ''}" maxlength="120"></label>
        <label>Case name<input type="text" name="case_name" value="${v.case_name || ''}"></label>
        <label>Court<input type="text" name="court" value="${v.court || ''}"></label>
        <label>Decision date<input type="date" name="decision_date" value="${v.decision_date || ''}"></label>
      </div>
      <label>Restriction or notice on the judgment <span class="hint">Required. Copy any suppression, non-publication or anonymisation notice. Write "None shown" if it shows none.</span><textarea name="restriction_notice" rows="2" required>${v.restriction_notice || ''}</textarea></label>
      <label>File number or numbers <span class="hint">Required. As printed on the judgment. Write "None shown" if it shows none.</span><input type="text" name="file_numbers" value="${v.file_numbers || ''}" required></label>
      <label>Parties <span class="hint">Required. As the judgment names them.</span><textarea name="parties" rows="2" required>${v.parties || ''}</textarea></label>
      <label>The full judgment <span class="hint">Required. Paste all of it, including the cover page and the orders. Under 2,000 characters, the legal gate holds it.</span><textarea name="text" rows="16" required>${v.text || ''}</textarea></label>
      <p class="savebar"><button class="btn" type="submit">Enter the judgment</button></p>
    </form>`,
  });
}

/* ---------- sources ---------- */

export function sourcesPage({ user, csrf, msg, problems = [], sources, canOwner, values = {} }) {
  return adminLayout({
    title: 'Judgment sources', user, csrf, active: 'engine', msg, problems,
    body: html`<div class="head"><div><p class="crumb"><a href="/admin/engine">Engine</a></p><h1>Judgment sources</h1></div></div>
    <p class="muted lede">Where judgments come from, and what may be done with them. The engine collects only from a source marked "Automatic collection allowed". A person may enter a judgment only from a source with a recorded permission. AI reads a judgment only when its source allows it.</p>
    ${canOwner ? '' : html`<p class="notice">Only an owner can record a permission.</p>`}
    <ul class="list list--cards">${sources.map((s) => {
      const v = values[s.key] || {};
      const feed = s.kind === 'rss' || s.kind === 'atom';
      return html`<li id="source-${s.key}">
        <p><strong>${s.name}</strong> <span class="small muted">${s.key}, ${editionName(s.edition)}, ${s.kind === 'manual' ? 'entered by hand' : `${s.kind} feed`}</span></p>
        <p><span class="pill ${s.permission === 'auto_allowed' || s.permission === 'person_only' ? 'pill--published' : s.permission === 'refused' ? 'pill--warn' : 'pill--draft'}">${permissionLabel(s.permission)}</span>
          <span class="small">AI allowed: ${yesNo(Number(s.ai_allowed) === 1)}. Collection switched on: ${yesNo(Number(s.enabled) === 1)}.</span></p>
        ${feed ? html`<p class="small">Feed: ${s.feed_url || 'none'}. Allowed hosts: ${s.hosts.length ? s.hosts.join(', ') : 'none'}.</p>` : ''}
        ${s.permission_note ? html`<p class="small">Recorded${s.permission_by ? ` by ${s.permission_by}` : ''}${s.permission_at ? `, ${fmtDateTime(s.permission_at)}` : ''}: ${s.permission_note}</p>` : ''}
        ${s.research_note ? html`<p class="small muted">Research note: ${s.research_note}</p>` : ''}
        ${canOwner
          ? html`<details${values[s.key] ? raw(' open') : ''}><summary>Record a permission</summary>
              <form method="post" action="/admin/engine/sources/${s.key}" class="stack">${csrfField(csrf)}
                <label>Permission<select name="permission" required>${Object.entries(SOURCE_PERMISSIONS).map(([k, l]) => html`<option value="${k}"${sel((v.permission ?? s.permission) === k)}>${l}</option>`)}</select></label>
                <label class="check"><input type="checkbox" name="ai_allowed" value="1"${chk(v.permission ? v.ai_allowed === '1' : Number(s.ai_allowed) === 1)}> <span>AI may read judgments from this source. Ignored unless the permission allows collection or entry.</span></label>
                ${feed ? html`<input type="hidden" name="has_enabled" value="1"><label class="check"><input type="checkbox" name="enabled" value="1"${chk(v.permission ? v.enabled === '1' : Number(s.enabled) === 1)}> <span>Collect from the feed on each run</span></label>
                  <label>Feed address <span class="hint">https only.</span><input type="url" name="feed_url" value="${v.feed_url ?? s.feed_url}"></label>
                  <label>Allowed hosts <span class="hint">Space or comma separated. Must include the feed's own host.</span><input type="text" name="allowed_hosts" value="${v.allowed_hosts ?? s.hosts.join(' ')}"></label>` : ''}
                <label>Where the permission comes from <span class="hint">Required. For example the terms you read and when, or the written consent you hold.</span><textarea name="note" rows="3" required>${v.note || ''}</textarea></label>
                <button class="btn btn--quiet" type="submit">Record permission</button></form></details>`
          : ''}
      </li>`;
    })}</ul>`,
  });
}

/* ---------- rules ---------- */

export function rulesPage({ user, csrf, rules, rulesHash, stageLabels = {} }) {
  return adminLayout({
    title: 'Legal gate rules', user, csrf, active: 'engine',
    body: html`<div class="head"><div><p class="crumb"><a href="/admin/engine">Engine</a></p><h1>The legal gate's rules</h1></div></div>
    <p class="muted lede">Every rule the legal gate runs, with how serious its finding is and the law behind it. Every legal basis is still to confirm with a lawyer. This page is read only. Rules version ${String(rulesHash || '').slice(0, 12)}.</p>
    <ul class="list list--cards">${rules.map((r) => html`<li id="rule-${r.id}">
      <p><strong>${r.id}</strong> ${severityPill(r.severity)}${r.sticky ? html` <span class="pill pill--draft">Sticky</span>` : ''}</p>
      <p>${r.description}</p>
      <p class="small">Raises: ${FLAG_TYPES[r.flag_type] || r.flag_type}. Editions: ${(r.editions || []).map(editionName).join(', ')}. Checked on: ${(r.stages || []).join(', ')}. Reads: ${(r.scope || []).join(', ')}. ${r.sticky ? 'Sticky: a finding stays until a lawyer confirms, even when the words go.' : 'Not sticky: a finding goes when the text no longer trips it.'}</p>
      ${r.severity_note ? html`<p class="small">${r.severity_note}</p>` : ''}
      ${r.message ? html`<p class="small muted">Message: ${r.message}</p>` : ''}
      <p class="small"><strong>Basis:</strong> ${r.basis}</p>
      ${Array.isArray(r.basis_detail) && r.basis_detail.length
        ? html`<div class="scroll"><table><thead><tr><th>Instrument</th><th>Provision</th><th>Note</th><th>Confidence</th></tr></thead><tbody>${r.basis_detail.map((b) => html`<tr><td>${b.instrument}</td><td>${b.provision}</td><td class="small">${b.note}</td><td class="small">${b.confidence}</td></tr>`)}</tbody></table></div>`
        : ''}
    </li>`)}</ul>
    ${Object.keys(stageLabels).length ? html`<h2>Procedural stages</h2><ul>${Object.entries(stageLabels).map(([k, l]) => html`<li><code>${k}</code>: ${l}</li>`)}</ul>` : ''}`,
  });
}

/* ---------- the restrictions register ---------- */

function previewBox(preview) {
  if (!preview) return '';
  return html`<div class="${preview.count && preview.regateNow ? 'errors' : 'notice'}" id="preview" role="status">
    <p><strong>${preview.message}</strong></p>
    ${preview.articles.length ? html`<ul class="list">${preview.articles.map((a) => html`<li><p><a href="/admin/articles/${a.id}">${a.title || `Article ${a.id}`}</a> <span class="small muted">${STATUS_LABEL[a.status] || a.status}, ${editionName(a.edition)}</span></p>${findingList(a.findings)}</li>`)}</ul>` : ''}
    ${preview.shortMessage ? html`<p>${preview.shortMessage}</p>` : ''}
  </div>`;
}

export function restrictionsPage({
  user, csrf, msg, problems = [], list, state, canLawyer, preview = null, previewKey = '', values = {}, siteEdition, statusCode,
}) {
  const v = values || {};
  const ed = v.edition || siteEdition;
  const states = [['active', 'In force'], ['expired', 'Expired'], ['removed', 'Removed'], ['all', 'All']];
  const confirmed = Boolean(preview && preview.ok && previewKey);
  return adminLayout({
    title: 'Restrictions register', user, csrf, active: 'restrictions', msg, problems,
    body: html`<h1>Restrictions register</h1>
    <p class="muted lede">Suppression and non-publication orders and notices, entered from court lists, court registers, a lawyer, or a complaint. An entry in force holds every candidate, article, social draft and library entry it matches. Anyone can add an entry. Only a lawyer sets an expiry or removes one.</p>

    <section id="add">
      <h2>Add an entry</h2>
      <form method="post" action="/admin/restrictions/preview" class="stack narrow">${csrfField(csrf)}
        ${v.complaint_id ? html`<input type="hidden" name="complaint_id" value="${v.complaint_id}"><p class="small">Made from complaint ${v.complaint_id}.</p>` : ''}
        <div class="grid2">
          <label>Edition<select name="edition">${[...Object.keys(EDITIONS), '*'].map((k) => html`<option value="${k}"${sel(ed === k)}>${editionName(k)}</option>`)}</select></label>
          <label>Court<input type="text" name="court" value="${v.court || ''}"></label>
        </div>
        <label>Case reference <span class="hint">The citation or file number, one on each line. Needed unless you give names or words below.</span><textarea name="case_ref" rows="2">${v.case_ref || ''}</textarea></label>
        <label>Names or words that may not be published <span class="hint">One on each line. A short single word, under 5 letters, can match many articles and needs a second tick.</span><textarea name="terms" rows="4">${v.terms || ''}</textarea></label>
        <label>What the order or notice says<textarea name="order_text" rows="3">${v.order_text || ''}</textarea></label>
        <div class="grid2">
          <label>Where it came from<input type="text" name="source" value="${v.source || ''}" placeholder="e.g. Court media list, 6 December"></label>
          <label>Date received<input type="date" name="received_at" value="${v.received_at || ''}"></label>
        </div>
        ${canLawyer
          ? html`<label>Expiry date <span class="hint">Lawyer only. Optional. Leave empty if the order has no end date.</span><input type="date" name="expires_at" value="${v.expires_at || ''}"></label>`
          : html`<p class="small muted">An entry added here has no expiry. A lawyer can add one later.</p>`}
        ${previewBox(preview)}
        ${confirmed
          ? html`<input type="hidden" name="preview_key" value="${previewKey}">
            <label class="check"><input type="checkbox" name="confirm" value="1" required> <span>I have read what this entry takes down, and want to add it.</span></label>
            ${preview.needsShortConfirm ? html`<label class="check"><input type="checkbox" name="confirm_short" value="1" required> <span>I know a short word can match many articles, and want to add it anyway.</span></label>` : ''}`
          : ''}
        <div class="row row--gap">
          <button class="btn btn--quiet" type="submit">${confirmed ? 'Preview again' : 'Preview what it takes down'}</button>
          ${confirmed ? html`<button class="btn" type="submit" formaction="/admin/restrictions">Add to the register</button>` : ''}
        </div>
      </form>
    </section>

    <section id="register">
      <h2>The register</h2>
      <p class="filters">${states.map(([k, l]) => html`<a href="/admin/restrictions?state=${k}#register"${state === k ? raw(' aria-current="true"') : ''}>${l}</a>`)}</p>
      ${list.length
        ? html`<ul class="list list--cards">${list.map((r) => html`<li id="entry-${r.id}">
            <p><strong>Entry ${r.id}</strong> <span class="pill ${r.state === 'active' ? 'pill--warn' : 'pill--draft'}">${r.state === 'active' ? 'In force' : r.state === 'expired' ? 'Expired' : 'Removed'}</span> <span class="small muted">${editionName(r.edition)}${r.court ? `, ${r.court}` : ''}</span></p>
            ${r.case_ref ? html`<p class="small">Case reference: ${r.case_ref}</p>` : ''}
            ${r.terms_list.length ? html`<p class="small">Names or words: ${r.terms_list.join('; ')}</p>` : ''}
            ${r.order_text ? html`<p class="small">${r.order_text}</p>` : ''}
            <p class="small muted">${r.source ? `${r.source}. ` : ''}Received ${r.received_at || 'date not given'}. Added by ${r.added_by || 'unknown'}, ${fmtDateTime(r.created_at)}.${r.expires_at ? ` Expires ${r.expires_at}, set by ${r.expires_set_by || 'unknown'}.` : ' No expiry.'}</p>
            ${r.release ? html`<p class="small">Recorded at the release of <a href="/admin/engine/candidates/${r.candidate_id}">candidate ${r.candidate_id}</a>.</p>` : ''}
            ${r.complaint_id ? html`<p class="small">Made from <a href="/admin/complaints?status=all#complaint-${r.complaint_id}">complaint ${r.complaint_id}</a>.</p>` : ''}
            ${r.removed_at ? html`<p class="small">Removed by ${r.removed_by}, ${fmtDateTime(r.removed_at)}: ${r.removed_note}</p>` : ''}
            ${r.removed_at
              ? ''
              : canLawyer
                ? html`<div class="row row--gap">
                    <form method="post" action="/admin/restrictions/${r.id}/expiry" class="inline">${csrfField(csrf)}<label>Expiry <input type="date" name="expires_at" value="${/^\d{4}-\d{2}-\d{2}$/.test(String(r.expires_at || '')) ? r.expires_at : ''}"></label><button class="btn btn--quiet" type="submit">Save expiry</button></form>
                    <details><summary>Remove</summary><form method="post" action="/admin/restrictions/${r.id}/remove" class="stack" data-confirm="Remove this entry from the register?">${csrfField(csrf)}
                      <label>Why it is being removed<textarea name="note" rows="2" required></textarea></label><button class="btn btn--quiet" type="submit">Remove from the register</button></form></details>
                  </div>`
                : html`<p class="small warn">Only a lawyer can set an expiry or remove this.</p>`}
          </li>`)}</ul>`
        : html`<p class="empty">No entries here.</p>`}
    </section>`,
  });
}

/* ---------- complaints ---------- */

export function complaintsPage({ user, csrf, msg, problems = [], list, status, articles, values = {}, articleId = '' }) {
  const v = values || {};
  const statuses = [['open', 'Open'], ['closed', 'Closed'], ['all', 'All']];
  const chosenArticle = String(v.article_id ?? articleId ?? '');
  return adminLayout({
    title: 'Complaints', user, csrf, active: 'complaints', msg, problems,
    body: html`<h1>Complaints</h1>
    <p class="muted lede">Lawyers' letters, court orders, takedown and correction requests. A court order, a suppression or non-publication order and a lawyer's letter take the article down at once and open a register entry to complete. Every other kind raises a check, and a lawyer resolves the serious ones.</p>

    <section id="log">
      <h2>Log a complaint</h2>
      <form method="post" action="/admin/complaints" class="stack narrow">${csrfField(csrf)}
        <label>Kind<select name="kind" required><option value="">Choose</option>${Object.entries(COMPLAINT_KINDS).map(([k, x]) => html`<option value="${k}"${sel(v.kind === k)}>${x.label}${x.autoTakedown ? ': takes the article down at once' : x.severity === 'warn' ? ': an editor can resolve it' : ': held for a lawyer'}</option>`)}</select></label>
        <label>Article <span class="hint">Optional. The article the complaint is about.</span><select name="article_id"><option value="">No article</option>${articles.map((a) => html`<option value="${a.id}"${sel(chosenArticle === String(a.id))}>${a.title || `Untitled draft ${a.id}`} (${STATUS_LABEL[a.status] || a.status})</option>`)}</select></label>
        <label class="check"><input type="checkbox" name="take_down_now" value="1"${chk(v.take_down_now === '1')}> <span>Take it down now, whatever the kind</span></label>
        <label>What it says <span class="hint">Required. A short summary. Keep the letter itself where you keep correspondence.</span><textarea name="summary" rows="4" required>${v.summary || ''}</textarea></label>
        <div class="grid2">
          <label>From<input type="text" name="from_name" value="${v.from_name || ''}"></label>
          <label>Date received<input type="date" name="received_at" value="${v.received_at || ''}"></label>
        </div>
        <p class="savebar"><button class="btn" type="submit">Log the complaint</button></p>
      </form>
    </section>

    <section id="complaints">
      <h2>The log</h2>
      <p class="filters">${statuses.map(([k, l]) => html`<a href="/admin/complaints?status=${k}${articleId ? `&article=${articleId}` : ''}#complaints"${status === k ? raw(' aria-current="true"') : ''}>${l}</a>`)}</p>
      ${list.length
        ? html`<ul class="list list--cards">${list.map((c) => html`<li id="complaint-${c.id}">
            <p><strong>${COMPLAINT_KINDS[c.kind] ? COMPLAINT_KINDS[c.kind].label : c.kind}</strong> <span class="pill ${c.status === 'open' ? 'pill--warn' : 'pill--draft'}">${c.status === 'open' ? 'Open' : 'Closed'}</span> <span class="small muted">Received ${c.received_at || 'date not given'}${c.from_name ? `, from ${c.from_name}` : ''}</span></p>
            <p class="small">${c.summary}</p>
            ${c.article_id ? html`<p class="small">About <a href="/admin/articles/${c.article_id}">${c.article_title || `article ${c.article_id}`}</a>${c.article_status ? `, now ${STATUS_LABEL[c.article_status] || c.article_status}` : ''}.${c.took_down ? ' It was taken down when this was logged.' : ''}</p>` : ''}
            ${c.restriction_id ? html`<p class="small">Register <a href="/admin/restrictions?state=all#entry-${c.restriction_id}">entry ${c.restriction_id}</a>.</p>` : ''}
            <p class="small muted">Logged by ${c.logged_by || 'unknown'}, ${fmtDateTime(c.created_at)}.${c.closed_at ? ` Closed by ${c.handled_by || 'unknown'}, ${fmtDateTime(c.closed_at)}: ${c.action}` : ''}</p>
            ${c.status === 'open'
              ? html`<details><summary>Close</summary><form method="post" action="/admin/complaints/${c.id}/close" class="stack">${csrfField(csrf)}
                  <label>What was done <span class="hint">Closing it does not resolve the check on the article. A lawyer resolves that.</span><textarea name="action" rows="2" required></textarea></label><button class="btn btn--quiet" type="submit">Close the complaint</button></form></details>`
              : ''}
          </li>`)}</ul>`
        : html`<p class="empty">No complaints here.</p>`}
    </section>`,
  });
}

/* ---------- users ---------- */

export function usersPage({ user, csrf, msg, problems = [], list, values = {}, minPassword = 12 }) {
  const v = values || {};
  return adminLayout({
    title: 'Users', user, csrf, active: 'users', msg, problems,
    body: html`<h1>Users</h1>
    <p class="muted lede">Owners manage users, record source permissions and apply the legal gate. Being a lawyer is separate from the role: only an account recorded as a lawyer resolves checks held for a lawyer, releases held judgments and changes the register. Record someone as a lawyer only with a note of what you saw. A password you set here is temporary: the person chooses their own when they first sign in, and lawyer status counts only from then, so no owner ever knows a lawyer's password.</p>
    <div class="scroll scroll--wide"><table><thead><tr><th>Name</th><th>Role</th><th>Lawyer</th><th>Active</th><th>Change</th></tr></thead><tbody>
      ${list.map((u) => html`<tr id="user-${u.id}">
        <td class="cell-title">${u.name}<br><span class="small muted">${u.email}</span></td>
        <td>${USER_ROLES[u.role] || u.role}</td>
        <td>${Number(u.is_lawyer) === 1 ? html`Yes${Number(u.must_change_password) !== 0 ? html`, <strong>not in effect yet</strong>` : ''}<br><span class="small muted">${u.lawyer_note}${u.lawyer_set_by ? ` Recorded by ${u.lawyer_set_by}, ${fmtDateTime(u.lawyer_set_at)}.` : ''}</span>` : 'No'}</td>
        <td>${Number(u.active) === 1 ? 'Active' : 'Deactivated'}${Number(u.must_change_password) !== 0 ? html`<br><span class="small muted">Has not chosen their own password yet.</span>` : ''}</td>
        <td class="cell-form"><div class="stack">
          <form method="post" action="/admin/users/${u.id}/role" class="inline">${csrfField(csrf)}<select name="role" aria-label="Role for ${u.name}">${Object.entries(USER_ROLES).map(([k, l]) => html`<option value="${k}"${sel(u.role === k)}>${l}</option>`)}</select><button class="btn btn--quiet" type="submit">Save role</button></form>
          <details><summary>${Number(u.is_lawyer) === 1 ? 'Change lawyer status' : 'Record as a lawyer'}</summary><form method="post" action="/admin/users/${u.id}/lawyer" class="stack">${csrfField(csrf)}
            <label class="check"><input type="checkbox" name="is_lawyer" value="1"${chk(Number(u.is_lawyer) === 1)}> <span>This person is a lawyer</span></label>
            <label>Note <span class="hint">Required to record a lawyer. What you saw, for example "Advocate and solicitor, practising certificate seen 6 December 2026".</span><textarea name="lawyer_note" rows="2">${Number(u.is_lawyer) === 1 ? u.lawyer_note : ''}</textarea></label>
            <button class="btn btn--quiet" type="submit">Save</button></form></details>
          <form method="post" action="/admin/users/${u.id}/active" class="inline"${Number(u.active) === 1 ? raw(' data-confirm="Deactivate this account? They are signed out at once."') : ''}>${csrfField(csrf)}<input type="hidden" name="active" value="${Number(u.active) === 1 ? '0' : '1'}"><button class="linkbtn${Number(u.active) === 1 ? ' linkbtn--danger' : ''}" type="submit">${Number(u.active) === 1 ? 'Deactivate' : 'Reactivate'}</button></form>
        </div></td>
      </tr>`)}
    </tbody></table></div>

    <section id="add">
      <h2>Add a user</h2>
      <form method="post" action="/admin/users" class="stack narrow">${csrfField(csrf)}
        <div class="grid2">
          <label>Name <span class="hint">Shown in the history. Must differ from every other name.</span><input type="text" name="name" value="${v.name || ''}" maxlength="80" required></label>
          <label>Email<input type="email" name="email" value="${v.email || ''}" required></label>
          <label>Temporary password <span class="hint">At least ${minPassword} characters. Give it to them in person or by another channel. They must replace it with their own when they first sign in.</span><input type="password" name="password" minlength="${minPassword}" autocomplete="new-password" required></label>
          <label>Role<select name="role">${Object.entries(USER_ROLES).map(([k, l]) => html`<option value="${k}"${sel((v.role || 'editor') === k)}>${l}</option>`)}</select></label>
        </div>
        <p class="savebar"><button class="btn" type="submit">Add user</button></p>
      </form>
    </section>`,
  });
}

