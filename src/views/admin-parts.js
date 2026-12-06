import { html, raw } from '../html.js';
import { SEVERITIES, FLAG_TYPES, isLawyerSeverity, EDITIONS, SOURCE_PERMISSIONS } from '../constants.js';
import { ruleById } from '../gate/index.js';
import { isWorkflowRule } from '../workflow.js';

/*
 * Small pieces shared by the editorial pages (admin.js and admin-engine.js). Every value goes through the
 * escaping `html` template; nothing here builds markup from strings.
 */

export const sel = (on) => (on ? raw(' selected') : '');
export const chk = (on) => (on ? raw(' checked') : '');
export const csrfField = (csrf) => html`<input type="hidden" name="_csrf" value="${csrf}">`;

/** True when only a lawyer may clear something of this severity. An unknown severity counts as lawyer only (fail closed). */
export const lawyerOnlySeverity = (severity) => !SEVERITIES[severity] || isLawyerSeverity(severity);

/** A severity as a pill. An unknown value is shown as needing a lawyer. */
export function severityPill(severity) {
  const known = SEVERITIES[severity];
  const label = known ? known.label : 'Held for a lawyer (severity not recognised)';
  return html`<span class="pill ${lawyerOnlySeverity(severity) ? 'pill--warn' : 'pill--draft'}">${label}</span>`;
}

/** The rule behind a flag or finding: its id without the cand: prefix, and the rule row when there is one. */
export function ruleOf(ruleId) {
  const id = String(ruleId ?? '').replace(/^cand:/, '');
  return { id, fromCandidate: String(ruleId ?? '').startsWith('cand:'), rule: id ? ruleById(id) : null, workflow: id ? isWorkflowRule(id) : false };
}

/**
 * Whether a flag's rule is sticky (DECISIONS 1): kept when the text stops tripping it, until a lawyer confirms.
 * Workflow checks are not sticky; an automatic flag whose rule is not known counts as sticky (fail closed).
 * Returns null for a check raised by hand, which no sync ever removes.
 */
export function flagSticky(f) {
  if (!f.auto && !String(f.rule_id ?? '').startsWith('cand:')) return null;
  const r = ruleOf(f.rule_id);
  if (r.workflow) return false;
  if (f.flag_type === 'register_match') return true;
  return r.rule ? Boolean(r.rule.sticky) : true;
}

/** Evidence quoted from the text, escaped by the template. */
export const evidenceLine = (evidence) =>
  String(evidence ?? '').trim() ? html`<p class="small">Evidence: <q>${evidence}</q></p>` : '';

/** A list of gate findings: severity, rule, message and escaped evidence. */
export function findingList(findings, { empty = 'No findings.' } = {}) {
  const list = Array.isArray(findings) ? findings : [];
  if (!list.length) return html`<p class="small muted">${empty}</p>`;
  return html`<ul class="list">${list.map((f) => html`<li>
    <p>${severityPill(f.severity)} <strong>${FLAG_TYPES[f.flag_type] || f.flag_type || 'Check'}</strong>${f.rule_id ? html` <span class="small muted">Rule ${String(f.rule_id).replace(/^cand:/, '')}</span>` : ''}${f.field ? html` <span class="small muted">in ${f.field}</span>` : ''}</p>
    ${f.message ? html`<p class="small">${f.message}</p>` : ''}
    ${evidenceLine(f.evidence)}
  </li>`)}</ul>`;
}

export const editionName = (ed) => (EDITIONS[ed] ? EDITIONS[ed].name : ed === '*' ? 'Every edition' : String(ed ?? ''));
export const permissionLabel = (p) => SOURCE_PERMISSIONS[p] || String(p ?? '');

/**
 * The "Run the legal gate on the judgment" form (DECISIONS 3, A25). It asks for the full text and the three header
 * fields the gate reads. sources are the judgment sources a person may enter text from for the article's edition.
 */
export function judgmentGateForm({ action, csrf, article: a, sources = [], values = {} }) {
  const v = values || {};
  return html`<form method="post" action="${action}" class="stack">${csrfField(csrf)}
    ${sources.length
      ? ''
      : html`<p class="notice">No judgment source has a recorded permission for this edition yet, so the judgment cannot be entered. An owner records permissions on <a href="/admin/engine/sources">Sources</a>.</p>`}
    <label>Where the judgment came from<select name="source_key" required><option value="">Choose</option>${sources.map((s) => html`<option value="${s.key}"${sel(v.source_key === s.key)}>${s.name} (${permissionLabel(s.permission)})</option>`)}</select></label>
    <label>Link to the judgment <span class="hint">Optional. Starts with https://</span><input type="url" name="url" value="${v.url || ''}" inputmode="url"></label>
    <label>Citation <span class="hint">Defaults to the case reference on this article.</span><input type="text" name="citation" value="${v.citation ?? (a ? a.case_ref : '')}" maxlength="120"></label>
    <label>Restriction or notice on the judgment <span class="hint">Required. Copy any suppression, non-publication or anonymisation notice. Write "None shown" if it shows none.</span><textarea name="restriction_notice" rows="2" required>${v.restriction_notice || ''}</textarea></label>
    <label>File number or numbers <span class="hint">Required. As printed on the judgment. Write "None shown" if it shows none.</span><input type="text" name="file_numbers" value="${v.file_numbers || ''}" required></label>
    <label>Parties <span class="hint">Required. As the judgment names them.</span><textarea name="parties" rows="2" required>${v.parties || ''}</textarea></label>
    <label>The full judgment <span class="hint">Required. Paste all of it, including the cover page and the orders.</span><textarea name="text" rows="10" required>${v.text || ''}</textarea></label>
    <button class="btn btn--quiet" type="submit">Run the legal gate on the judgment</button>
  </form>`;
}
