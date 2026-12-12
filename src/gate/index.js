/**
 * The legal gate. Pure: no database, no network, and no clock except the `now` it is given.
 *
 * runGate({ edition, stage, meta, text, surface, restrictions, source, candidate, article, now, findingsSoFar })
 * returns { findings, worst }. Each finding is
 * { rule_id, flag_type, severity, sticky, message, evidence, cond_key, ai_instruction, basis } (and `field`
 * when it was found in one public field).
 *
 * Stages:
 *  - candidate: a judgment before drafting. `text` is the judgment; meta, title and summary are read too.
 *  - article:   an article. The public surface (publicSurface()) is what the draft rules read; `text` is the
 *               linked judgment, read only by REGISTER, by the party-name extraction and by the chambers test.
 *  - social:    a social draft. Its surface is the caption fields; only the six social rules run (A29).
 *  - library:   a Court Edit library entry. `text` is its headline and takeaway; the meta rules and REGISTER run.
 */
import { normalise, asList, clip, hashKey, sha256 } from './normalise.js';
import { normaliseName, nameTokens, nameRegexes, findName, TITLE_RX } from './names.js';
import { parseParties, extractPartyTerms, partiesFromText, isOrganisation, isPseudonymParty, ORG_WORDS, NAME_STOP, PARTY_HELPERS } from './parties.js';
import { extractFileNumbers, normaliseFileNumber, extractPracticeArea, citationCode, citationParts } from './numbers.js';
import { courtLevel, stageFromCourt, STAGE_FINALITY } from './courts.js';
import { publicSurface, surfaceHash, toFields, SURFACE_FIELDS } from './surface.js';
import { RULES, ALL_STAGES, SEVERITY_RANK, severityRank, STAGE_LABELS, HASHED_HELPERS } from './rules.js';

export { RULES, ALL_STAGES, SEVERITY_RANK, severityRank, STAGE_LABELS, STAGE_FINALITY };
export { normalise, normaliseName, publicSurface, surfaceHash, toFields, SURFACE_FIELDS };
export { parseParties, extractPartyTerms, partiesFromText, isOrganisation, isPseudonymParty };
export { extractFileNumbers, normaliseFileNumber, extractPracticeArea, citationCode, citationParts };
export { courtLevel, stageFromCourt };

/** Bump when the runner itself changes in a way that should re-gate live articles. */
export const GATE_VERSION = '1';

/** The social rules (A29) and the library rules (A29, DECISIONS 10). */
export const SOCIAL_RULES = Object.freeze(['NAME_IN_DRAFT', 'HONORIFIC_NAME', 'PII_DRAFT', 'REGISTER', 'SUPPRESSION', 'GUILT_WORDS']);
export const LIBRARY_RULES = Object.freeze(['CRIMINAL', 'FAMILY', 'CHILD_COURT', 'PSEUDONYM', 'PROTECTED', 'RESTRICTED_PROCEEDING', 'REGISTER']);

const MAX_PER_RULE = 10;
const KNOWN_EDITIONS = new Set(['MY', 'AU']);

export const ruleById = (id) => RULES.find((r) => r.id === id) ?? null;
const stripCand = (id) => String(id ?? '').replace(/^cand:/, '');

/** The worst severity in a list of findings, or null. */
export function worstOf(findings = []) {
  let worst = null;
  for (const f of findings) {
    if (!f) continue;
    const s = SEVERITY_RANK[f.severity] ? f.severity : 'block';
    if (!worst || SEVERITY_RANK[s] > SEVERITY_RANK[worst]) worst = s;
  }
  return worst;
}

