import { fitSentences, plainText, sentences } from './markdown.js';
import { TOPIC_BY_SLUG, KINDS, STAGES, SEVERITIES, SOCIAL_FORMATS, LANGS, isLawyerSeverity, lookup } from './constants.js';
import { q, tx, now } from './db.js';
import { getArticle, getFlags, getSocialDraft, getSocialDrafts, upsertSocialDraft, listActiveRestrictions, getSetting, syncAutoFlags } from './repo.js';
import { runGate, extractPartyTerms } from './gate/index.js';
import { asList, clip, hashKey } from './gate/normalise.js';
import { getSource } from './engine/sources.js';

/**
 * Template-based social drafts.
 *
 * Every draft follows the same editorial spine:
 *   Hook -> What happened -> Legal point -> Why it matters -> Useful next step
 * and is adapted to the format. Text is selected from the reviewed article in whole sentences;
 * nothing is invented. Drafts are a starting point for an editor, never auto-published.
 */

export const SLIDE_BREAK = '\n---\n';

const L = lookup({
  en: {
    kicker: { court_update: 'Court update', explainer: 'Can they do that?' },
    hypothetical: 'A hypothetical explainer, not a report of a real case.',
    what: { court_update: 'What happened', explainer: 'The situation' },
    point: { court_update: 'The legal point', explainer: 'The general position' },
    why: 'Why it matters',
    limits: 'Keep in mind',
    next: 'Next step',
    disclaimer: 'General information, not legal advice. One decision on its own facts does not settle every case.',
    disclaimerExplainer: 'General information, not legal advice. Your contract and your facts can change the answer.',
    linkInBio: 'Full explainer and sources: link in bio.',
    defaultNext: 'Get selected Malaysian legal developments explained simply. Subscribe to our newsletter (link in bio).',
    readMore: 'Read the full update',
    stageLabel: 'Where the case stands',
    toCamera: 'to camera',
    onScreen: 'On screen',
    length: 'LENGTH: 35 to 45 seconds, about 110 spoken words. Cut lines rather than speeding up.',
    untranslated: '',
  },
  ms: {
    kicker: { court_update: 'Kemas kini mahkamah', explainer: 'Boleh ke mereka buat begitu?' },
    hypothetical: 'Penjelasan berdasarkan situasi andaian, bukan laporan kes sebenar.',
    what: { court_update: 'Apa yang berlaku', explainer: 'Situasinya' },
    point: { court_update: 'Isu undang-undang', explainer: 'Kedudukan umum' },
    why: 'Kenapa ia penting',
    limits: 'Perlu diingat',
    next: 'Langkah seterusnya',
    disclaimer: 'Maklumat am sahaja, bukan nasihat undang-undang. Satu keputusan berdasarkan faktanya sendiri tidak menentukan semua kes.',
    disclaimerExplainer: 'Maklumat am sahaja, bukan nasihat undang-undang. Kontrak dan fakta anda boleh mengubah jawapannya.',
    linkInBio: 'Penjelasan penuh dan sumber: pautan di bio.',
    defaultNext: 'Dapatkan perkembangan undang-undang Malaysia terpilih, dijelaskan dengan mudah. Langgan surat berita kami (pautan di bio).',
    readMore: 'Baca kemas kini penuh',
    stageLabel: 'Status kes',
    toCamera: 'terus ke kamera',
    onScreen: 'Teks di skrin',
    length: 'TEMPOH: 35 hingga 45 saat, kira-kira 110 patah perkataan. Buang ayat, jangan cakap lebih laju.',
    untranslated: '[TERJEMAH] ',
  },
});

const HASHTAGS = lookup({
  work: ['#PekerjaMalaysia', '#EmploymentLaw'],
  'renting-property': ['#HomebuyersMalaysia', '#PropertyLaw'],
  consumers: ['#ConsumerRights', '#HakPengguna'],
  scams: ['#ScamAlert', '#ScamMalaysia'],
  family: ['#FamilyLaw'],
  business: ['#SMEMalaysia', '#BusinessLaw'],
});

export const UNTRANSLATED_MARK = '[TERJEMAH]';

