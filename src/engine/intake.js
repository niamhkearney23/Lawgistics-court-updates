/**
 * Manual intake (A11, A22, A25, A26) and "Run the legal gate on the judgment" (DECISIONS 3).
 *
 * intakeManual creates a candidate from a judgment a person pasted, gates it on the whole text, and when the
 * gate lets it through claims it for drafting (UPDATE ... WHERE status IN ('new','triaged')) and drafts it in
 * the background. It returns at once with the candidate and a `background` promise (which never rejects).
 * A link is never fetched here: a candidate with a link and no text is held by NO_TEXT.
 * The same text pasted twice for an edition gives one candidate (deduped on edition and text hash).
 */
import { q, tx, now as nowIso } from '../db.js';
import { getArticle, getSetting, logHistory, syncAutoFlags } from '../repo.js';
import { EDITIONS, SOURCE_PERMISSIONS } from '../constants.js';
import { resolveDeps } from './deps.js';
import { enteredLinkProblem, getSource } from './sources.js';
import { CITATION_RX, headerFacts } from './extract.js';
import { ENGINE_ACTOR, claimForDrafting, gateCandidate, getCandidateMeta, insertCandidate, textHash, findDuplicate } from './store.js';
import { scoreRules } from './triage.js';
import { draftCandidate } from './draft.js';
import { linkAppeal } from './appeal.js';

const trim = (v) => String(v ?? '').replace(/\r\n/g, '\n').trim();
const actorName = (a) => (a && typeof a === 'object' ? String(a.name ?? '') : String(a ?? '')).trim();
const NONE_SHOWN = /^none(?:\s+shown)?\.?$/i;

/** A citation in one spacing when it is a neutral citation; otherwise as written. */
function cleanCitation(v) {
  const s = trim(v).replace(/\s+/g, ' ').slice(0, 120);
  const m = CITATION_RX.exec(s);
  return m && m[0].length === s.length ? `[${m[1]}] ${m[2]} ${m[3]}` : s;
}

