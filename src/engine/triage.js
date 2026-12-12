/**
 * Triage (DESIGN triage.js, A11, A14). Every score is 0 to 5 with a reason.
 *   total = relatable*3 + searchable*2 + brand*2 + fresh, out of 40.
 * The AI scores only when it is configured, the source allows AI and has permission auto_allowed, and the
 * gate did not hold the candidate. It sees the case details and the first 10,000 characters. On any failure
 * the rules score stands and the error is recorded.
 */
import { q, now as nowIso } from '../db.js';
import { getSetting } from '../repo.js';
import { normalise } from '../gate/normalise.js';
import { resolveDeps } from './deps.js';
import { callAi, TRIAGE_SCHEMA } from './aiclient.js';
import { getSource } from './sources.js';
import { gateCandidate, hasFullText } from './store.js';

export const DEFAULT_MIN_SCORE = 16;
export const TRIAGE_TEXT_CHARS = 10_000;
const DAY = 86_400_000;
const tick = () => new Promise((r) => setImmediate(r));

/** Everyday subjects people search for, each with the topic it suggests. MY and AU spellings. */
const SUBJECTS = [
  ['work', ['employer', 'employee', 'employment', 'dismissal', 'dismissed', 'salary', 'wages', 'overtime', 'majikan', 'pekerja', 'gaji']],
  ['renting-property', ['tenancy', 'tenant', 'landlord', 'rent', 'rental', 'lease', 'deposit', 'property', 'developer', 'strata', 'condominium', 'neighbour', 'neighbor', 'sewa']],
  ['consumers', ['consumer', 'refund', 'warranty', 'defect', 'defective', 'insurance', 'insurer', 'car', 'vehicle', 'airline', 'flight', 'e-hailing', 'delivery', 'medical', 'hospital', 'school fees', 'social media']],
  ['scams', ['scam', 'fraud', 'fraudulent']],
  ['business', ['contract', 'debt', 'bank', 'loan']],
];
const SUBJECT_RX = SUBJECTS.flatMap(([topic, words]) => words.map((w) => ({ topic, word: w, rx: new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[-\s]/g, '[-\\s]?')}(?:s|es)?(?![\\p{L}\\p{N}])`, 'iu') })));
const PROCEDURAL = ['security for costs', 'extension of time', 'striking out', 'strike out', 'struck out', 'amendment of pleadings', 'amend the pleadings', 'as to costs', 'costs application', 'costs judgment'];
const COMPANY_RX = /(?<![\p{L}])(?:Sdn\.?\s*Bhd\.?|Bhd\.?|Berhad|Pty\.?\s*Ltd\.?|Ltd\.?|Limited)(?![\p{L}])/u;

const clamp = (n) => Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
const total = (s) => s.relatable * 3 + s.searchable * 2 + s.brand * 2 + s.fresh;

function parseDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t);
}

/** The subjects found in a candidate's title, case name, summary and first 10,000 characters. */
function subjects(c) {
  const hay = normalise([c.title, c.case_name, c.summary, String(c.text ?? '').slice(0, TRIAGE_TEXT_CHARS)].join('\n'));
  const found = SUBJECT_RX.filter((s) => s.rx.test(hay));
  const words = [...new Set(found.map((s) => s.word))];
  const byTopic = new Map();
  for (const s of found) byTopic.set(s.topic, (byTopic.get(s.topic) || 0) + 1);
  let topic = '';
  let best = 0;
  for (const [t] of SUBJECTS) {
    const n = byTopic.get(t) || 0;
    if (n > best) {
      best = n;
      topic = t;
    }
  }
  return { words, topic };
}

/** The topic a candidate's words suggest, or ''. */
export const guessTopic = (c) => subjects(c).topic;

/**
 * Score a candidate by rules. `c.text` is read when it is there (load it by id first).
 * Returns { fresh, searchable, brand, relatable, total, topic, reasons, by: 'rules' }.
 */
export function scoreRules(c, now = new Date(), { knownBrands } = {}) {
  const reasons = {};
  const decided = parseDate(c.decision_date);
  let fresh;
  if (!decided) {
    fresh = 2;
    reasons.fresh = 'The decision date is not known.';
  } else {
    const age = Math.max(0, (now.getTime() - decided.getTime()) / DAY);
    fresh = age <= 3 ? 5 : age >= 60 ? 0 : clamp((5 * (60 - age)) / 57);
    reasons.fresh = `Decided ${Math.floor(age)} days ago.`;
  }
  const { words, topic } = subjects(c);
  const searchable = words.length ? clamp(words.length + 1) : 0;
  reasons.searchable = words.length ? `Everyday subjects: ${words.slice(0, 8).join(', ')}.` : 'No everyday subject was found.';

  const brands = String(knownBrands ?? getSetting('known_brands', '')).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const caseName = normalise(c.case_name);
  const brandHit = brands.find((b) => new RegExp(`(?<![\\p{L}\\p{N}])${b.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(caseName));
  let brand = 0;
  if (brandHit) {
    brand = 5;
    reasons.brand = `A known name is a party: ${brandHit}.`;
  } else if (COMPANY_RX.test(caseName)) {
    brand = 3;
    reasons.brand = 'A company is a party.';
  } else reasons.brand = 'No known name or company is a party.';

  const procHay = normalise([c.title, c.summary, String(c.text ?? '').slice(0, 3000)].join('\n')).toLowerCase();
  const proc = PROCEDURAL.filter((p) => procHay.includes(p));
  const relatable = clamp((topic ? 3 : 1) + (words.length >= 2 ? 1 : 0) + (words.length >= 4 ? 1 : 0) - 2 * proc.length);
  reasons.relatable = `${topic ? `Topic: ${topic}.` : 'No topic matched.'}${proc.length ? ` Procedural only: ${proc.join(', ')}.` : ''}`;

  const s = { fresh, searchable, brand, relatable };
  return { ...s, total: total(s), topic, reasons, by: 'rules' };
}

/** True when the AI may read this candidate's judgment: configured, and the source allows it. */
export function aiAllowedFor(source, deps) {
  return Boolean(deps?.ai?.enabled && source && Number(source.ai_allowed) === 1 && source.permission === 'auto_allowed');
}

const TRIAGE_SYSTEM = `You score court decisions for Lawgistics, a publication that explains court decisions to the public: employees, tenants, consumers, families and small business owners.

Score each from 0 to 5, with a one sentence reason:
- searchable: how often ordinary people search for the everyday subject of this decision.
- brand: 5 when a well known company, public body or brand is a party; 3 for any other company; 0 otherwise.
- relatable: how many readers could face the same situation. Decisions that are only about costs, time limits or pleadings score low.

Use only what the case details and the judgment text say. Do not guess facts that are not there.`;

/**
 * Score a candidate with the AI. Only when AI is allowed for its source and its full text is held (hasFullText);
 * the caller checks the gate first.
 * options: { signal, deadline, rules, findings } (rules: the rules score, which supplies freshness; findings: the
 * gate's findings, the stored ones when not given).
 * Returns { ok: true, scores } or { ok: false, error }.
 */
export async function scoreAi(c, { signal, deadline, rules, findings, ...opts } = {}) {
  const deps = resolveDeps(opts);
  const source = getSource(c.source_key);
  if (!aiAllowedFor(source, deps)) return { ok: false, error: 'AI is not allowed for this source.' };
  if (!hasFullText(c, findings)) return { ok: false, error: 'The AI reads a judgment only when its full text is held.' };
  const base = rules ?? scoreRules(c, deps.now());
  const details = JSON.stringify({ citation: c.citation, case_name: c.case_name, court: c.court, decision_date: c.decision_date, title: c.title, summary: c.summary }, null, 2);
  const res = await callAi(deps, {
    system: TRIAGE_SYSTEM,
    user: `Case details:\n${details}\n\nThe first ${TRIAGE_TEXT_CHARS.toLocaleString('en-GB')} characters of the judgment:\n${String(c.text ?? '').slice(0, TRIAGE_TEXT_CHARS)}`,
    schema: TRIAGE_SCHEMA,
    maxTokens: 2000,
    signal,
    deadline,
  });
  if (!res.ok) return res;
  const d = res.data;
  const ok = ['searchable', 'brand', 'relatable'].every((k) => Number.isInteger(d[k]) && d[k] >= 0 && d[k] <= 5);
  if (!ok) return { ok: false, error: 'The AI scores were not whole numbers from 0 to 5.' };
  const reason = (k) => String(d.reasons?.[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const s = {
    fresh: base.fresh,
    searchable: d.searchable,
    brand: base.brand === 5 ? 5 : d.brand,
    relatable: d.relatable,
  };
  return {
    ok: true,
    scores: { ...s, total: total(s), topic: base.topic, reasons: { fresh: base.reasons.fresh, searchable: reason('searchable'), brand: base.brand === 5 ? base.reasons.brand : reason('brand'), relatable: reason('relatable') }, by: 'ai' },
  };
}

/** The minimum total for a candidate to be triaged (setting engine_min_score, default 16). */
export function minScore() {
  const n = Number(getSetting('engine_min_score', String(DEFAULT_MIN_SCORE)));
  return Number.isFinite(n) && n >= 0 && n <= 40 ? n : DEFAULT_MIN_SCORE;
}

/**
 * triageCandidates({ edition, limit, ai, now, fetchImpl, signal, deadline, errors })
 * Scores every 'new' candidate of the edition the gate does not hold (and released ones not yet scored).
 * Below engine_min_score a new candidate is 'rejected'; the rest are 'triaged'.
 * Returns [{ id, total, status, by }] ordered by total, highest first.
 */
export async function triageCandidates({ edition, limit = 100, signal, deadline, errors = [], ...opts } = {}) {
  const deps = resolveDeps(opts);
  const min = minScore();
  const knownBrands = getSetting('known_brands', '');
  const ids = q
    .all(`SELECT id FROM candidates WHERE edition = ? AND (status = 'new' OR (status = 'triaged' AND scores = '')) ORDER BY id LIMIT ?`, String(edition ?? ''), Math.max(1, Number(limit) || 100))
    .map((r) => r.id);
  const out = [];
  for (const id of ids) {
    if (signal?.aborted) break;
    await tick();
    try {
      const gate = gateCandidate(id, { now: deps.now() });
      if (!gate || gate.unreleased.length) continue;
      const c = gate.candidate;
      const rules = scoreRules(c, deps.now(), { knownBrands });
      let scores = rules;
      const source = getSource(c.source_key);
      // Without the full judgment text (a candidate released from NO_TEXT, say) it is scored by the rules only (F15).
      if (aiAllowedFor(source, deps) && hasFullText(c, gate.findings)) {
        const ai = await scoreAi(c, { signal, deadline, rules, findings: gate.findings, ai: deps.ai, now: deps.now, fetchImpl: deps.fetchImpl });
        if (ai.ok) scores = ai.scores;
        else {
          scores = { ...rules, ai_error: ai.error };
          errors.push(`Triage of candidate ${id} (${c.citation || c.case_name || 'no citation'}): the AI score failed, so the rules score was used: ${ai.error}`);
        }
      }
      const wasNew = c.status === 'new';
      const status = wasNew && scores.total < min ? 'rejected' : 'triaged';
      const reason = status === 'rejected' ? `Scored ${scores.total} of 40, under the minimum of ${min}.` : '';
      const r = q.run(
        `UPDATE candidates SET scores = ?, status = ?, reason = ?, updated_at = ? WHERE id = ? AND status IN ('new', 'triaged')`,
        JSON.stringify(scores), status, reason, nowIso(), id,
      );
      if (Number(r.changes)) out.push({ id, total: scores.total, status, by: scores.by });
    } catch (err) {
      errors.push(`Triage of candidate ${id} failed: ${String(err?.message ?? err)}`);
    }
  }
  return out.sort((a, b) => b.total - a.total || a.id - b.id);
}