export function buildParts(article) {
  const isExplainer = article.kind === 'explainer';
  return {
    isExplainer,
    hook: plainText(article.hook),
    title: plainText(article.title),
    place: [article.court, article.court_place].filter(Boolean).join(' · '),
    dek: plainText(article.dek),
    what: fitSentences(article.what_happened, 270),
    point: fitSentences(article.decision, 270),
    why: fitSentences(article.why_it_matters, 270),
    limits: fitSentences(article.limits, 240),
    next: plainText(article.next_step_text),
    whyOne: sentences(article.why_it_matters)[0] || '',
    pointOne: sentences(article.decision)[0] || '',
    stage: !isExplainer && STAGES[article.procedural_stage] ? STAGES[article.procedural_stage] : null,
    topic: TOPIC_BY_SLUG[article.topic]?.name || '',
  };
}

/** Returns { carousel, reel, caption, newsletter } as editable plain text. */
export function generateTemplateDrafts(article, lang, url) {
  const t = L[lang] || L.en;
  const p = buildParts(article);
  const u = t.untranslated; // marks article text that still needs translating
  const kicker = t.kicker[article.kind] + (p.topic && lang === 'en' ? ` · ${p.topic}` : '');
  const disclaimer = p.isExplainer ? t.disclaimerExplainer : t.disclaimer;
  const next = p.next ? u + p.next : t.defaultNext;

  const slides = [
    [(p.place && !p.isExplainer ? p.place : kicker).toUpperCase(), p.hook ? u + p.hook : '', u + p.title, p.isExplainer ? t.hypothetical : ''],
    [t.what[article.kind].toUpperCase(), u + p.what],
    [t.point[article.kind].toUpperCase(), u + p.point, p.stage && p.stage.open ? `${t.stageLabel}: ${u}${p.stage.label}. ${u}${p.stage.note}` : ''],
    [t.why.toUpperCase(), u + p.why],
    [t.limits.toUpperCase(), u + p.limits],
    [t.next.toUpperCase(), next, t.linkInBio],
  ];
  const carousel = slides.map((s) => s.filter(Boolean).join('\n')).join(SLIDE_BREAK);

  const reel = [
    t.length,
    '',
    `[0-3s] HOOK (${t.toCamera})`,
    `"${u}${p.hook ? p.hook + ' ' : ''}${p.title}"`,
    `${t.onScreen}: ${p.place && !p.isExplainer ? p.place : kicker}`,
    '',
    `[3-12s] ${t.what[article.kind].toUpperCase()}`,
    `"${u}${fitSentences(article.what_happened, 200)}"`,
    '',
    `[12-22s] ${t.point[article.kind].toUpperCase()}`,
    `"${u}${fitSentences(article.decision, 260)}"`,
    p.stage && p.stage.open ? `${t.onScreen}: ${t.stageLabel}: ${u}${p.stage.label}` : '',
    '',
    `[22-32s] ${t.why.toUpperCase()}`,
    `"${u}${fitSentences(article.why_it_matters, 200)}"`,
    '',
    `[32-40s] ${t.next.toUpperCase()}`,
    `"${disclaimer} ${t.linkInBio}"`,
    p.isExplainer ? `${t.onScreen}: ${t.hypothetical}` : '',
  ]
    .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
    .join('\n')
    .trim();

  const tags = ['#Lawgistics', '#MalaysiaLaw', p.isExplainer ? '#CanTheyDoThat' : '#CourtUpdate', ...(HASHTAGS[article.topic] || [])];
  const caption = [
    u + (p.hook ? p.hook + ' ' : '') + p.title,
    '',
    u + p.dek,
    p.whyOne ? u + p.whyOne : '',
    '',
    p.isExplainer ? t.hypothetical + ' ' + disclaimer : disclaimer,
    t.linkInBio,
    '',
    tags.join(' '),
  ]
    .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
    .join('\n')
    .trim();

  const newsletter = [`${u}${p.title}.`, u + p.dek, p.pointOne ? u + p.pointOne : '', p.whyOne ? u + p.whyOne : '', `${t.readMore}: ${url}`]
    .filter(Boolean)
    .join(' ');

  return { carousel, reel, caption, newsletter };
}

export function parseSlides(content) {
  return String(content || '')
    .split(/\n-{3,}\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [heading, ...rest] = s.split('\n');
      return { heading, lines: rest.filter(Boolean) };
    });
}

/** Which part of the story a carousel slide carries, from its heading in either language. '' if edited to something else. */
export function slideKind(heading) {
  const h = String(heading || '').trim().toLowerCase();
  for (const lang of Object.values(L)) {
    for (const kind of ['what', 'point', 'why', 'limits', 'next']) {
      const v = lang[kind];
      const names = typeof v === 'string' ? [v] : Object.values(v || {});
      if (names.some((n) => n.toLowerCase() === h)) return kind;
    }
  }
  return '';
}