function toDate(v) {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(typeof v === 'number' ? v : String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

const present = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const pick = (...vals) => {
  for (const v of vals) if (present(v)) return v;
  return '';
};
const oneLine = (s) => normalise(s).replace(/\n+/g, ' ');

function buildContext(input) {
  const stage = String(input.stage ?? 'candidate');
  const edition = String(input.edition ?? '').toUpperCase();
  const candidate = input.candidate ?? null;
  const article = input.article ?? input.draft ?? null;
  const m = input.meta ?? {};
  const c = candidate ?? {};
  const a = (stage === 'article' || stage === 'social' ? article : null) ?? {};

  const meta = {
    citation: oneLine(pick(m.citation, c.citation, a.case_ref)),
    case_name: oneLine(pick(m.case_name, c.case_name, a.case_name)),
    court: oneLine(pick(m.court, c.court, a.court)),
    court_code: oneLine(pick(m.court_code, c.court_code, a.court_code)),
    decision_date: String(pick(m.decision_date, c.decision_date, a.decision_date)),
    grounds_date: String(pick(m.grounds_date, c.grounds_date)),
    title: oneLine(pick(m.title, c.title)),
    description: normalise(pick(m.description, m.summary, c.summary)),
    practice_area: oneLine(pick(m.practice_area, c.practice_area)),
    file_numbers: [...asList(m.file_numbers), ...asList(c.file_numbers), ...asList(m.n)],
    party_terms: asList(m.party_terms),
    parties: pick(m.parties, m.parties_text, c.parties_text),
    restriction_notice: normalise(pick(m.restriction_notice, c.restriction_notice)),
    url: String(pick(m.url, c.url)),
  };

  let text = normalise(input.text ?? c.text ?? '');
  let surface = [];
  if (stage === 'article' || stage === 'social') {
    surface = toFields(input.surface);
    if (!surface.length && article) surface = publicSurface(article, input.sources ?? article.sources, input.revisions ?? article.revisions).fields;
    if (!surface.length && text) {
      // Nothing public was given: read the text as the public text.
      surface = [{ key: 'text', label: 'Text', text }];
      text = '';
    }
  }
  surface = surface.map((f) => ({ ...f, kind: 'surface' }));

  const caseNames = [];
  if (meta.case_name) caseNames.push({ key: 'case_name', text: meta.case_name });
  const publicName = surface.find((f) => f.key === 'case_name');
  if (publicName && !caseNames.some((x) => x.text === publicName.text)) caseNames.push({ key: 'surface:case_name', text: oneLine(publicName.text) });

  const codes = new Set();
  const addCode = (v) => {
    const s = String(v ?? '').trim();
    if (!s) return;
    const fromCite = citationCode(s);
    const code = fromCite || (/^[A-Za-z][A-Za-z0-9]{1,14}$/.test(s) ? s : '');
    if (code) codes.add(code.toUpperCase());
  };
  addCode(meta.court_code);
  addCode(meta.citation);
  addCode(a.case_ref);
  for (const f of surface) if (f.key === 'case_ref') addCode(f.text);

  const metaBody = (key, label, t) => (t ? [{ key, label, text: t, kind: 'meta' }] : []);
  const judgmentBody = text ? [{ key: 'judgment', label: 'Judgment', text, kind: 'judgment' }] : [];
  const caseNameBody = metaBody('case_name', 'Case name', meta.case_name);
  const termsBody = metaBody('party_terms', 'Party names', meta.party_terms.concat(asList(c.party_terms)).join('\n'));
  let bodies;
  let registerBodies;
  if (stage === 'candidate') {
    bodies = [...judgmentBody, ...caseNameBody, ...metaBody('meta:title', 'Title', meta.title), ...metaBody('meta:description', 'Summary', meta.description)];
    registerBodies = [...caseNameBody, ...termsBody, ...bodies.filter((b) => b.key !== 'case_name')];
  } else if (stage === 'library') {
    const lib = text ? [{ key: 'library', label: 'Library entry', text, kind: 'library' }] : [];
    bodies = [...caseNameBody, ...lib];
    registerBodies = bodies;
  } else {
    bodies = surface;
    registerBodies = [...surface, ...caseNameBody, ...termsBody, ...(stage === 'article' ? judgmentBody : [])];
  }
  const contextText = [...new Set([...bodies.map((b) => b.text), text])].join('\n');

  const previous = (Array.isArray(input.findingsSoFar) ? input.findingsSoFar : []).filter(Boolean).map((f) => {
    const id = stripCand(f.rule_id);
    return { ...f, rule_id: id, flag_type: f.flag_type ?? ruleById(id)?.flag_type ?? 'other', severity: SEVERITY_RANK[f.severity] ? f.severity : 'block' };
  });

  return {
    edition,
    stage,
    now: toDate(input.now),
    meta,
    caseNames,
    codes,
    text,
    textStatus: String(pick(c.text_status, m.text_status, text ? 'full' : 'none')),
    bodies,
    registerBodies,
    surface,
    contextText,
    restrictions: Array.isArray(input.restrictions) ? input.restrictions : [],
    source: input.source ?? null,
    candidate,
    article,
    previous,
    prior: previous,
    known_bodies: asList(input.known_bodies ?? m.known_bodies),
    gate_applied_at: input.gate_applied_at ?? input.settings?.gate_applied_at ?? null,
    memo: {},
  };
}

function appliesTo(rule, ctx) {
  if (rule.id === 'GATE_ERROR') return false;
  const stages = rule.stages ?? ALL_STAGES;
  if (!stages.includes(ctx.stage)) return false;
  if (ctx.stage === 'social' && !SOCIAL_RULES.includes(rule.id) && !rule.custom) return false;
  if (ctx.stage === 'library' && !LIBRARY_RULES.includes(rule.id) && !rule.custom) return false;
  const editions = rule.editions ?? ['*'];
  // An unknown edition runs every rule (fail closed).
  return editions.includes('*') || !KNOWN_EDITIONS.has(ctx.edition) || editions.includes(ctx.edition);
}

const GATE_ERROR_RULE = () => ruleById('GATE_ERROR');

function errorFinding(id, err) {
  const rule = GATE_ERROR_RULE();
  const why = clip(err && err.message ? err.message : String(err), 160);
  return {
    rule_id: 'GATE_ERROR',
    flag_type: 'other',
    severity: 'block',
    sticky: true,
    message: `Rule ${id} could not run: ${why}`,
    evidence: '',
    cond_key: hashKey('GATE_ERROR', 'block', id),
    ai_instruction: rule?.ai_instruction ?? null,
    basis: rule?.basis ?? '',
  };
}

/** Fill in a rule's partial findings, keep one per distinct key, and cap them at 10 (A10). */
function finalise(rule, raw) {
  const byKey = new Map();
  for (const p of raw) {
    if (!p) continue;
    const severity = SEVERITY_RANK[p.severity] ? p.severity : rule.severity;
    const keyParts = Array.isArray(p.keyParts) ? p.keyParts : [p.keyParts ?? p.message ?? ''];
    const sortKey = String(p.sortKey ?? keyParts.join('|'));
    const f = {
      rule_id: rule.id,
      flag_type: rule.flag_type,
      severity,
      sticky: !!rule.sticky,
      message: String(p.message ?? rule.message),
      evidence: clip(p.evidence ?? '', 200),
      cond_key: hashKey(rule.id, severity, ...keyParts),
      ai_instruction: p.ai_instruction === undefined ? (rule.ai_instruction ?? null) : p.ai_instruction,
      basis: rule.basis,
    };
    if (p.field) f.field = p.field;
    // A rule may cap its findings in groups (REGISTER: one group per restriction, review F17); otherwise one cap per rule.
    const group = String(p.capGroup ?? '');
    const prev = byKey.get(sortKey);
    if (!prev || severityRank(severity) > severityRank(prev.f.severity)) byKey.set(sortKey, { f, sortKey, group });
  }
  const list = [...byKey.values()].sort((x, y) => severityRank(y.f.severity) - severityRank(x.f.severity) || (x.sortKey < y.sortKey ? -1 : x.sortKey > y.sortKey ? 1 : 0));
  const counts = new Map();
  const kept = [];
  for (const x of list) {
    const n = (counts.get(x.group) ?? 0) + 1;
    counts.set(x.group, n);
    if (n <= MAX_PER_RULE) kept.push(x);
  }
  for (const [group, n] of counts) {
    if (n <= MAX_PER_RULE) continue;
    const last = kept.filter((x) => x.group === group).at(-1).f;
    last.message = `${last.message.replace(/[.\s]+$/, '')}, and ${n - MAX_PER_RULE} more`;
  }
  return kept.map((x) => x.f);
}

/**
 * Run the gate. Every rule runs inside try/catch: a rule that throws gives a GATE_ERROR block finding
 * instead (A18). `input.rules` replaces the rule list (tests only).
 */
export function runGate(input = {}) {
  const rules = Array.isArray(input.rules) ? input.rules : RULES;
  const findings = [];
  let ctx;
  try {
    ctx = buildContext(input || {});
  } catch (err) {
    findings.push(errorFinding('input', err));
    return { findings, worst: worstOf(findings) };
  }
  if (!ALL_STAGES.includes(ctx.stage)) {
    findings.push(errorFinding('stage', new Error(`unknown gate stage "${clip(ctx.stage, 40)}"`)));
    return { findings, worst: worstOf(findings) };
  }
  const ordered = rules.map((rule, i) => ({ rule, i })).sort((x, y) => (x.rule.phase ?? 1) - (y.rule.phase ?? 1) || x.i - y.i);
  for (const { rule } of ordered) {
    let applies;
    try {
      applies = appliesTo(rule, ctx);
    } catch (err) {
      findings.push(errorFinding(rule?.id ?? 'unknown', err));
      continue;
    }
    if (!applies) continue;
    ctx.prior = ctx.previous.concat(findings);
    try {
      let raw = rule.check(ctx);
      if (raw === null || raw === undefined) raw = [];
      if (!Array.isArray(raw)) raw = [raw];
      findings.push(...finalise(rule, raw));
    } catch (err) {
      findings.push(errorFinding(rule.id, err));
    }
  }
  return { findings, worst: worstOf(findings) };
}

const RELATIVES_LINE = 'Do not name parents or relatives who are parties: naming them may identify a child.';

/**
 * The drafting instructions for a set of findings (A30): each distinct ai_instruction once, most severe
 * first, a line about relatives when a child is involved, then the lawyer's release instruction.
 * Returns lines starting "- ", joined by newlines, or '' when there is nothing to say.
 */
export function aiInstructions(findings = [], releaseInstruction = '') {
  const list = (Array.isArray(findings) ? findings : []).filter(Boolean);
  const sorted = list.filter((f) => f.ai_instruction).sort((x, y) => severityRank(y.severity) - severityRank(x.severity));
  const seen = new Set();
  const lines = [];
  for (const f of sorted) {
    const t = clip(f.ai_instruction, 400);
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    lines.push(t);
  }
  const child = list.some((f) => f.flag_type === 'child' || ['CHILD_COURT', 'CHILD_MENTION'].includes(stripCand(f.rule_id)));
  if (child && !seen.has(RELATIVES_LINE.toLowerCase())) lines.push(RELATIVES_LINE);
  const extra = String(releaseInstruction ?? '').trim();
  if (extra) lines.push(`A lawyer added this instruction: ${clip(extra, 1000)}`);
  return lines.map((l) => `- ${l}`).join('\n');
}

/**
 * True when the public case name must be blank (A23): PRIVATE_PARTY matched a person, or a PSEUDONYM,
 * child, family, sexual offence or protected person finding exists. Accepts gate findings or flag rows.
 */
export function hideCaseName(findings = []) {
  return (Array.isArray(findings) ? findings : []).some((f) => {
    if (!f) return false;
    const id = stripCand(f.rule_id);
    return id === 'PRIVATE_PARTY' || id === 'PSEUDONYM' || ['child', 'family_matter', 'sexual_offence', 'protected_person'].includes(f.flag_type);
  });
}

function hashable(_key, v) {
  if (v instanceof RegExp) return `/${v.source}/${v.flags}`;
  if (v instanceof Set) return [...v];
  if (typeof v === 'function') return String(v);
  return v;
}

/**
 * A hash of the rules and the code they run (A39). It changes whenever a rule, a pattern, a message,
 * a basis, or any helper the rules use changes, so live articles can be re-gated after a deploy.
 */
export function rulesHash(rules = RULES) {
  const data = rules.map((r) => ({
    id: r.id,
    editions: r.editions,
    stages: r.stages,
    scope: r.scope,
    severity: r.severity,
    severity_note: r.severity_note,
    flag_type: r.flag_type,
    sticky: r.sticky,
    phase: r.phase,
    message: r.message,
    ai_instruction: r.ai_instruction,
    basis: r.basis,
    basis_detail: r.basis_detail,
    patterns: r.patterns,
    check: String(r.check),
  }));
  const code = [
    ...HASHED_HELPERS,
    normalise, normaliseName, nameTokens, nameRegexes, findName, TITLE_RX, parseParties, extractPartyTerms, partiesFromText,
    isOrganisation, isPseudonymParty, ORG_WORDS, [...NAME_STOP].sort(), extractFileNumbers, normaliseFileNumber, extractPracticeArea,
    citationCode, courtLevel, stageFromCourt, STAGE_FINALITY, publicSurface, toFields, SURFACE_FIELDS, buildContext, appliesTo,
    finalise, runGate, SOCIAL_RULES, LIBRARY_RULES, MAX_PER_RULE, ...PARTY_HELPERS,
  ];
  return sha256(JSON.stringify({ version: GATE_VERSION, data, code }, hashable));
}
