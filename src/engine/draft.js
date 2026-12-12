/**
 * Drafting (DESIGN draft.js, A4, A5, A6, A11, A17, A23, A30, A34).
 *
 * The gate runs again first; any block finding a release does not cover sends the candidate back to
 * 'blocked' and nothing is sent to the AI. The AI drafts only when it is configured, the source allows AI
 * with permission auto_allowed, and the full judgment text was read (a release never changes that: without
 * text the draft is a skeleton). The case name, citation, court and decision date come from the candidate;
 * the procedural stage comes from the court (A34). Everything after the AI call happens in one transaction.
 */
import { tx, q, now as nowIso } from '../db.js';
import { createArticle, addSource, addFlag, syncAutoFlags, logHistory, getArticle, listActiveRestrictionsEveryEdition } from '../repo.js';
import { EDITIONS, SEVERITIES, STAGES, TOPIC_BY_SLUG, isLawyerSeverity } from '../constants.js';
import { aiInstructions, hideCaseName, stageFromCourt } from '../gate/index.js';
import { asList } from '../gate/normalise.js';
import { resolveDeps } from './deps.js';
import { callAi, DRAFT_SCHEMA } from './aiclient.js';
import { getSource } from './sources.js';
import { aiAllowedFor, guessTopic } from './triage.js';
import { ENGINE_ACTOR, claimForDrafting, gateCandidate, hasFullText, unclaim } from './store.js';

export const FULL_TEXT_CHARS = 150_000;
export const HEAD_CHARS = 120_000;
export const TAIL_CHARS = 30_000;
const LIMITS = { hook: 90, title: 110, dek: 300, what_happened: 6000, decision: 4000, why_it_matters: 3000, limits: 2000, record: 4000, court_place: 80 };

export const NEEDS_WRITING = 'Needs writing: no AI drafting for this source';

const actorLabel = (a) => (a && typeof a === 'object' ? String(a.name ?? '') : String(a ?? '')) || ENGINE_ACTOR;

/** Cut to a limit at a word boundary, and take out em and en dashes (copy rules). */
function tidy(v, max) {
  let s = String(v ?? '').replace(/\r\n/g, '\n');
  s = s.replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, '$1 to $2').replace(/\s*[\u2013\u2014]\s*/g, ', ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:]+$/, '');
}

/** The judgment as the AI sees it: in full up to 150,000 characters, else the first 120,000 and the last 30,000. */
export function judgmentForPrompt(text, storedLength) {
  const t = String(text ?? '');
  const notes = [];
  if (Number(storedLength) > t.length) notes.push(`The judgment is ${Number(storedLength).toLocaleString('en-GB')} characters long and the copy kept leaves out part of the middle.`);
  if (t.length <= FULL_TEXT_CHARS) return { body: t, note: notes.join(' ') };
  notes.push(`This copy is ${t.length.toLocaleString('en-GB')} characters long. You have the first ${HEAD_CHARS.toLocaleString('en-GB')} and the last ${TAIL_CHARS.toLocaleString('en-GB')} characters; the middle is left out, so do not describe what is not in front of you.`);
  return { body: `${t.slice(0, HEAD_CHARS)}\n\n[... the middle of the judgment is left out here ...]\n\n${t.slice(-TAIL_CHARS)}`, note: notes.join(' ') };
}

/** The system prompt: the accuracy rules of ai.js, adapted for drafting from a judgment. It never describes the publication. */
export function draftSystemPrompt(edition, { instructions = '', courtStage = '' } = {}) {
  const ed = EDITIONS[edition] ? edition : 'MY';
  const place = EDITIONS[ed].name;
  const spelling = ed === 'AU' ? 'Use Australian English spelling.' : 'Use British English spelling, as used in Malaysia.';
  const lines = [
    `You draft one article about one court decision for Lawgistics ${place}, a publication that explains ${place === 'Australia' ? 'Australian' : 'Malaysian'} court decisions to the public: employees, tenants, consumers, families and small business owners.`,
    '',
    'You are given the case details and the judgment. An editor, and a lawyer where needed, will read your draft against the judgment before anything is published.',
    '',
    'Accuracy rules. These matter more than style:',
    '- Use only what the judgment says. Add no facts, names, numbers, dates, quotes or legal claims of your own.',
    '- Keep apart what was alleged, what was argued, what the court found and what it ordered. Never present an allegation or argument as a finding.',
    '- If the proceedings are ongoing or an appeal is pending, say so plainly.',
    '- Do not turn one decision into a universal rule. State the limits of the decision.',
    '- No sensational wording, no exclamation marks, no emojis, no promises about outcomes, and no advice to a specific person.',
    '- Describe private individuals by their role (the tenant, the employee, the buyer), never by name, in every field. Companies and public bodies may be named.',
    `- Write plain English in short sentences. ${spelling} Do not use em dashes or en dashes.`,
    '',
    'Fields:',
    '- hook: one short line that sits above the headline, at most 90 characters.',
    '- title: an accurate headline, at most 110 characters, with no private person named.',
    '- dek: a summary of one or two sentences, at most 300 characters.',
    '- what_happened: the facts as the judgment records them.',
    '- decision: what the court decided and ordered.',
    '- why_it_matters: why it matters to an ordinary reader.',
    '- limits: what this decision does not decide, and why it may not apply to other cases.',
    '- record: one line per point, each starting with one of these labels and a colon: Allegation, Argument, Finding, Order, Appeal, Law, Unknown.',
    '- topic: the closest topic.',
    '- procedural_stage: the stage of the case as the judgment shows it.',
    '- court_place: the city where the court sat, if the judgment says so; otherwise an empty string.',
  ];
  if (courtStage === 'decided_first' || courtStage === 'appeal_pending') lines.push('', 'This decision may still be appealed. Say so in the article.');
  if (instructions) lines.push('', 'Instructions from the legal checks. Follow every one:', instructions);
  return lines.join('\n');
}

