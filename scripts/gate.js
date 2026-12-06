#!/usr/bin/env node
/**
 * Run the legal gate from the command line (A29), so another publisher's task can call the same rules
 * before it pushes.
 *
 *   echo '{"edition":"AU","meta":{...},"text":"...","draft":{...}}' | node scripts/gate.js
 *
 * Input (JSON on stdin):
 *   edition       'MY' or 'AU' (required)
 *   meta          { citation, case_name, court, court_code, decision_date, grounds_date, file_numbers,
 *                   party_terms, parties, practice_area, restriction_notice, text_status }
 *   text          the judgment text (gated as a candidate)
 *   draft         the article fields (gated as an article, with the judgment as its linked text)
 *   restrictions  optional register entries; now, known_bodies and gate_applied_at are optional too
 *   source        optional source row; without it the SOURCE rule is not run, because the caller chose
 *                 the source itself
 *
 * Output: { worst, rules_hash, findings } as JSON on stdout. Each finding carries its `stage`.
 * Exit code: 2 when any finding is block, lawyer or redact; 0 otherwise; 1 on bad input.
 */
import { pathToFileURL } from 'node:url';
import { runGate, RULES, rulesHash, publicSurface, extractFileNumbers, extractPracticeArea, worstOf } from '../src/gate/index.js';
import { asList } from '../src/gate/normalise.js';

const HOLD = new Set(['block', 'lawyer', 'redact']);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function fail(message) {
  process.stderr.write(`gate: ${message}\n`);
  process.exitCode = 1;
}

async function readStdin() {
  let data = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

export function gateInput(input, clock = () => new Date()) {
  if (!isObject(input)) return { error: 'the input must be a JSON object.' };
  const edition = typeof input.edition === 'string' ? input.edition.trim().toUpperCase() : '';
  if (edition !== 'MY' && edition !== 'AU') return { error: 'edition must be "MY" or "AU".' };
  if (input.meta !== undefined && !isObject(input.meta)) return { error: 'meta must be an object.' };
  if (input.text !== undefined && input.text !== null && typeof input.text !== 'string') return { error: 'text must be a string.' };
  if (input.draft !== undefined && input.draft !== null && !isObject(input.draft)) return { error: 'draft must be an object.' };
  if (input.restrictions !== undefined && !Array.isArray(input.restrictions)) return { error: 'restrictions must be an array.' };
  const text = typeof input.text === 'string' ? input.text : '';
  const draft = isObject(input.draft) ? input.draft : null;
  if (!text.trim() && !draft) return { error: 'there is nothing to check: give text, draft, or both.' };

  const now = input.now ? new Date(input.now) : clock();
  if (Number.isNaN(now.getTime())) return { error: 'now is not a date.' };
  const rules = input.source ? RULES : RULES.filter((r) => r.id !== 'SOURCE');
  const common = {
    edition,
    restrictions: input.restrictions ?? [],
    now,
    known_bodies: input.known_bodies,
    gate_applied_at: input.gate_applied_at,
    source: input.source ?? null,
    rules,
  };
  const meta = { ...(input.meta ?? {}) };
  if (text) {
    if (!asList(meta.file_numbers).length) meta.file_numbers = extractFileNumbers(text);
    if (!meta.practice_area) meta.practice_area = extractPracticeArea(text);
  }

  const findings = [];
  const seen = new Set();
  const add = (list, stage) => {
    for (const f of list) {
      const k = `${f.rule_id}:${f.cond_key}`;
      if (seen.has(k)) continue;
      seen.add(k);
      findings.push({ stage, ...f });
    }
  };

  let candidateFindings = [];
  if (text || !draft) {
    const cand = runGate({ ...common, stage: 'candidate', meta: { text_status: 'full', ...meta }, text });
    candidateFindings = cand.findings;
    add(cand.findings, 'candidate');
  }
  if (draft) {
    const article = { ...draft };
    if (text && (article.candidate_id === undefined || article.candidate_id === null || article.candidate_id === '')) article.candidate_id = 'cli';
    const caseFields = {
      case_name: meta.case_name ?? draft.case_name,
      citation: meta.citation ?? draft.case_ref,
      court: meta.court ?? draft.court,
      court_code: meta.court_code ?? draft.court_code,
      decision_date: meta.decision_date ?? draft.decision_date,
    };
    const art = runGate({
      ...common,
      stage: 'article',
      meta: { ...meta, ...Object.fromEntries(Object.entries(caseFields).filter(([, v]) => v !== undefined && v !== null && v !== '')) },
      text,
      article,
      surface: publicSurface(article, draft.sources, draft.revisions),
      findingsSoFar: candidateFindings,
    });
    add(art.findings, 'article');
  }
  return { result: { worst: worstOf(findings), rules_hash: rulesHash(), findings } };
}

async function main() {
  let input;
  try {
    const raw = await readStdin();
    input = JSON.parse(raw);
  } catch (err) {
    fail(`could not read JSON from stdin: ${err.message}`);
    return;
  }
  const out = gateInput(input);
  if (out.error) {
    fail(out.error);
    return;
  }
  process.stdout.write(`${JSON.stringify(out.result, null, 2)}\n`);
  process.exitCode = out.result.findings.some((f) => HOLD.has(f.severity)) ? 2 : 0;
}

const invoked = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invoked) main();