/** Practical checks an editor sees next to each draft. */
export function draftWarnings(format, content) {
  const w = [];
  const text = String(content || '');
  if (text.includes(UNTRANSLATED_MARK)) w.push('Contains untranslated text marked [TERJEMAH].');
  if (format === 'carousel') {
    const slides = parseSlides(text);
    if (slides.length > 8) w.push('More than 8 slides. Readers drop off; cut to the essentials.');
    slides.forEach((s, i) => {
      const len = s.lines.join(' ').length;
      if (len > 280) w.push(`Slide ${i + 1} has ${len} characters. Keep slides under about 280 so the text stays readable on a phone.`);
    });
  }
  if (format === 'caption' && text.length > 2200) w.push('Longer than Instagram\'s 2,200 character caption limit.');
  if (format === 'reel') {
    const spoken = (text.match(/"[^"]+"/g) || []).join(' ').split(/\s+/).filter(Boolean).length;
    if (spoken > 140) w.push(`About ${spoken} spoken words. Aim for 110 or fewer for a 40 second Reel.`);
  }
  if (format === 'newsletter' && text.split(/\s+/).length > 130) w.push('Longer than 130 words. The newsletter paragraph should be a quick read that earns the click.');
  return w;
}

/* ---------- the legal gate on social drafts (A29) ---------- */

/*
 * Social and newsletter drafts are gated when they are generated, edited and marked reviewed. Only the social
 * rules run: NAME_IN_DRAFT, HONORIFIC_NAME, PII_DRAFT, REGISTER, SUPPRESSION and GUILT_WORDS. The findings are
 * stored on the draft row (social_drafts.gate: a JSON list, '' when never gated; gate_at). A draft with a finding
 * at block, lawyer or redact level cannot be marked reviewed. Nothing here is resolved by hand: the text is
 * changed until the gate passes it. Use these functions, not repo.upsertSocialDraft or repo.editSocialDraft,
 * which do not gate.
 */

/** A finding that holds a draft: block, lawyer or redact, or a severity the app does not know (fail closed). */
export const holdsSocialDraft = (f) => !f || !SEVERITIES[f.severity] || isLawyerSeverity(f.severity);

function clock(at) {
  if (at instanceof Date && !Number.isNaN(at.getTime())) return at;
  if (at !== undefined && at !== null && at !== '') {
    const d = new Date(at);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

const actorName = (actor) => String((actor && typeof actor === 'object' ? actor.name : actor) ?? '').trim();
const draftKey = (lang, format) => `${lang}:${format}`;
const draftLabel = (format) => SOCIAL_FORMATS[format] || String(format);

/** Party names in a case name typed on the article, read as the gate reads them. */
const extraTerms = (caseName) => extractPartyTerms(caseName, '', { known_bodies: getSetting('known_bodies', '') });

function linkedCandidate(a) {
  if (a.candidate_id === null || a.candidate_id === undefined || a.candidate_id === '') return null;
  return q.get('SELECT * FROM candidates WHERE id = ?', a.candidate_id) || null;
}

/** The case facts the social gate reads: from the linked candidate when there is one (A23), else the article. */
function socialMeta(a, candidate) {
  if (candidate) {
    return {
      citation: candidate.citation, case_name: candidate.case_name, court: candidate.court, court_code: candidate.court_code,
      decision_date: candidate.decision_date, file_numbers: asList(candidate.file_numbers),
      // The public case name, if someone typed one in, is read as well: its party names count too (fail closed).
      party_terms: [...asList(candidate.party_terms), ...asList(a.party_terms), ...(a.case_name && a.case_name !== candidate.case_name ? extraTerms(a.case_name) : [])],
      parties: candidate.parties_text, restriction_notice: candidate.restriction_notice, url: candidate.url,
    };
  }
  return { citation: a.case_ref, case_name: a.case_name, court: a.court, court_code: a.court_code, decision_date: a.decision_date, party_terms: asList(a.party_terms) };
}

function gateError(err) {
  const why = clip(err && err.message ? err.message : String(err), 160);
  return {
    rule_id: 'GATE_ERROR', flag_type: 'other', severity: 'block', message: `The legal gate could not run on this draft: ${why}`,
    evidence: '', cond_key: hashKey('GATE_ERROR', 'block', 'social'), field: '',
  };
}

/** What is stored for each finding. */
const slim = (f) => ({
  rule_id: String(f.rule_id ?? ''), flag_type: String(f.flag_type ?? 'other'), severity: SEVERITIES[f.severity] ? f.severity : 'block',
  message: String(f.message ?? ''), evidence: clip(f.evidence ?? '', 200), cond_key: String(f.cond_key ?? ''), field: String(f.field ?? ''),
});

/**
 * Gate some drafts of one article in one run. drafts: [{ lang, format, content }]. Returns a Map from
 * "lang:format" to that draft's findings. A finding not tied to one draft (a register entry that matches the
 * case name, or an error) is given to every draft in the run.
 */
function gateDrafts(a, drafts, at) {
  const out = new Map(drafts.map((d) => [draftKey(d.lang, d.format), []]));
  const fields = drafts
    .filter((d) => String(d.content ?? '').trim())
    .map((d) => ({ key: draftKey(d.lang, d.format), label: draftLabel(d.format), text: String(d.content) }));
  if (!fields.length) return out;
  let findings;
  try {
    const candidate = linkedCandidate(a);
    findings = runGate({
      edition: a.edition,
      stage: 'social',
      meta: socialMeta(a, candidate),
      text: candidate ? String(candidate.text ?? '') : '',
      candidate,
      article: a,
      surface: fields,
      restrictions: listActiveRestrictions(a.edition, at),
      findingsSoFar: getFlags(a.id).map((f) => ({ rule_id: f.rule_id, flag_type: f.flag_type, severity: f.severity })),
      known_bodies: getSetting('known_bodies', ''),
      now: at,
    }).findings;
  } catch (err) {
    findings = [gateError(err)];
  }
  for (const f of findings) {
    const stored = slim(f);
    if (stored.field && out.has(stored.field)) out.get(stored.field).push(stored);
    else for (const list of out.values()) list.push(stored);
  }
  return out;
}

/**
 * The stored findings of a draft row: a list, or null when it has never been gated. A gate column that cannot
 * be read counts as a block (fail closed).
 */
export function socialDraftFindings(draft) {
  const raw = String(draft?.gate ?? '');
  if (!raw) return null;
  try {
    const list = JSON.parse(raw);
    if (Array.isArray(list)) return list;
  } catch {
    /* fall through */
  }
  return [gateError(new Error('the stored findings could not be read'))];
}

/** True when the draft may not be used: never gated, or a finding at block, lawyer or redact level. */
export function socialDraftHeld(draft) {
  const list = socialDraftFindings(draft);
  return list === null || list.some(holdsSocialDraft);
}

/** A reviewed draft the gate has passed. The newsletter composer should use only these. */
export const usableSocialDraft = (draft) => Boolean(draft) && draft.review_status === 'reviewed' && !socialDraftHeld(draft);

/* ---------- what AI social copy may be given (Principles 3 and 4) ---------- */

/** True when a judgment source lets its text go to an AI: permission auto_allowed and AI allowed, as for drafting. */
export const sourceAllowsAi = (s) => Boolean(s) && s.permission === 'auto_allowed' && Number(s.ai_allowed) === 1;

const AI_OPEN_LAWYER = 'This article has an open check that only a lawyer can resolve, so its text is not sent to the AI. Use the template drafts, or ask a lawyer to look at the check first.';
const AI_OPEN = 'This article has an open check, so its text is not sent to the AI. Resolve the check first, or use the template drafts.';

/**
 * Whether an article's text may be sent to an AI for social copy. Run it before every AI call; it fails closed.
 *  - It brings the article's checks up to date first (syncAutoFlags), so a register entry or a rule added since
 *    the article was last checked counts, whatever the article's status. A live article that now needs a lawyer
 *    is taken down by that sync, as anywhere else.
 *  - It refuses while any check on the article is open: one that needs a lawyer means the gate holds the text,
 *    and a reviewed article has no open checks unless something changed after review (a takedown, a new check).
 *  - It refuses when the article is linked to a judgment whose source does not allow AI, because a person writes
 *    such an article from the judgment, often quoting it.
 * Returns { ok: true, article, flags } or { ok: false, problems, article?, flags? }.
 */
export function socialAiCheck(articleId, { now: at } = {}) {
  const id = Number(articleId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, problems: ['Save the article first. Its checks are read from the database before anything is sent to the AI.'] };
  let a;
  let flags;
  try {
    syncAutoFlags(id, { now: clock(at) });
    a = getArticle(id);
    flags = a ? getFlags(id) : null;
  } catch {
    return { ok: false, problems: ['The legal gate could not check this article, so nothing was sent to the AI. Use the template drafts.'] };
  }
  if (!a || !Array.isArray(flags)) return { ok: false, problems: ['Article not found.'] };
  const problems = [];
  const open = flags.filter((f) => !f.resolved);
  if (open.some(holdsSocialDraft)) problems.push(AI_OPEN_LAWYER);
  else if (open.length) problems.push(AI_OPEN);
  if (a.candidate_id !== null && a.candidate_id !== undefined && a.candidate_id !== '') {
    let source = null;
    let found = false;
    try {
      const c = linkedCandidate(a);
      found = Boolean(c);
      source = c && c.source_key ? getSource(c.source_key) : null;
    } catch {
      source = null;
    }
    if (!found) problems.push('The judgment this article is linked to cannot be read, so its text is not sent to the AI. Use the template drafts.');
    else if (!sourceAllowsAi(source)) {
      problems.push(`This article is written from a judgment from "${source?.name || 'a source not in the registry'}", which does not allow AI use. Its text is not sent to the AI. Use the template drafts, or an owner records that AI use is allowed for that source.`);
    }
  }
  return problems.length ? { ok: false, problems, article: a, flags } : { ok: true, article: a, flags };
}

/** Set every social draft of an article back to unreviewed. Returns how many changed. */
export function unreviewSocialDrafts(articleId) {
  const res = q.run(`UPDATE social_drafts SET review_status = 'unreviewed', reviewed_by = NULL, reviewed_at = NULL WHERE article_id = ? AND review_status != 'unreviewed'`, articleId);
  return Number(res.changes) || 0;
}

/**
 * Save freshly generated drafts (template or AI) for one language, unreviewed, and gate them.
 * drafts: { carousel, reel, caption, newsletter } (any subset). Returns
 * { ok, findings: { format: [...] }, held: [formats with a finding that holds them] } or { ok: false, problems }.
 */
export function saveSocialDrafts(articleId, lang, drafts, { origin = 'template', translated = true } = {}, { now: at } = {}) {
  if (!LANGS[lang]) return { ok: false, problems: ['Choose a language.'] };
  const when = clock(at);
  return tx(() => {
    const a = getArticle(articleId);
    if (!a) return { ok: false, problems: ['Article not found.'] };
    const formats = Object.keys(SOCIAL_FORMATS).filter((f) => drafts && drafts[f] !== undefined && drafts[f] !== null);
    if (!formats.length) return { ok: false, problems: ['There were no drafts to save.'] };
    const list = formats.map((format) => ({ lang, format, content: String(drafts[format]) }));
    for (const d of list) upsertSocialDraft(articleId, lang, d.format, d.content, { origin, translated });
    const found = gateDrafts(a, list, when);
    const findings = {};
    for (const d of list) {
      const row = getSocialDraft(articleId, lang, d.format);
      findings[d.format] = found.get(draftKey(lang, d.format)) || [];
      q.run('UPDATE social_drafts SET gate = ?, gate_at = ? WHERE id = ?', JSON.stringify(findings[d.format]), when.toISOString(), row.id);
    }
    return { ok: true, findings, held: formats.filter((f) => findings[f].some(holdsSocialDraft)) };
  });
}

const REVIEWABLE = ['reviewed', 'scheduled', 'published'];

/**
 * A person edits a draft, and may mark it reviewed. The text is gated every time.
 *  - Any change to the text clears the review mark, as before.
 *  - A draft with a finding at block, lawyer or redact level is saved unreviewed and cannot be marked reviewed.
 *  - It also cannot be marked reviewed while the article is not reviewed, scheduled or published, or while the
 *    article has an open check that needs a lawyer.
 * Returns { ok, findings, status }, or { ok: false, problems } (saved: true when the text was saved anyway).
 */
export function editSocialDraft(articleId, lang, format, content, { markReviewed = false, markTranslated = false } = {}, actor, { now: at } = {}) {
  const when = clock(at);
  return tx(() => {
    const d = getSocialDraft(articleId, lang, format);
    if (!d) return { ok: false, problems: ['Draft not found. Generate drafts first.'] };
    const a = getArticle(articleId);
    if (!a) return { ok: false, problems: ['Article not found.'] };
    const text = String(content ?? '').replace(/\r\n/g, '\n').trim();
    const changed = text !== d.content;
    const translated = d.translated || markTranslated ? 1 : 0;
    if (markReviewed && !translated) return { ok: false, problems: ['This draft still contains untranslated text. Translate it, tick "translation complete", then mark it reviewed.'] };
    if (markReviewed && !text) return { ok: false, problems: ['An empty draft cannot be marked reviewed.'] };

    const findings = gateDrafts(a, [{ lang, format, content: text }], when).get(draftKey(lang, format)) || [];
    const held = findings.filter(holdsSocialDraft);
    const problems = [];
    if (markReviewed) {
      if (held.length) {
        problems.push('This draft cannot be marked reviewed until the legal gate passes it. Change the text and save it again.');
        problems.push(...new Set(held.map((f) => f.message)));
      }
      if (!REVIEWABLE.includes(a.status)) problems.push('A social draft can be marked reviewed only while its article is reviewed, scheduled or published.');
      if (getFlags(articleId).some((f) => !f.resolved && holdsSocialDraft(f))) problems.push('This draft cannot be marked reviewed while the article has an open check that only a lawyer can resolve.');
    }
    const refuse = problems.length > 0;
    let status;
    if (held.length) status = 'unreviewed';
    else if (markReviewed && !refuse) status = 'reviewed';
    else status = changed ? 'unreviewed' : d.review_status;
    const keepOld = status === 'reviewed' && !markReviewed;
    q.run(
      `UPDATE social_drafts SET content = ?, translated = ?, origin = ?, review_status = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?, gate = ?, gate_at = ? WHERE id = ?`,
      text, translated, changed ? 'edited' : d.origin, status,
      status === 'reviewed' ? (keepOld ? d.reviewed_by : actorName(actor)) : null,
      status === 'reviewed' ? (keepOld ? d.reviewed_at : when.toISOString()) : null,
      now(), JSON.stringify(findings), when.toISOString(), d.id,
    );
    if (refuse) return { ok: false, saved: true, findings, status, problems };
    return { ok: true, findings, status };
  });
}

/**
 * Gate the social drafts again: one article's (articleId), one edition's, or all of them. A reviewed draft that
 * now has a finding at block, lawyer or redact level goes back to unreviewed. Each article runs in its own
 * transaction. Returns { checked, held: [draft ids], unreviewed: [draft ids], errors: [{ article_id, message }] }.
 */
export function regateSocialDrafts({ articleId, edition, now: at } = {}) {
  const when = clock(at);
  let ids;
  if (articleId !== undefined && articleId !== null && articleId !== '') ids = [Number(articleId)];
  else if (edition && edition !== '*') ids = q.all('SELECT DISTINCT d.article_id AS id FROM social_drafts d JOIN articles a ON a.id = d.article_id WHERE a.edition = ? ORDER BY d.article_id', String(edition)).map((r) => r.id);
  else ids = q.all('SELECT DISTINCT article_id AS id FROM social_drafts ORDER BY article_id').map((r) => r.id);
  const out = { checked: 0, held: [], unreviewed: [], errors: [] };
  for (const id of ids) {
    try {
      tx(() => {
        const a = getArticle(id);
        if (!a) return;
        const drafts = getSocialDrafts(id);
        const found = gateDrafts(a, drafts.map((d) => ({ lang: d.lang, format: d.format, content: d.content })), when);
        for (const d of drafts) {
          const list = found.get(draftKey(d.lang, d.format)) || [];
          const held = list.some(holdsSocialDraft);
          q.run('UPDATE social_drafts SET gate = ?, gate_at = ? WHERE id = ?', JSON.stringify(list), when.toISOString(), d.id);
          if (held && d.review_status !== 'unreviewed') {
            q.run(`UPDATE social_drafts SET review_status = 'unreviewed', reviewed_by = NULL, reviewed_at = NULL WHERE id = ?`, d.id);
            out.unreviewed.push(d.id);
          }
          if (held) out.held.push(d.id);
          out.checked++;
        }
      });
    } catch (err) {
      out.errors.push({ article_id: id, message: String(err && err.message ? err.message : err) });
    }
  }
  return out;
}

export { KINDS };