/** A field of the AI answer as a string, or null when it is missing or not a string. */
const str = (d, k) => (typeof d?.[k] === 'string' ? d[k] : null);

/**
 * What the AI is told about a restrictions register entry (F10): general words only. A register entry's names,
 * case reference and order text are the protected content itself, so none of it goes into a prompt; the
 * article-stage REGISTER check catches any of it that reaches a draft.
 */
export const REGISTER_AI_INSTRUCTION = 'A restriction recorded by the publication may cover this case. Name no party or other person, and give no detail that could identify anyone it may protect.';
const REGISTER_HIDDEN = '[a detail the restrictions register protects]';
const isRegisterFinding = (f) => String(f?.rule_id ?? '').replace(/^cand:/, '') === 'REGISTER';
const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The legal instructions for the drafting prompt. REGISTER findings carry REGISTER_AI_INSTRUCTION instead of their
 * own wording, and any term or order text of an active register entry of any edition that still appears,
 * for example in a lawyer's typed instruction, is replaced. Throws when the register cannot be read (fail closed).
 */
export function promptInstructions(findings, releaseInstruction, edition, { now } = {}) {
  const list = (Array.isArray(findings) ? findings : []).filter(Boolean).map((f) => (isRegisterFinding(f) ? { ...f, ai_instruction: REGISTER_AI_INSTRUCTION } : f));
  let text = aiInstructions(list, releaseInstruction);
  const hidden = new Set();
  // Every edition's entries, as the candidate is checked against them all (review F13).
  for (const r of listActiveRestrictionsEveryEdition(now)) {
    for (const t of asList(r.terms)) if (t.length >= 3) hidden.add(t);
    const order = String(r.order_text ?? '').trim();
    if (order.length >= 3) hidden.add(order);
  }
  // Longest first, so a full name is replaced before a shorter term inside it.
  for (const t of [...hidden].sort((x, y) => y.length - x.length)) {
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRx(t)}(?![\\p{L}\\p{N}])`, 'giu'), REGISTER_HIDDEN);
  }
  return text;
}

/**
 * Draft a candidate into an article.
 *  user: the actor for history (default 'engine').
 *  options: { claimed (the caller already claimed it), signal, deadline, ai, now, fetchImpl }
 * Returns { ok: true, article, aiUsed } or { ok: false, blocked?, error, findings? }.
 */
export async function draftCandidate(candidateOrId, user = ENGINE_ACTOR, { claimed = false, signal, deadline, ...opts } = {}) {
  const deps = resolveDeps(opts);
  const id = Number(candidateOrId && typeof candidateOrId === 'object' ? candidateOrId.id : candidateOrId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'No candidate was given.' };
  if (!claimed && !claimForDrafting(id)) return { ok: false, error: 'This candidate is not waiting to be drafted.' };
  try {
    const gate = gateCandidate(id, { now: deps.now() });
    if (!gate) return { ok: false, error: 'The candidate was not found.' };
    if (gate.unreleased.length) return { ok: false, blocked: true, findings: gate.findings, error: 'The legal gate holds this candidate.' };
    const c = gate.candidate;
    const findings = gate.findings;
    const source = getSource(c.source_key);
    const fullText = hasFullText(c, findings);
    const aiPermitted = aiAllowedFor(source, deps);
    const appealPending = findings.some((f) => f.rule_id === 'APPEAL_PENDING');
    const courtStage = stageFromCourt(c.edition, c.court_code || c.citation, c.court, { appealPending });
    const hide = hideCaseName(findings);

    let draft = null;
    if (aiPermitted && fullText) {
      const { body, note } = judgmentForPrompt(c.text, c.text_length);
      const details = {
        citation: c.citation,
        case_name: c.case_name,
        court: c.court,
        decision_date: c.decision_date,
        stage_set_by_the_court: STAGES[courtStage]?.label ?? '',
      };
      const res = await callAi(deps, {
        system: draftSystemPrompt(c.edition, { instructions: promptInstructions(findings, c.release_instruction, c.edition, { now: deps.now() }), courtStage }),
        user: `Case details:\n${JSON.stringify(details, null, 2)}\n\n${note ? `${note}\n\n` : ''}The judgment:\n${body}`,
        schema: DRAFT_SCHEMA,
        signal,
        deadline,
      });
      if (!res.ok) {
        unclaim(id, `AI drafting failed: ${res.error} It will be tried again.`);
        return { ok: false, error: res.error };
      }
      const d = res.data;
      const missing = ['hook', 'title', 'dek', 'what_happened', 'decision', 'why_it_matters', 'limits', 'record'].filter((k) => str(d, k) === null);
      if (missing.length) {
        unclaim(id, `AI drafting gave an incomplete answer (missing ${missing.join(', ')}). It will be tried again.`);
        return { ok: false, error: `The AI answer was missing ${missing.join(', ')}.` };
      }
      draft = d;
    }

    const aiUsed = Boolean(draft);
    const input = {
      kind: 'court_update',
      author: '',
      jurisdiction: EDITIONS[c.edition]?.jurisdiction ?? '',
      case_name: hide ? '' : c.case_name,
      case_ref: c.citation,
      court: c.court,
      decision_date: /^\d{4}-\d{2}-\d{2}$/.test(String(c.decision_date)) ? c.decision_date : '',
      procedural_stage: courtStage,
      topic: draft && TOPIC_BY_SLUG[draft.topic] ? draft.topic : guessTopic(c),
    };
    if (draft) {
      for (const k of Object.keys(LIMITS)) input[k] = tidy(str(draft, k) ?? '', LIMITS[k]);
    }
    const aiStage = draft && STAGES[draft.procedural_stage] ? draft.procedural_stage : '';
    const actor = actorLabel(user);
    const sourceName = source?.name || c.source_key || 'no source';
    const fileNo = asList(c.file_numbers)[0];
    const judgmentTitle = c.citation ? `Judgment, ${c.citation}` : fileNo ? `Judgment, ${fileNo}` : 'Judgment';
    const url = /^https:\/\/\S+$/i.test(String(c.url)) ? c.url : '';

    const article = tx(() => {
      const a = createArticle(input, actor, {
        edition: c.edition,
        candidate_id: id,
        ai_assisted: aiUsed,
        court_code: c.court_code,
        party_terms: asList(c.party_terms),
        now: deps.now(),
      });
      const src = addSource(a.id, { title: judgmentTitle, url, source_type: 'judgment', note: `From the source registry entry "${sourceName}" (${c.source_key || 'none'}). Not yet checked.` }, actor, { now: deps.now() });
      if (!src.ok) throw new Error(`the judgment source could not be added: ${(src.problems || []).join(' ')}`);
      const t = deps.now().toISOString();
      // After a lawyer's release every finding is for a lawyer (DESIGN, Severity; F22): a warn finding is copied at
      // lawyer level, so an editor cannot clear it on an article the gate once held. An unknown severity is too.
      const released = Boolean(c.released_at);
      for (const f of findings) {
        const raise = released ? !isLawyerSeverity(f.severity) : !SEVERITIES[f.severity];
        const severity = raise ? 'lawyer' : f.severity;
        const note = raise && released ? `${String(f.message ?? '')} A lawyer released this judgment, so a lawyer checks this too.` : String(f.message ?? '');
        q.run(
          `INSERT OR IGNORE INTO flags(article_id, flag_type, note, auto, created_at, severity, rule_id, evidence, cond_key) VALUES(?,?,?,1,?,?,?,?,?)`,
          a.id, f.flag_type || 'other', note.trim(), t, severity, `cand:${f.rule_id}`, String(f.evidence ?? '').slice(0, 200), String(f.cond_key ?? ''),
        );
      }
      if (!aiUsed) {
        const why = !deps.ai.enabled ? 'Needs writing: AI drafting is not configured' : !fullText && aiPermitted ? 'Needs writing: no AI drafting without the full judgment text' : NEEDS_WRITING;
        const r = addFlag(a.id, 'other', why, actor, { severity: 'warn', now: deps.now() });
        if (!r.ok) throw new Error('the "Needs writing" check could not be raised');
      }
      if (aiStage && aiStage !== courtStage) {
        const r = addFlag(
          a.id,
          'pending_appeal',
          `The court sets the stage as "${STAGES[courtStage]?.label ?? courtStage}", but the AI draft suggested "${STAGES[aiStage].label}". Check the stage against the judgment.`,
          actor,
          { severity: 'lawyer', now: deps.now() },
        );
        if (!r.ok) throw new Error('the stage check could not be raised');
      }
      logHistory(a.id, actor, 'drafted', `Drafted by the daily engine from ${c.url || 'a judgment pasted by an editor'} (${sourceName}). Not yet read against the judgment by a person.`);
      syncAutoFlags(a.id, { now: deps.now(), actor });
      q.run(`UPDATE candidates SET status = 'drafted', article_id = ?, reason = '', updated_at = ? WHERE id = ?`, a.id, nowIso(), id);
      return getArticle(a.id);
    });
    return { ok: true, article, aiUsed };
  } catch (err) {
    const msg = String(err?.message ?? err).slice(0, 300);
    unclaim(id, `Drafting failed: ${msg}`);
    return { ok: false, error: msg };
  }
}