/** Checks shared by intake and "Run the legal gate on the judgment". Returns { problems, values }. */
function checkJudgmentInput(input, edition, { needText }) {
  const problems = [];
  const src = getSource(trim(input.source_key) || 'manual');
  if (!src) problems.push('Choose where the judgment came from.');
  else {
    if (src.edition !== '*' && src.edition !== edition) problems.push(`${src.name} is a source for the ${EDITIONS[src.edition]?.name ?? src.edition} edition only.`);
    if (!['auto_allowed', 'person_only'].includes(src.permission)) {
      problems.push(`The permission for "${src.name}" is "${SOURCE_PERMISSIONS[src.permission] ?? src.permission}". An owner must record that judgments may be entered from it first.`);
    }
  }
  const text = String(input.text ?? '');
  const url = trim(input.url);
  if (url && !/^https:\/\/[^\s<>"]+$/i.test(url)) problems.push('The link must start with https://');
  else if (url && src) {
    // A judgment is entered under the source it came from, so that source's permission applies (F12).
    let why;
    try {
      why = enteredLinkProblem(url, src);
    } catch {
      why = 'the source registry could not be read to check it';
    }
    if (why) problems.push(`The link cannot be used with "${src.name}": ${why}. Enter the judgment under the source it came from.`);
  }
  if (url.length > 2000) problems.push('The link is too long.');
  if (needText && !text.trim()) problems.push('Paste the full judgment, including the cover page and the orders.');
  if (!needText && !text.trim() && !url) problems.push('Paste the full judgment, including the cover page and the orders.');
  if (text.length > 10 * 1024 * 1024) problems.push('The pasted text is larger than 10 MB.');
  const restriction = trim(input.restriction_notice);
  if (!restriction) problems.push('Say what restriction or notice the judgment shows. Write "None shown" if it shows none.');
  const fileNumbers = trim(input.file_numbers);
  if (!fileNumbers) problems.push('Give the file number or numbers on the judgment. Write "None shown" if it shows none.');
  const parties = trim(input.parties);
  if (!parties) problems.push('Give the parties as the judgment names them.');
  const decisionDate = trim(input.decision_date);
  if (decisionDate && !/^\d{4}-\d{2}-\d{2}$/.test(decisionDate)) problems.push('Write the decision date as YYYY-MM-DD.');
  return {
    problems,
    values: {
      source: src,
      text,
      url,
      restriction,
      fileNumbers: NONE_SHOWN.test(fileNumbers) ? '' : fileNumbers,
      parties: parties.slice(0, 2000),
      decisionDate,
      citation: cleanCitation(input.citation),
      caseName: trim(input.case_name).replace(/\s+/g, ' ').slice(0, 300),
      court: trim(input.court).replace(/\s+/g, ' ').slice(0, 200),
    },
  };
}

/** A candidate row for a pasted judgment. */
function candidateRow(edition, v, createdBy, { status = 'new', reason = '' } = {}) {
  const facts = headerFacts({
    text: v.text, citation: v.citation, court: v.court, decision_date: v.decisionDate, file_numbers_field: v.fileNumbers,
    case_name: v.caseName, parties: v.parties, known_bodies: getSetting('known_bodies', ''),
  });
  const notice = facts.restriction_found && facts.restriction_found !== v.restriction ? `${v.restriction}\nIn the header: ${facts.restriction_found}` : v.restriction;
  const hasText = Boolean(v.text.trim());
  return {
    edition,
    source_key: v.source.key,
    url: v.url,
    citation: v.citation,
    case_name: v.caseName,
    court: facts.court,
    court_code: facts.court_code,
    decision_date: facts.decision_date,
    title: v.caseName || v.citation,
    summary: '',
    practice_area: facts.practice_area,
    file_numbers: facts.file_numbers,
    party_terms: facts.party_terms,
    parties_text: v.parties,
    restriction_notice: notice.slice(0, 2000),
    appeal_from: facts.appeal_from,
    text: v.text,
    text_hash: textHash(v.text),
    text_status: hasText ? 'full' : 'none',
    fetch_note: hasText ? '' : 'No text was pasted. The link is not fetched: paste the judgment.',
    status,
    reason,
    created_by: createdBy,
  };
}

/** Draft in the background. The promise resolves to draftCandidate's result and never rejects. */
function background(id, user, deps) {
  return draftCandidate(id, user, { claimed: true, ai: deps.ai, now: deps.now, fetchImpl: deps.fetchImpl }).catch((err) => {
    const error = String(err?.message ?? err);
    console.error(`engine: drafting candidate ${id} failed: ${error}`);
    return { ok: false, error };
  });
}

/**
 * Enter a judgment by hand.
 *  input: { edition, source_key, url, citation, case_name, court, decision_date, text,
 *           restriction_notice (required; "None shown" accepted), file_numbers (required), parties (required) }
 * Returns { ok: true, candidate, duplicate, blocked, drafting, background } or { ok: false, problems }.
 * `background` is a promise of the draft result when drafting started, else null.
 */
export function intakeManual(input = {}, user, opts = {}) {
  const deps = resolveDeps(opts);
  const edition = trim(input.edition).toUpperCase();
  const name = actorName(user);
  if (!name) return { ok: false, problems: ['Sign in to enter a judgment.'] };
  if (!EDITIONS[edition]) return { ok: false, problems: ['Choose the edition: MY or AU.'] };
  const { problems, values } = checkJudgmentInput(input, edition, { needText: false });
  if (problems.length) return { ok: false, problems };

  const row = candidateRow(edition, values, name);
  const made = tx(() => {
    const ins = insertCandidate(row, { dedupeText: true });
    if (ins.duplicate) return { ...ins };
    const gate = gateCandidate(ins.id, { now: deps.now(), fullText: values.text });
    const c = gate.candidate;
    // An editor chose this judgment: the scores are shown, never used to reject it.
    const scores = scoreRules({ ...c, text: values.text }, deps.now());
    q.run('UPDATE candidates SET scores = ?, updated_at = ? WHERE id = ?', JSON.stringify(scores), nowIso(), ins.id);
    return { ...ins, held: gate.unreleased.length > 0 };
  });
  if (made.duplicate) {
    return { ok: true, duplicate: true, candidate: getCandidateMeta(made.id), blocked: getCandidateMeta(made.id)?.status === 'blocked', drafting: false, background: null };
  }
  try {
    linkAppeal(made.id, { now: deps.now() });
  } catch (err) {
    console.error(`engine: linking an appeal for candidate ${made.id} failed: ${String(err?.message ?? err)}`);
  }
  if (made.held) return { ok: true, duplicate: false, candidate: getCandidateMeta(made.id), blocked: true, drafting: false, background: null };
  if (!claimForDrafting(made.id)) return { ok: true, duplicate: false, candidate: getCandidateMeta(made.id), blocked: false, drafting: false, background: null };
  return { ok: true, duplicate: false, candidate: getCandidateMeta(made.id), blocked: false, drafting: true, background: background(made.id, user, deps) };
}

/**
 * "Draft this" for a triaged candidate: claim it and draft in the background.
 * Returns { ok: true, background } or { ok: false, problems }.
 */
export function startDraft(id, user, opts = {}) {
  const deps = resolveDeps(opts);
  if (!actorName(user)) return { ok: false, problems: ['Sign in to draft.'] };
  if (!claimForDrafting(id)) return { ok: false, problems: ['This candidate is not waiting to be drafted.'] };
  return { ok: true, background: background(Number(id), user, deps) };
}

/**
 * "Run the legal gate on the judgment" (DECISIONS 3, A25): for an article written by hand, paste the judgment.
 * A linked candidate is made from it (status 'drafted'), the article's candidate_id is set, and the
 * candidate's findings are copied to the article as cand: flags. A live article that now has a check needing
 * a lawyer is taken down by the sync.
 *  fields: { source_key (default 'manual'), url, citation, restriction_notice, file_numbers, parties }
 * Returns { ok: true, candidate, findings, takenDown } or { ok: false, problems }.
 */
export function runGateOnJudgment(articleId, text, fields = {}, actor, opts = {}) {
  const deps = resolveDeps(opts);
  const name = actorName(actor);
  if (!name) return { ok: false, problems: ['Sign in to run the legal gate.'] };
  const a = getArticle(articleId);
  if (!a) return { ok: false, problems: ['Article not found.'] };
  if (a.candidate_id !== null && a.candidate_id !== undefined) {
    return { ok: false, problems: [`This article is already linked to a judgment (candidate ${a.candidate_id}).`] };
  }
  const edition = String(a.edition ?? '');
  if (!EDITIONS[edition]) return { ok: false, problems: ['The article has no known edition.'] };
  const { problems, values } = checkJudgmentInput(
    { ...fields, text, citation: trim(fields.citation) || a.case_ref, case_name: a.case_name, court: a.court, decision_date: /^\d{4}-\d{2}-\d{2}$/.test(String(a.decision_date)) ? a.decision_date : '' },
    edition,
    { needText: true },
  );
  if (problems.length) return { ok: false, problems };
  const row = candidateRow(edition, values, name, { status: 'drafted', reason: 'Linked to an article written by hand.' });
  const existing = findDuplicate(edition, { citation: row.citation, url: row.url, text_hash: row.text_hash });
  if (existing) {
    return { ok: false, problems: [`This judgment is already held as candidate ${existing.id}${existing.article_id ? `, linked to article ${existing.article_id}` : ''}. A lawyer can confirm the check on this article instead.`] };
  }
  let out;
  try {
    out = tx(() => {
      const ins = insertCandidate(row, { dedupeText: true });
      if (ins.duplicate) throw new Error(`the judgment is already held as candidate ${ins.id}`);
      const gate = gateCandidate(ins.id, { now: deps.now(), fullText: values.text, setStatus: false });
      const linked = q.run(
        `UPDATE articles SET candidate_id = ?, court_code = CASE WHEN court_code = '' THEN ? ELSE court_code END WHERE id = ? AND candidate_id IS NULL`,
        ins.id, row.court_code, a.id,
      );
      if (!Number(linked.changes)) throw new Error('the article was linked to another judgment at the same moment');
      q.run('UPDATE candidates SET article_id = ?, updated_at = ? WHERE id = ?', a.id, nowIso(), ins.id);
      const t = deps.now().toISOString();
      for (const f of gate.findings) {
        q.run(
          `INSERT OR IGNORE INTO flags(article_id, flag_type, note, auto, created_at, severity, rule_id, evidence, cond_key) VALUES(?,?,?,1,?,?,?,?,?)`,
          a.id, f.flag_type || 'other', String(f.message ?? ''), t, f.severity, `cand:${f.rule_id}`, String(f.evidence ?? '').slice(0, 200), String(f.cond_key ?? ''),
        );
      }
      logHistory(a.id, name, 'checked against the judgment', `The legal gate read the judgment ${values.citation || 'pasted'} (${values.source.name}). ${gate.findings.length} finding${gate.findings.length === 1 ? '' : 's'}.`);
      const sync = syncAutoFlags(a.id, { now: deps.now(), actor: name });
      return { id: ins.id, findings: gate.findings, takenDown: sync.takenDown };
    });
  } catch (err) {
    return { ok: false, problems: [`The judgment could not be linked: ${String(err?.message ?? err).slice(0, 200)}.`] };
  }
  try {
    linkAppeal(out.id, { now: deps.now() });
  } catch (err) {
    console.error(`engine: linking an appeal for candidate ${out.id} failed: ${String(err?.message ?? err)}`);
  }
  return { ok: true, candidate: getCandidateMeta(out.id), findings: out.findings, takenDown: out.takenDown };
}

export { ENGINE_ACTOR };
