/**
 * The legal gate's rules. Each rule is data (id, editions, stages, severity, flag type, stickiness,
 * patterns, message, instruction for the drafting AI, legal basis) plus a check(ctx) that returns
 * partial findings. The runner in index.js fills in the rest, keys each finding and caps each rule
 * at 10 findings.
 *
 * Every legal basis here is a working note for the publication's lawyer, not legal advice: each one
 * ends "to confirm with a lawyer".
 */
import { keyText, snippet, clip, sentenceAround, hashKey, foldAccents, reEscape, asList, isAllCaps, titleCaseIfAllCaps } from './normalise.js';
import { nameRegexes, nameTokens, normaliseName, TITLE_RX } from './names.js';
import { parseParties, extractPartyTerms, isOrganisation, NAME_STOP, TWO_LETTER_SURNAMES, TWO_LETTER_WORDS } from './parties.js';
import { normaliseFileNumber } from './numbers.js';
import { courtLevel, stageFromCourt, STAGE_FINALITY } from './courts.js';

export const SEVERITY_RANK = Object.freeze({ warn: 1, lawyer: 2, redact: 3, block: 4 });
export const severityRank = (s) => SEVERITY_RANK[s] ?? SEVERITY_RANK.block;

export const ALL_STAGES = Object.freeze(['candidate', 'article', 'social', 'library']);
const CAND_ART = ['candidate', 'article'];
const CONFIRM = 'to confirm with a lawyer';

/** The stage labels the gate quotes in messages (kept here so the gate stays independent of the app). */
export const STAGE_LABELS = Object.freeze({
  allegation: 'Allegation or charge',
  ongoing: 'Hearing under way',
  decided_first: 'Decided at first instance',
  appeal_pending: 'Decided, appeal pending',
  appeal_decided: 'Decided on appeal',
  final: 'Final decision',
  unknown: 'Status not confirmed',
});

/* ------------------------------------------------------------------ helpers */

const SECTION = '(?:s|ss|sec|section|sek|seksyen)\\.?\\s*';
const BM_PREFIX = '(?:me|mem|men|meng|meny|di|pe|pem|pen|peng|ter)?';
const BM_SUFFIX = '(?:an|kan|i)?';

const one = (src, flags = 'gi') => new RegExp(src, flags);

/** The finding's location, for messages: "Found in the headline." */
const where = (body) => (body && body.kind === 'surface' ? ` Found in the ${String(body.label).toLowerCase()}.` : '');

function parseDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const s = String(v).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = iso ? new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3])) : new Date(Date.parse(s));
  return Number.isNaN(d.getTime()) ? null : d;
}
const DAY = 86400000;

/** Distinct normalised matches of `patterns` in the bodies. A pattern may be a RegExp or { rx, accept, minor, severity, bodies }. */
function scan(ctx, patterns, bodies = ctx.bodies) {
  const hits = new Map();
  for (const body of bodies) {
    if (!body.text) continue;
    for (const p of patterns) {
      const rx = p instanceof RegExp ? p : p.rx;
      if (p.bodies && !p.bodies(body, ctx)) continue;
      rx.lastIndex = 0;
      for (const m of body.text.matchAll(rx)) {
        if (p.accept && !p.accept(m, body, ctx)) continue;
        const key = keyText(m[0]);
        const prev = hits.get(key);
        const extra = { minor: !!p.minor, severity: p.severity, tag: p.tag };
        if (!prev) hits.set(key, { key, m, body, index: m.index, length: m[0].length, text: m[0], ...extra });
        else {
          prev.minor = prev.minor || extra.minor;
          if (extra.severity && (!prev.severity || severityRank(extra.severity) > severityRank(prev.severity))) prev.severity = extra.severity;
        }
      }
    }
  }
  return [...hits.values()];
}

/** Text hits as findings with the rule's message and evidence. */
function textFindings(hits, rule, { severity, message, ai } = {}) {
  return hits.map((h) => ({
    severity: h.severity || severity || rule.severity,
    message: (typeof message === 'function' ? message(h) : message || rule.message) + where(h.body),
    evidence: snippet(h.body.text, h.index, h.length),
    keyParts: [h.key],
    ai_instruction: typeof ai === 'function' ? ai(h) : ai,
    field: h.body.kind === 'surface' ? h.body.key : undefined,
  }));
}

const priorAny = (ctx, pred) => (ctx.prior || []).some(pred);
const ESCALATING_TYPES = new Set(['child', 'family_matter', 'sexual_offence', 'protected_person']);

/** The case names in play: the case's own (from the candidate) and, at article stage, the public one. */
function caseNames(ctx) {
  return ctx.caseNames || [];
}

function parsed(ctx, name) {
  const memo = (ctx.memo.parsed ||= new Map());
  if (!memo.has(name)) memo.set(name, parseParties(name, { known_bodies: ctx.known_bodies }));
  return memo.get(name);
}

/** Every natural-person name term for this case: stored terms plus those parsed now. */
function partyTerms(ctx) {
  if (ctx.memo.terms) return ctx.memo.terms;
  const terms = [];
  const seen = new Set();
  const add = (t) => {
    const k = normaliseName(t);
    if (!k || seen.has(k)) return;
    seen.add(k);
    terms.push(String(t));
  };
  for (const t of ctx.meta.party_terms) add(t);
  for (const t of asList(ctx.candidate?.party_terms)) add(t);
  for (const t of asList(ctx.article?.party_terms)) add(t);
  const own = ctx.meta.case_name;
  for (const t of extractPartyTerms(own, ctx.text, { parties: ctx.meta.parties, known_bodies: ctx.known_bodies })) add(t);
  for (const cn of caseNames(ctx)) if (cn.text !== own) for (const t of extractPartyTerms(cn.text, '', { known_bodies: ctx.known_bodies })) add(t);
  ctx.memo.terms = terms;
  return terms;
}

/** Organisation names among the parties, so a person's surname inside a company name is not taken as the person. */
function orgNames(ctx) {
  if (ctx.memo.orgs) return ctx.memo.orgs;
  const out = new Set();
  for (const cn of caseNames(ctx)) for (const p of parsed(ctx, cn.text).parties) if (p.org) out.add(p.original);
  ctx.memo.orgs = [...out];
  return ctx.memo.orgs;
}

function orgSpans(ctx, folded) {
  const spans = [];
  for (const name of orgNames(ctx)) {
    const src = foldAccents(name).split(/\s+/).map(reEscape).join('\\s+');
    if (!src) continue;
    const rx = new RegExp(src, 'gi');
    for (const m of folded.matchAll(rx)) spans.push([m.index, m.index + m[0].length]);
  }
  return spans;
}

/** A court or tribunal named just before a lay title makes it judicial: "Court of Appeal President", "Tribunal Member". */
const COURT_WORD =
  '(?:Court(?:\\s+of\\s+(?:Criminal\\s+)?Appeal)?|Tribunal|Fair\\s+Work\\s+Commission|Industrial\\s+Relations\\s+Commission|Mahkamah(?:\\s+[A-Z][\\p{L}]*){0,2}|NCAT|AAT|ART|VCAT|QCAT|WASAT|SACAT|ACAT|NTCAT|TASCAT|FWC)';
/**
 * A name just after one of these is a judge (review F3). Titles a judge or tribunal member always has stand alone;
 * "President", "Member", "Commissioner" and "Hon" are also lay titles (an association's president, a council
 * member, a police commissioner, a member of parliament), so they count only with a court or tribunal named
 * just before them, or as "President of the Court of Appeal," before the name.
 */
const JUDGE_BEFORE = new RegExp(
  '(?:\\b(?:Justice|Judge|Hakim|Magistrate|Majistret|Registrar|Pendaftar|Yang\\s+Arif|Coroner|Honour|Judicial\\s+Commissioner|Pesuruhjaya\\s+Kehakiman|Presiding\\s+Member|Senior\\s+Member)' +
    `|\\b${COURT_WORD}\\s+(?:President|Presiden|Deputy\\s+President|Vice\\s+President|Member|Commissioner|Hon\\.?)` +
    `|\\b(?:President|Presiden|Deputy\\s+President)\\s+(?:(?:of|the)\\s+|[A-Z][\\p{L}]*\\s+){0,5}?${COURT_WORD}\\s*,)` +
    "\\s+(?:[A-Z][\\w'’.-]*\\s+){0,3}$",
  'u',
);
const JUDGE_AFTER = /^\s*,?\s*(?:J|JJ|JC|JCA|FCJ|CJ|CJM|PCA|JA|AJ|AJA|ACJ|DCJ|FJ|CJ\(M\)|CJ\(SS\)|P|DP|SM|JR|AsJ)\b/;

/** Text in capitals is read in title case before a title is looked for, so "MR JUSTICE LIM" reads as "Mr Justice Lim". */
const capsAware = (s) => (isAllCaps(s) ? titleCaseIfAllCaps(s) : s);

/** True when a name match sits next to a judicial title, so it names the judge. */
function judgeAdjacent(folded, index, length) {
  return JUDGE_BEFORE.test(capsAware(folded.slice(Math.max(0, index - 80), index))) || JUDGE_AFTER.test(folded.slice(index + length, index + length + 14));
}

/** Fields written in lower case by design, where a name cannot be told by its capital letter. */
const LOWER_CASE_FIELD = /^(?:slug|image_path)$|:url$/;

/**
 * Find a party term in a field: { index, length } or null, skipping matches inside an organisation's
 * name or naming a judge. A one-word term ("Rose", "Young") counts only with a capital letter, except
 * in fields written in lower case (the web address, file names, URLs); a full name counts in any case.
 */
function findTerm(term, folded, spans, fieldKey = '', own = null) {
  const toks = nameTokens(term);
  const single = toks.length === 1;
  const lowerField = LOWER_CASE_FIELD.test(fieldKey);
  const needCapital = single && !lowerField;
  // A two-letter family name ("Ng", "Ho", "Ma") is read more strictly than a longer word (review F4).
  const short = single && /^\p{L}{2}$/u.test(toks[0]);
  const shortOpts = short ? { lowerField, caps: caseless(folded), own: own ?? new Set(toks) } : null;
  for (const rx of nameRegexes(term)) {
    rx.lastIndex = 0;
    for (const m of folded.matchAll(rx)) {
      const s = m.index;
      const e = s + m[0].length;
      if (needCapital && !/^\p{Lu}/u.test(m[0])) continue;
      if (short && !readsAsName(folded, s, e, shortOpts)) continue;
      if (spans.some(([a, b]) => s >= a && e <= b)) continue;
      if (judgeAdjacent(folded, s, m[0].length)) continue;
      return { index: s, length: m[0].length, text: m[0] };
    }
  }
  return null;
}

/**
 * True when a field is written without case, so a capital letter cannot mark a name: all capitals, or a
 * headline with nearly every word capitalised ("Lim Wins Unpaid Wages Claim").
 */
function caseless(text) {
  const s = String(text ?? '');
  if (isAllCaps(s)) return true;
  const words = s.match(/\p{L}[\p{L}'’-]*/gu) || [];
  if (words.length < 3) return false;
  return words.filter((w) => /^\p{Lu}/u.test(w)).length / words.length >= 0.8;
}

/** Places and phrases that begin with a two-letter family name but name nobody. */
const SHORT_COLLOCATION = /^(?:Ho[\s-]+Chi[\s-]+Minh|Au[\s-]+pair|Ma[\s-]+On[\s-]+Shan|Lo[\s-]+Wu)(?![\p{L}])/iu;

/**
 * True when a short word of a name found at s..e reads as that name (reviews F4 and F6): it has its capital
 * (a two-letter word in capitals only in a field with no case, so "IP" is not "Ip"), it is not joined to another
 * word by an apostrophe or a hyphen ("Ma'am", "Bi-annual"; "Ng's" is fine), and the next word is not a
 * capitalised word from someone else's name or a place ("Ng Kok Wah", "Hong Kong", "Ho Chi Minh"). In the web
 * address and other lower-case fields only the place names are ruled out.
 */
function readsAsName(folded, s, e, { lowerField = false, caps = false, own = new Set() } = {}) {
  if (SHORT_COLLOCATION.test(folded.slice(s, s + 30))) return false;
  if (lowerField) return true;
  const word = folded.slice(s, e);
  if (!/^\p{Lu}/u.test(word)) return false;
  if (!caps && word.replace(/[^\p{L}]/gu, '').length <= 2 && !/\p{Ll}/u.test(word)) return false;
  if (/\p{L}['’-]$/u.test(folded.slice(Math.max(0, s - 2), s))) return false;
  const after = folded.slice(e, e + 4);
  if (/^-\p{L}/u.test(after) || (/^['’]\p{L}/u.test(after) && !/^['’]s(?!\p{L})/u.test(after))) return false;
  if (!caps) {
    const next = folded.slice(e).match(/^\s(\p{Lu}[\p{L}'’]*)/u);
    if (next && !own.has(nameTokens(next[1])[0])) return false;
  }
  return true;
}

/** Party terms found in the public surface: [{ term, field, index, length, folded }]. Full names first; a token already covered by a full name in the same field is skipped. */
function termsInSurface(ctx) {
  if (ctx.memo.surfaceTerms) return ctx.memo.surfaceTerms;
  const terms = partyTerms(ctx);
  const own = new Set(terms.flatMap((t) => nameTokens(t)));
  const out = [];
  for (const field of ctx.surface) {
    const folded = foldAccents(field.text);
    const spans = orgSpans(ctx, folded);
    const covered = [];
    for (const term of terms) {
      const hit = findTerm(term, folded, spans, field.key, own);
      if (!hit) continue;
      const e = hit.index + hit.length;
      if (covered.some(([a, b]) => hit.index >= a && e <= b)) continue;
      covered.push([hit.index, e]);
      out.push({ term, field, folded, ...hit });
    }
  }
  ctx.memo.surfaceTerms = out;
  return out;
}

/* Court and stage */
function level(ctx) {
  if (!('level' in ctx.memo)) ctx.memo.level = courtLevel(ctx.edition, ctx.meta.court_code || ctx.meta.citation, ctx.meta.court);
  return ctx.memo.level;
}
const hasCourtInfo = (ctx) => !!(ctx.meta.court_code || ctx.meta.citation || ctx.meta.court);

function isCoronial(ctx) {
  if ([...ctx.codes].some((c) => /CORC$/.test(c))) return true;
  if (/\bCoroners?'?\s+Court\b|\bMahkamah\s+Koroner\b/i.test(ctx.meta.court)) return true;
  return caseNames(ctx).some((cn) => /\binquest\s+into\s+the\s+death\s+of\b/i.test(cn.text));
}

/** The conditions under which a Malaysian report may fall outside the court-report privilege (A40). */
function privilegeAtRisk(ctx) {
  const decided = parseDate(ctx.meta.decision_date);
  const at = parseDate(ctx.article?.first_published_at ?? ctx.article?.published_at) || ctx.now;
  if (!decided || !at) return { risk: true, why: decided ? 'the date of the report is not known' : 'the decision is undated' };
  if (at.getTime() - decided.getTime() > 30 * DAY) return { risk: true, why: 'the decision is more than 30 days old' };
  const chambers = /\b(?:in\s+chambers|di\s+dalam\s+kamar|dalam\s+kamar)\b/i;
  if (chambers.test(ctx.text) || ctx.surface.some((f) => chambers.test(f.text))) return { risk: true, why: 'the hearing was in chambers' };
  return { risk: false, why: '' };
}

function personsInSurface(ctx) {
  const names = new Set(termsInSurface(ctx).map((h) => normaliseName(h.term)));
  const publicName = ctx.surface.find((f) => f.key === 'case_name');
  if (publicName) for (const p of parsed(ctx, publicName.text).persons) names.add(normaliseName(p));
  return [...names].sort();
}

/* ------------------------------------------------------------------ rules */

const r = (def) => Object.freeze({ phase: 1, sticky: false, ai_instruction: null, severity_note: '', ...def });

const PATTERNS = {
  suppression: [
    'suppression\\s+orders?', 'non-?\\s?publication\\s+orders?', 'pseudonym\\s+orders?', 'not\\s+to\\s+be\\s+published',
    '(?:shall|should|may|must|is|are)\\s+not\\s+(?:to\\s+)?be\\s+(?:published|disclosed|reported|broadcast)',
    'prohibit(?:ing|s|ed)?\\s+(?:the\\s+)?publication', 'publication\\s+restrictions?(?!\\s*:)', 'restrictions?\\s+on\\s+publication',
    '(?:publication|disclosure)\\s+of\\s+[^.\\n]{0,100}?\\s(?:is|are|be)\\s+(?:prohibited|restricted|suppressed)',
    '(?:it\\s+is\\s+)?an\\s+offence\\s+to\\s+publish', 'confidentiality\\s+orders?', 'anonymity\\s+orders?', 'gag\\s+orders?',
    'restrain(?:s|ed|ing)?(?:\\s+[^.\\n]{0,60}?)?\\s+from\\s+(?:publishing|disclosing)', 'name,?\\s+address\\s+(?:or|and)\\s+photograph',
    'in\\s+camera', 'dalam\\s+kamera', 'secara\\s+tertutup', 'closed\\s+court', `${SECTION}37A[F-M]`, 'P(?:ar)?t\\.?\\s+VAA',
    'Court\\s+Suppression\\s+and\\s+Non-?\\s?publication\\s+Orders\\s+Act', 'Open\\s+Courts\\s+Act', 'Judicial\\s+Proceedings\\s+Reports\\s+Act',
    'restricted\\s+judgment', 'perintah\\s+(?:larangan|sekatan)\\s+(?:bersuara|penerbitan|penyiaran)', 'perintah\\s+gag',
    '(?:tidak\\s+boleh|dilarang)\\s+(?:di)?(?:terbit|siar|dedah)(?:kan)?', '(?:tidak\\s+boleh|dilarang)\\s+(?:menerbit|menyiar|mendedah)(?:kan)?',
  ],
  family_text: [
    'Family\\s+Law\\s+Act', `${SECTION}114[QR]`, 'Family\\s+Court\\s+Act\\s+1997', 'Adoption\\s+Act', 'adoption\\s+orders?',
    'application\\s+for\\s+(?:an\\s+)?adoption', 'Law\\s+Reform\\s+\\(Marriage\\s+and\\s+Divorce\\)\\s+Act', 'LRA\\s+1976',
    'Akta\\s+Membaharui\\s+Undang-?\\s?Undang\\s+\\(Perkahwinan\\s+dan\\s+Perceraian\\)', 'divorce\\s+petitions?', 'petisyen\\s+perceraian',
    'decree\\s+nisi', 'matrimonial\\s+(?:proceedings|assets|home)', 'ancillary\\s+relief', 'nafkah', 'hadhanah', 'Mahkamah\\s+Syariah',
    'Syariah\\s+Court', 'Islamic\\s+Family\\s+Law', 'Undang-?\\s?Undang\\s+Keluarga\\s+Islam', 'Guardianship\\s+of\\s+Infants\\s+Act',
    'Married\\s+Women\\s+and\\s+Children\\s+\\(Maintenance\\)\\s+Act', 'hak\\s+jagaan', 'penjagaan\\s+anak', 'harta\\s+sepencarian', 'fasakh',
    'talaq', 'iddah', "mut'?ah", 'custody\\s+of\\s+(?:the\\s+|a\\s+|his\\s+|her\\s+|their\\s+|both\\s+)?(?:\\w+\\s+)?(?:child|children|son|sons|daughter|daughters|minor|infant|kids?)',
    'parenting\\s+orders?', 'spousal\\s+maintenance', 'child\\s+support',
  ],
  child_court: [
    'Court\\s+for\\s+Children', 'Mahkamah\\s+Bagi\\s+Kanak-?\\s?Kanak', "Children'?s\\s+Court", 'Youth\\s+Court', 'Child\\s+Act\\s+2001',
    'Akta\\s+Kanak-?\\s?Kanak\\s+2001', 'Children\\s+and\\s+Young\\s+Persons', 'Children\\s+\\(Criminal\\s+Proceedings\\)\\s+Act',
    'Youth\\s+Justice\\s+Act', 'Children,\\s+Youth\\s+and\\s+Families\\s+Act', 'Child\\s+Protection\\s+Act',
    'care\\s+and\\s+protection\\s+(?:proceedings|orders?|applications?)',
  ],
  sexual: [
    'sexual(?:ly)?\\s+assault(?:s|ed|ing)?', 'sexual\\s+offen[cs]es?', 'sexual\\s+abuse', 'sexually\\s+abused',
    `${BM_PREFIX}(?:rogol|cabul)${BM_SUFFIX}`, 'indecent(?:ly)?\\s+(?:assault(?:s|ed)?|acts?|exposure|dealing|treatment)',
    'outrag(?:e|es|ed|ing)\\s+(?:(?:the|her|his|of|their)\\s+){0,2}modesty', 'molest(?:s|ed|ing|ation|er|ers)?', 'sumbang\\s+mahram',
    'incest(?:uous)?', 'child\\s+(?:abuse|exploitation)\\s+material', 'child\\s+pornography',
    'Sexual\\s+Offences\\s+against\\s+Children\\s+Act', 'Akta\\s+Kesalahan-?\\s?Kesalahan\\s+Seksual\\s+Terhadap\\s+Kanak-?\\s?Kanak',
    'Judicial\\s+Proceedings\\s+Reports\\s+Act', `${SECTION}578A`, 'Criminal\\s+Law\\s+\\(Sexual\\s+Offences\\)\\s+Act', '103ZZ[A-Z]*', '15YR',
    // Review F2: the words Malaysian and Australian judgments use for the offence itself.
    `${BM_PREFIX}liwat${BM_SUFFIX}`, '(?:ber|per|di|ter)?setubuh(?:an|i)?', 'menyetubuhi?', 'amang\\s+seksual', 'kesalahan(?:-kesalahan)?\\s+seksual',
    'serangan\\s+seksual', 'pornografi\\s+kanak-?\\s?kanak', 'pengantunan(?:\\s+kanak-?\\s?kanak)?',
    'sodom(?:y|ise[sd]?|ize[sd]?|ising|izing|ites?)', 'carnal\\s+(?:intercourse|knowledge|connection)',
    'sexual\\s+intercourse\\s+without\\s+(?:\\w+\\s+)?consent', 'sexual\\s+intercourse\\s+with\\s+(?:a\\s+)?(?:child|minor|young\\s+person|person\\s+under)',
    'sexual\\s+(?:touching|penetration|servitude)', 'sexual\\s+(?:activity|acts?)\\s+(?:with|of|on|upon|involving|towards?)',
    'persistent\\s+sexual\\s+abuse',
  ],
  /** Sexual harassment is not an offence that bars naming a complainant, but it is close enough for a lawyer to read. */
  sexual_harassment: ['sexual(?:ly)?\\s+harass(?:ment|ed|ing)?', 'gangguan\\s+seksual', 'mengganggu\\s+secara\\s+seksual'],
  criminal_mention: [
    'the\\s+accused', 'accused\\s+persons?', 'tertuduh', 'convicted\\s+of', 'sentenced\\s+to', 'orang\\s+kena\\s+tuduh', 'dituduh',
    'pertuduhan', 'disabitkan', 'sabitan', 'dijatuhi\\s+hukuman', 'hukuman\\s+penjara', `${BM_PREFIX}(?:culik|dera)${BM_SUFFIX}`,
  ],
  protected: [
    'protected\\s+witness(?:es)?', 'Witness\\s+Protection', 'saksi\\s+dilindungi', 'trafficking\\s+in\\s+persons', 'human\\s+trafficking',
    'Anti-?\\s?Trafficking', 'Anti-?\\s?pemerdagangan', 'pemerdagangan\\s+orang', 'Security\\s+Offences\\s+\\(Special\\s+Measures\\)', 'SOSMA',
    'Official\\s+Secrets\\s+Act', 'Akta\\s+Rahsia\\s+Rasmi',
  ],
  protected_au: ['protection\\s+visas?', 'Minister\\s+for\\s+Immigration', 'Migration\\s+Act\\s+1958', 'Immigration\\s+Assessment\\s+Authority'],
  migration_context: /\b(?:Migration\s+Act\s+1958|Minister\s+for\s+Immigration|protection\s+visas?|Department\s+of\s+Home\s+Affairs|Administrative\s+Review\s+Tribunal|Immigration\s+Assessment\s+Authority|migration)\b/i,
  tribunal: [
    'guardianship', 'Guardianship\\s+Division', 'mental\\s+health\\s+(?:tribunal|review|act)', 'involuntary\\s+patients?', 'coroners?',
    'inquests?', 'domestic\\s+violence', 'keganasan\\s+rumah\\s+tangga', '(?:apprehended|personal)\\s+violence\\s+orders?', 'AVOs?',
    'intervention\\s+orders?', 'protection\\s+orders?', 'family\\s+violence', 'Anti-?\\s?Sexual\\s+Harassment\\s+Tribunal',
    'Tribunal\\s+for\\s+Anti-?\\s?Sexual\\s+Harassment', 'Tribunal\\s+Anti\\s+Gangguan\\s+Seksual',
  ],
  suicide: ['suicides?', 'suicidal', 'self-?\\s?inflicted', 'bunuh\\s+diri', 'membunuh\\s+diri'],
  restricted_acts: /\b(?:Domestic\s+and\s+Family\s+Violence\s+Protection\s+Act\s+2012|Family\s+Violence\s+Protection\s+Act\s+2008|Crimes\s+\(Domestic\s+and\s+Personal\s+Violence\)\s+Act\s+2007)\b/gi,
  appeal: [
    'notice\\s+of\\s+appeal\\s+(?:has\\s+been|was|had\\s+been|is)\\s+(?:filed|lodged)', 'filed\\s+a\\s+notice\\s+of\\s+appeal',
    '(?:has|have|had)\\s+(?:filed|lodged)\\s+(?:an|a\\s+notice\\s+of)\\s+appeal', 'appeal\\s+is\\s+pending', 'pending\\s+appeal',
    'pending\\s+the\\s+(?:outcome\\s+of\\s+the\\s+)?appeal', 'stay\\s+of\\s+execution\\s+pending', 'rayuan\\s+(?:belum|masih)',
    'leave\\s+to\\s+appeal\\s+(?:(?:is|was|has\\s+been|had\\s+been)\\s+)?granted', 'granted\\s+leave\\s+to\\s+appeal',
    '(?:being\\s+)?(?:dissatisfied|aggrieved)\\s+(?:with|by)\\s+(?:my|the|this)\\s+(?:decision|judgment)', 'appealed\\s+(?:to|against)',
    'special\\s+leave\\s+(?:application|to\\s+appeal)', '(?:telah\\s+)?memfailkan\\s+(?:notis\\s+)?rayuan',
    'tidak\\s+berpuas\\s+hati\\s+dengan\\s+keputusan', 'Notis\\s+Rayuan\\s+bertarikh',
  ],
  interlocutory: [
    'interim\\s+injunctions?', 'interlocutory', 'ex\\s+parte', 'pending\\s+(?:the\\s+)?(?:trial|hearing|determination)',
    'the\\s+trial\\s+(?:continues|will\\s+resume|is\\s+continuing)',
  ],
  pseudonym_text: ['\\(a\\s+pseudonym\\)', 'pseudonyms?', '\\[name\\s+redacted\\]', '\\[redacted\\]'],
  contempt: ['contempt\\s+of\\s+court', 'scandalis(?:e|es|ed|ing)\\s+the\\s+(?:court|judiciary)', 'committal', 'menghina\\s+mahkamah'],
  defamation: ['defamation', 'defamatory', `${BM_PREFIX}fitnah${BM_SUFFIX}`, 'libel(?:s|led|lous|ous)?', 'slander(?:s|ed|ous)?'],
  guilt: ['guilty', 'fraudsters?', 'scammers?', 'cheat(?:s|ed|er|ers|ing)?', 'liars?', 'criminals?', 'crooks?', 'penipu(?:an)?'],
  sensitive: [
    'Yang\\s+di-?\\s?Pertuan\\s+Agong', 'Agong', 'Sultan', 'Raja-?\\s?Raja', 'Duli\\s+Yang\\s+Maha\\s+Mulia', 'DYMM', 'Tuanku', 'Baginda',
    `${BM_PREFIX}derhaka${BM_SUFFIX}`, 'Sedition\\s+Act', 'Akta\\s+Hasutan', `${BM_PREFIX}hasut${BM_SUFFIX}`, 'apostasy', 'murtad',
    'conversion\\s+to\\s+Islam', 'Islam', 'Allah', 'fatwa', 'Malay\\s+rights', `${SECTION}298A`,
  ],
};

/** Institution and place words that make a following royal or religious word part of a name (A35). */
const PLACE_BEFORE =
  /(?:^|[^\p{L}])(?:Jalan|Jln|Bank|Hospital|Universiti|University|Kolej|College|Sekolah|School|Masjid|Majlis\s+Agama|Jabatan\s+Agama|Lapangan\s+Terbang|Airport|Persiaran|Lebuhraya|Lebuh|Lorong|Taman|Bandar|Institut|Institute|Muzium|Stadium|Kompleks|Menara|Wisma|Pusat|Kampung|Kg|Hotel|Pelabuhan|Port|Yayasan|Kolej|Politeknik|Akademi|Darul|Pejabat|Istana|Balai|Dewan)(?:\s+[A-Z][\p{L}'-]*|\s+(?:di|dan|&|of|al))*\s*$/u;

export const RULES = Object.freeze([
  r({
    id: 'GATE_ERROR',
    editions: ['*'],
    stages: ALL_STAGES,
    scope: ['meta', 'text', 'draft'],
    severity: 'block',
    flag_type: 'other',
    sticky: true,
    phase: 0,
    description: 'A rule could not run. The item is held until the gate runs cleanly (fail closed).',
    message: 'Rule <id> could not run: <error>',
    ai_instruction: 'Do not draft from this judgment until the legal gate has run without errors.',
    basis: `Design principle 1: the gate fails closed when it cannot check something, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Engine design', provision: 'Principle 1 (fail closed)', note: 'An error holds the item.', confidence: CONFIRM }],
    patterns: {},
    check: () => [],
  }),

  r({
    id: 'NO_TEXT',
    editions: ['*'],
    stages: ['candidate'],
    scope: ['text'],
    severity: 'block',
    flag_type: 'other',
    sticky: true,
    description: 'The gate has not read the full judgment: under 2,000 characters, none kept, or the read limit was hit.',
    message: 'No full judgment text, so the gate has not read the judgment. Paste the judgment, or a lawyer confirms.',
    ai_instruction: 'Do not draft from this judgment: the gate has not read its full text.',
    basis: `The gate can only clear text it has read; anything unread is held (design principle 1), ${CONFIRM}`,
    basis_detail: [{ instrument: 'Engine design', provision: 'DECISIONS 2 (no text)', note: 'Only full text of 2,000 or more characters avoids this rule.', confidence: CONFIRM }],
    patterns: { min_length: [/2000/] },
    check(ctx) {
      const status = ctx.textStatus;
      const short = ctx.text.length < 2000;
      if (status === 'full' && !short) return [];
      const why =
        status === 'truncated'
          ? 'The judgment is longer than the read limit, so the gate did not read all of it.'
          : status !== 'full' || !ctx.text
            ? 'No judgment text was kept.'
            : `The judgment text is ${ctx.text.length} characters, under 2,000.`;
      return [{ message: `${why} ${this.message}`, evidence: clip(ctx.text, 200), keyParts: [status, short ? 'short' : 'long'] }];
    },
  }),

  r({
    id: 'SOURCE',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['meta'],
    severity: 'block',
    flag_type: 'source_permission',
    sticky: true,
    description: 'The judgment came from a source whose permission is not recorded, refused, or wrong for how it was collected.',
    message: 'The permission for this source is not recorded, or does not allow this use.',
    ai_instruction: 'Do not draft from this judgment until its source permission is recorded.',
    basis: `Copyright in the published judgment page and the source's terms of use; permission is recorded per source, ${CONFIRM}`,
    basis_detail: [
      { instrument: 'Copyright Act 1987 (MY); Copyright Act 1968 (Cth)', provision: 'Reproduction of the source page', note: 'Use follows the permission recorded for the source.', confidence: CONFIRM },
    ],
    patterns: {},
    check(ctx) {
      const linked = ctx.candidate || ctx.article?.candidate_id;
      if (!linked) return [];
      const src = ctx.source;
      if (!src) return [{ message: 'No source is recorded for this judgment.', evidence: '', keyParts: ['no_source'] }];
      const permission = String(src.permission ?? 'not_recorded');
      const automatic = src.kind === 'rss' || src.kind === 'atom' || src.origin === 'feed';
      const problems = [];
      if (permission !== 'auto_allowed' && permission !== 'person_only') problems.push(`The permission is "${permission}".`);
      else if (automatic && permission !== 'auto_allowed') problems.push('The judgment was collected automatically, but the source allows a person only.');
      const link = ctx.candidate?.link_problem;
      if (link) problems.push(`The link is not on the source's own site: ${clip(link, 120)}.`);
      if (!problems.length) return [];
      return [
        {
          message: `${problems.join(' ')} ${this.message}`,
          evidence: clip(`${src.name ?? src.key ?? ''} ${src.url ?? ''}`, 200),
          keyParts: [src.key ?? src.id ?? '', permission, automatic ? 'auto' : 'manual', link ? 'link' : ''],
        },
      ];
    },
  }),

  r({
    id: 'REGISTER',
    editions: ['*'],
    stages: ALL_STAGES,
    scope: ['meta', 'text', 'draft'],
    severity: 'block',
    severity_note: 'block for a citation, file number or whole term; lawyer when only one word of 4 or more letters of a term matches',
    flag_type: 'register_match',
    sticky: true,
    description: 'Matches an active entry in the suppression and restrictions register.',
    message: 'Matches a restriction recorded on <received_at>: <first 120 characters of the order>',
    ai_instruction: 'Leave out everything a recorded restriction covers.',
    basis: `Orders recorded in the restrictions register; publishing in breach of a court order may be contempt of court, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Court orders and contempt of court', provision: 'Each register entry', note: 'The order itself sets what may not be published.', confidence: CONFIRM }],
    patterns: {},
    check(ctx) {
      const out = [];
      const nowMs = ctx.now ? ctx.now.getTime() : null;
      for (const res of ctx.restrictions) {
        if (!res || res.removed_at || res.removed === true || res.removed === 1 || res.active === false || res.active === 0) continue;
        const ed = String(res.edition ?? '').toUpperCase();
        // A judgment's edition is a label an editor picks, not where the court sits: at the candidate stage an
        // entry of any edition holds it (review F13). Written articles keep to their own edition's entries.
        if (ctx.stage !== 'candidate' && ed && ed !== '*' && ctx.edition && ed !== ctx.edition) continue;
        const exp = parseDate(res.expires_at);
        if (exp && nowMs !== null && exp.getTime() <= nowMs) continue;
        const own = res.candidate_id !== null && res.candidate_id !== undefined && res.candidate_id !== '' &&
          (String(res.candidate_id) === String(ctx.candidate?.id ?? '') || String(res.candidate_id) === String(ctx.article?.candidate_id ?? ''));
        // A release entry is the lawyer's own note of what may not be published about this candidate (DECISIONS 5):
        // it checks what is written from the judgment, not the judgment itself.
        if (own && ctx.stage === 'candidate') continue;
        const terms = asList(res.terms);
        const version = hashKey(res.order_text ?? '', JSON.stringify(terms), res.expires_at ?? '');
        // Each restriction has its own cap of 10 findings, so a new one is never crowded out by an older one (review F17).
        const capGroup = `restriction:${res.id}`;
        const date = res.received_at || res.created_at || 'an unknown date';
        const base = `Matches a restriction recorded on ${date}: ${clip(res.order_text ?? '', 120)}`;
        const ai = res.order_text ? `Leave out everything this restriction covers: "${clip(res.order_text, 200)}"` : `Do not publish: ${clip(terms.join('; '), 200)}`;
        const haystacks = own ? ctx.surface.map((f) => ({ ...f, kind: 'surface' })) : ctx.registerBodies;

        // Citation and file numbers, matched exactly after normalising (A26).
        if (!own) {
          for (const ref of asList(String(res.case_ref ?? '').replace(/;/g, '\n'))) {
            const norm = normaliseFileNumber(ref);
            if (!norm || !/\d/.test(norm)) continue;
            const refs = [ctx.meta.citation, ...ctx.meta.file_numbers, ctx.candidate?.citation, ...ctx.surface.filter((f) => f.key === 'case_ref').map((f) => f.text)];
            let hit = refs.find((x) => x && normaliseFileNumber(x) === norm);
            let evidence = hit ? clip(hit) : '';
            if (!hit && norm.replace(/#/g, '').length >= 6) {
              const rx = refRegex(ref);
              for (const b of haystacks) {
                rx.lastIndex = 0;
                const m = rx.exec(b.text);
                if (m) {
                  hit = m[0];
                  evidence = snippet(b.text, m.index, m[0].length);
                  break;
                }
              }
            }
            if (hit) out.push({ message: `${base}. The case reference matches.`, evidence, keyParts: [res.id, version, `ref:${norm}`], sortKey: `${res.id}|ref:${norm}`, ai_instruction: ai, capGroup });
          }
        }

        // Terms: a whole term blocks; part of one is for a lawyer.
        const publicBodies = haystacks.filter((b) => b.kind === 'surface' || b.kind === 'library');
        const partFinding = (tok, body, evidence) => ({
          severity: 'lawyer',
          message: `${base}. Part of a restricted name matches: ${tok}. A lawyer checks whether it is the same person.${where(body)}`,
          evidence,
          keyParts: [res.id, version, `token:${tok}`],
          sortKey: `${res.id}|token:${tok}`,
          ai_instruction: ai,
          field: body.kind === 'surface' ? body.key : undefined,
          capGroup,
        });
        for (const term of terms) {
          const full = searchName(term, haystacks);
          if (full) {
            out.push({ message: `${base}. Restricted term: ${clip(term, 60)}.${where(full.body)}`, evidence: full.evidence, keyParts: [res.id, version, normaliseName(term)], sortKey: `${res.id}|${normaliseName(term)}`, ai_instruction: ai, field: full.body.kind === 'surface' ? full.body.key : undefined, capGroup });
            continue;
          }
          // A26: each word of 4 or more letters, wherever it appears (the judgment too), when the term has two or more.
          const toks = [...new Set(nameTokens(term))].filter((t) => /^\p{L}{4,}$/u.test(t) && !NAME_STOP.has(t));
          if (toks.length >= 2) {
            for (const tok of toks) {
              const part = searchName(tok, haystacks);
              if (part) out.push(partFinding(tok, part.body, part.evidence));
            }
          }
          // Review F6: in what we publish, also two words of the name together and each shorter name word, read as a name.
          for (const p of publicNameParts(term, publicBodies, ctx)) out.push(partFinding(p.part, p.body, p.evidence));
        }
      }
      return out;
    },
  }),

  r({
    id: 'SUPPRESSION',
    editions: ['*'],
    stages: ['candidate', 'article', 'social'],
    scope: ['meta', 'text', 'draft'],
    severity: 'block',
    flag_type: 'suppression_order',
    sticky: true,
    description: 'The judgment or draft mentions a suppression, non-publication or similar order, or a closed hearing.',
    message: 'The judgment may be subject to a suppression or non-publication order. A lawyer reads the order before anything is published.',
    ai_instruction: 'Leave out everything the order covers.',
    basis:
      `AU: Court Suppression and Non-publication Orders Act 2010 (NSW), Open Courts Act 2013 (Vic), Federal Court of Australia Act 1976 (Cth) Pt VAA; MY: orders under the court's inherent jurisdiction; breach may be contempt of court, ${CONFIRM}`,
    basis_detail: [
      { instrument: 'Court Suppression and Non-publication Orders Act 2010 (NSW)', provision: 'ss 7, 8, 16', note: 'Breach of an order is an offence.', confidence: CONFIRM },
      { instrument: 'Open Courts Act 2013 (Vic)', provision: 'Pt 3, s 23', note: 'Suppression orders and offences.', confidence: CONFIRM },
      { instrument: 'Federal Court of Australia Act 1976 (Cth)', provision: 'Pt VAA, ss 37AF to 37AL', note: 'Suppression and non-publication orders.', confidence: CONFIRM },
      { instrument: 'Courts of Judicature Act 1964 (MY); Rules of Court 2012', provision: 'Inherent jurisdiction; hearings in camera', note: 'Orders restricting publication.', confidence: CONFIRM },
    ],
    patterns: {
      phrases: [one(`\\b(?:${PATTERNS.suppression.join('|')})(?![\\w-])`)],
      subject_to: [/\bThis\s+judgment\s+is\s+subject\s+to\b[^\n]{0,80}?\b(?:order|restriction|suppression|non-?\s?publication|37AF)/gi],
      restricted_line: [/^[ \t]*restricted[ \t]*\.?[ \t]*$/gim],
      header: [/(?:^|\n)[ \t]*Publication\s+restrictions?[ \t]*:[ \t]*([^\n]*)/gi],
    },
    check(ctx) {
      const hits = scan(ctx, [...this.patterns.phrases, ...this.patterns.subject_to, ...this.patterns.restricted_line]);
      const out = textFindings(hits, this, { ai: (h) => `Leave out everything the order covers: "${sentenceAround(h.body.text, h.index, h.length)}"` });
      const nil = /^(?:nil|none|no|not\s+applicable|n\/a|none\s+shown|no\s+restrictions?|not\s+restricted)\.?$/i;
      for (const body of ctx.bodies) {
        const rx = this.patterns.header[0];
        rx.lastIndex = 0;
        for (const m of body.text.matchAll(rx)) {
          let value = m[1].trim();
          if (!value) {
            const rest = body.text.slice(m.index + m[0].length).replace(/^\n+/, '');
            const next = rest.split('\n')[0].trim();
            value = /:\s*$/.test(next) || /^[A-Z][A-Za-z ()]{2,40}:/.test(next) ? '' : next;
          }
          if (nil.test(value)) continue;
          const v = value || '(empty)';
          out.push({
            message: `The judgment header lists a publication restriction: ${clip(v, 120)}.${where(body)}`,
            evidence: snippet(body.text, m.index, m[0].length),
            keyParts: [`header:${keyText(v)}`],
            sortKey: `header:${keyText(v)}`,
            ai_instruction: `Leave out everything the order covers: "${clip(v, 200)}"`,
          });
        }
      }
      const notice = String(ctx.meta.restriction_notice ?? '').trim();
      if (notice && !nil.test(notice)) {
        out.push({
          message: `A publication restriction was entered at intake: ${clip(notice, 120)}.`,
          evidence: clip(notice),
          keyParts: [`notice:${keyText(notice)}`],
          sortKey: `notice:${keyText(notice)}`,
          ai_instruction: `Leave out everything the order covers: "${clip(notice, 200)}"`,
        });
      }
      return out;
    },
  }),

  r({
    id: 'FAMILY',
    editions: ['*'],
    stages: ['candidate', 'article', 'library'],
    scope: ['meta', 'text', 'draft'],
    severity: 'block',
    severity_note: 'block; lawyer for an Australian family-style case name "X & Y" with no "v"',
    flag_type: 'family_matter',
    sticky: true,
    description: 'Family, matrimonial, adoption or Syariah family proceedings.',
    message: 'Family or matrimonial proceedings. Publishing anything that identifies a party, child or witness may be an offence.',
    ai_instruction: 'Name no party, child or relative; no suburb, school or employer.',
    basis: `AU: Family Law Act 1975 (Cth) s 114Q; Family Court Act 1997 (WA) s 243; adoption Acts; MY: Law Reform (Marriage and Divorce) Act 1976 and Islamic family law enactments (no express publication bar was found in the research; many applications are heard in chambers), ${CONFIRM}`,
    basis_detail: [
      { instrument: 'Family Law Act 1975 (Cth)', provision: 's 114Q (formerly s 121)', note: 'Offence to publish an account that identifies a party, witness or associated person.', confidence: CONFIRM },
      { instrument: 'Family Court Act 1997 (WA)', provision: 's 243', note: 'Restriction on publication.', confidence: CONFIRM },
      { instrument: 'Law Reform (Marriage and Divorce) Act 1976 (MY)', provision: 'No express publication bar found', note: 'Many applications are heard in chambers. Held as house policy until a lawyer advises.', confidence: CONFIRM },
    ],
    patterns: {
      text: [one(`\\b(?:${PATTERNS.family_text.join('|')})\\b`)],
      s121: [one(`\\b${SECTION}121\\b`)],
      care_and_control: [/\bcare\s+and\s+control\b/gi],
      codes: [/^(?:FEDCFAMC1A|FEDCFAMC1F|FEDCFAMC2F|FAMCA|FAMCAFC|FCWA|FCWAM|FMCAFAM)$/],
    },
    check(ctx) {
      const out = [];
      for (const code of ctx.codes) {
        if (this.patterns.codes[0].test(code)) out.push({ message: `The court code ${code} is a family court.`, evidence: clip(ctx.meta.citation || ctx.meta.court_code), keyParts: [`code:${code}`], sortKey: `code:${code}` });
      }
      const flaText = /\bFamily\s+Law\s+Act\b/i.test(ctx.contextText);
      if (flaText && [...ctx.codes].some((c) => c === 'FCCA' || c === 'FMCA')) out.push({ message: 'A Federal Circuit Court matter under the Family Law Act.', evidence: clip(ctx.meta.citation), keyParts: ['code:fcca_family'], sortKey: 'code:fcca_family' });
      const court = ctx.meta.court;
      if (court) {
        const fcfc = /Federal\s+Circuit\s+and\s+Family\s+Court/i.test(court);
        if ((fcfc && /Division\s+1|\(Family\s+Law\)/i.test(court)) || (!fcfc && /\bFamily\s+Court\b/i.test(court))) {
          out.push({ message: `The court is a family court: ${clip(court, 120)}.`, evidence: clip(court), keyParts: [`court:${keyText(court)}`], sortKey: `court:${keyText(court)}` });
        }
      }
      const hits = scan(ctx, [
        ...this.patterns.text,
        { rx: this.patterns.s121[0], accept: () => flaText },
        { rx: this.patterns.care_and_control[0], accept: (m, b) => /\b(?:child|children|son|daughter|minor|infant|anak)\b/i.test(b.text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60)) },
      ]);
      out.push(...textFindings(hits, this));
      for (const cn of caseNames(ctx)) {
        if (parsed(ctx, cn.text).family_form) {
          out.push({ severity: 'lawyer', message: `The case name "${clip(cn.text, 80)}" has the form of a family case (two names joined by "&", no "v").`, evidence: clip(cn.text), keyParts: [`name:${keyText(cn.text)}`], sortKey: `name:${keyText(cn.text)}` });
        }
      }
      return out;
    },
  }),

  r({
    id: 'CHILD_COURT',
    editions: ['*'],
    stages: ['candidate', 'article', 'library'],
    scope: ['meta', 'text', 'draft'],
    severity: 'block',
    flag_type: 'child',
    sticky: true,
    description: "A children's court, youth justice or child protection matter.",
    message: "A children's court, youth justice or child protection matter. Identifying a child may be an offence.",
    ai_instruction: 'Name no party, child or relative; no suburb, school or employer.',
    basis: `MY: Child Act 2001 s 15; AU: Children and Young Persons (Care and Protection) Act 1998 (NSW) s 105, Children (Criminal Proceedings) Act 1987 (NSW) s 15A, Children, Youth and Families Act 2005 (Vic) s 534, Youth Justice Act 1992 (Qld), ${CONFIRM}`,
    basis_detail: [
      { instrument: 'Child Act 2001 (MY)', provision: 's 15', note: 'Restriction on media reporting and publication.', confidence: CONFIRM },
      { instrument: 'Children and Young Persons (Care and Protection) Act 1998 (NSW)', provision: 's 105', note: 'Publication of names and identifying information prohibited.', confidence: CONFIRM },
      { instrument: 'Children, Youth and Families Act 2005 (Vic)', provision: 's 534', note: "Restrictions on publication of Children's Court proceedings.", confidence: CONFIRM },
    ],
    patterns: {
      text: [one(`\\b(?:${PATTERNS.child_court.join('|')})(?![\\w-])`)],
      codes: [/^(?:NSWCHC|QCHC|QCHCM|SAYC|VCHC|WACHC|TASCHC|ACTCHC|NTYJC)$/],
      case_names: [/^(?:Re|In\s+re|In\s+the\s+matter\s+of)\s+(?:a|an)\s+(?:child|minor|infant)\b/i],
    },
    check(ctx) {
      const out = [];
      for (const code of ctx.codes) if (this.patterns.codes[0].test(code)) out.push({ message: `The court code ${code} is a children's or youth court.`, evidence: clip(ctx.meta.citation || ctx.meta.court_code), keyParts: [`code:${code}`], sortKey: `code:${code}` });
      if (/\b(?:Children'?s\s+Court|Youth\s+Court|Court\s+for\s+Children|Mahkamah\s+Bagi\s+Kanak)/i.test(ctx.meta.court)) {
        out.push({ message: `The court is a children's court: ${clip(ctx.meta.court, 120)}.`, evidence: clip(ctx.meta.court), keyParts: [`court:${keyText(ctx.meta.court)}`], sortKey: `court:${keyText(ctx.meta.court)}` });
      }
      for (const cn of caseNames(ctx)) {
        if (this.patterns.case_names[0].test(cn.text)) out.push({ message: `The case name shows a child: "${clip(cn.text, 80)}".`, evidence: clip(cn.text), keyParts: [`name:${keyText(cn.text)}`], sortKey: `name:${keyText(cn.text)}` });
      }
      out.push(...textFindings(scan(ctx, this.patterns.text), this));
      return out;
    },
  }),

  r({
    id: 'CHILD_MENTION',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['meta', 'text', 'draft'],
    severity: 'redact',
    severity_note: 'redact with a sign that a minor is involved, or when any other child, family or sexual finding is above warn; a bare "the child" or "the children" alone is warn',
    flag_type: 'child',
    sticky: true,
    phase: 2,
    description: 'A child or a minor is mentioned.',
    message: 'A child may be involved. Nothing may identify the child, their school, home area or relatives.',
    ai_instruction: 'Do not name or identify any child, their school, home area or relatives.',
    basis: `MY: Child Act 2001 s 15; AU: state and territory child publication restrictions, and the general law on identifying children, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Child Act 2001 (MY); state and territory Acts (AU)', provision: 'Publication restrictions', note: 'Identification of children.', confidence: CONFIRM }],
    patterns: {
      bare: [/\b(?:the|a)\s+child\b/gi, /\bthe\s+children\b/gi],
      minor_person: [
        /\b(?:a|the|as\s+a|was\s+a|is\s+a|then\s+a|still\s+a)\s+minor\b(?=\s*(?:[,.;:)]|$|\s+(?:who|was|is|aged|at|and|child|son|daughter|under|by|in|when|had|has|being|then|plaintiff|defendant|applicant|respondent|victim|complainant)\b))/gi,
        /\bminors\b/gi,
        /\binfants?\b(?!\s+(?:formula|food|milk|products?|seats?))/gi,
        /\bjuveniles?\b(?!\s+(?:fish|stock|plants?|trees?|salmon))/gi,
      ],
      ages: [/\b(?:aged|age\s+of|ages\s+of|age)\s+(\d{1,2})\b/gi, /\b(\d{1,2})[- ]years?[- ]old\b/gi, /\b(?:berumur|berusia|umur)\s+(\d{1,2})\s+tahun\b/gi],
      born: [/\bborn\s+(?:on\s+|in\s+)?(?:\d{1,2}\s+[A-Za-z]+\s+|[A-Za-z]+\s+)?((?:19|20)\d{2})\b/gi],
      school: [
        /\b(?:student|pupil)s?\s+(?:at|of|from)\s+(?:a|the)?\s*(?:[A-Z][\w'-]*\s+){0,5}(?:primary\s+|secondary\s+|high\s+|grammar\s+|public\s+|private\s+|international\s+|boarding\s+)?school\b/gi,
        /\b(?:primary|secondary)\s+school\s+(?:student|pupil|child|children|boy|girl)s?\b/gi,
        /\bschool(?:boy|girl|child|children|kid)s?\b/gi,
        /\b(?:year|grade)\s+(?:[1-9]|1[0-2])\s+(?:student|pupil|class)/gi,
        /\b(?:in|attending|attended|enrolled\s+in|repeating)\s+(?:year|grade)\s+(?:[1-9]|1[0-2])\b/gi,
        /\bTingkatan\s+(?:[1-6]|satu|dua|tiga|empat|lima|enam)\b/gi,
        /\bDarjah\s+(?:[1-6]|satu|dua|tiga|empat|lima|enam)\b/gi,
        /\bsekolah\s+(?:rendah|menengah)\b/gi,
        /\btadika\b/gi,
        /\bmurid\b/gi,
        /\bpupils?\b(?!\s+(?:master|in\s+chambers|barrister|solicitor))/gi,
      ],
      malay: [/\bkanak-?\s?kanak\b/gi, /\bbudak(?:-budak)?\b/gi],
      custody: [/\bcustody\s+of\s+(?:the\s+|a\s+|his\s+|her\s+|their\s+|both\s+|two\s+|three\s+)?(?:\w+\s+)?(?:child|children|son|sons|daughter|daughters|minor|infant|kids?)\b/gi, /\bhak\s+jagaan\b/gi, /\bpenjagaan\s+anak\b/gi],
      institutions: [/\bPelindung\b/g, /\btempat\s+selamat\b/gi, /\bplace\s+of\s+safety\b/gi, /\bSekolah\s+Henry\s+Gurney\b/gi],
      case_name_child: [
        /\((?:a\s+|an\s+)?(?:minor|child|infant)\b/gi,
        /\ban\s+infant\b/gi,
        /\bby\s+(?:his|her|their)\s+(?:\w+\s+(?:and\s+)?)?(?:tutor|litigation\s+guardian|next\s+friend)\b/gi,
        /\b(?:seorang\s+)?kanak-?\s?kanak\b/gi,
        /\bsahabat\s+wakil\b/gi,
      ],
    },
    check(ctx) {
      const P = this.patterns;
      const decided = parseDate(ctx.meta.decision_date) || ctx.now;
      const refYear = decided ? decided.getUTCFullYear() : null;
      const under18 = (m) => Number(m[1]) < 18;
      const isCaseName = (b) => b.key === 'case_name';
      const hits = scan(ctx, [
        ...P.bare,
        ...P.minor_person.map((rx) => ({ rx, minor: true })),
        ...P.ages.map((rx) => ({ rx, minor: true, accept: under18 })),
        ...P.born.map((rx) => ({ rx, minor: true, accept: (m) => refYear === null || refYear - Number(m[1]) < 18 })),
        ...P.school.map((rx) => ({ rx, minor: true })),
        ...P.malay.map((rx) => ({ rx, minor: true })),
        ...P.custody.map((rx) => ({ rx, minor: true })),
        ...P.institutions.map((rx) => ({ rx, minor: true })),
        ...P.case_name_child.map((rx) => ({ rx, minor: true, bodies: isCaseName })),
      ]);
      if (!hits.length) return [];
      const others = priorAny(
        ctx,
        (f) => f.rule_id !== 'CHILD_MENTION' && ['child', 'family_matter', 'sexual_offence'].includes(f.flag_type) && severityRank(f.severity) > SEVERITY_RANK.warn,
      );
      const escalate = others || hits.some((h) => h.minor);
      return textFindings(
        hits.map((h) => ({ ...h, severity: escalate ? 'redact' : 'warn' })),
        this,
        { message: (h) => (h.minor ? 'A minor may be involved. Nothing may identify the child, their school, home area or relatives.' : this.message) },
      );
    },
  }),

  r({
    id: 'SEXUAL',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['meta', 'text', 'draft'],
    severity: 'block',
    flag_type: 'sexual_offence',
    sticky: true,
    description: 'A sexual offence. The complainant may never be identified.',
    message: 'A sexual offence may be involved. Publishing anything that identifies the complainant is an offence.',
    ai_instruction: 'Never name or identify the complainant or any alleged victim, or give their relationship to anyone, age, school, workplace or home area.',
    basis:
      `MY: Child Act 2001 s 15 for children; no provision protecting adult complainants was found in the research, so this is held as house policy; AU: Crimes Act 1900 (NSW) s 578A, Judicial Proceedings Reports Act 1958 (Vic) s 4, Evidence Act 1977 (Qld) s 103ZZN (the Criminal Law (Sexual Offences) Act 1978 (Qld) was repealed in 2025), Evidence Act 1906 (WA) s 36C, Crimes Act 1914 (Cth) s 15YR, ${CONFIRM}`,
    basis_detail: [
      { instrument: 'Child Act 2001 (MY)', provision: 's 15', note: 'Children only. No Malaysian provision protecting adult complainants was found: house policy until a lawyer advises.', confidence: CONFIRM },
      { instrument: 'Evidence Act 1977 (Qld)', provision: 's 103ZZN', note: 'Identity of complainants; replaced the repealed Criminal Law (Sexual Offences) Act 1978.', confidence: CONFIRM },
      { instrument: 'Crimes Act 1900 (NSW)', provision: 's 578A', note: 'Prohibition on publishing the identity of a complainant.', confidence: CONFIRM },
      { instrument: 'Judicial Proceedings Reports Act 1958 (Vic)', provision: 's 4', note: 'Identification of victims of sexual offences.', confidence: CONFIRM },
      { instrument: 'Crimes Act 1914 (Cth)', provision: 's 15YR', note: 'Publication of identifying information about vulnerable persons.', confidence: CONFIRM },
    ],
    patterns: {
      text: [one(`\\b(?:${PATTERNS.sexual.join('|')})\\b`)],
      rape: [/\brap(?:e|ed|es|ing|ist|ists)\b/gi],
      grooming: [/\bgroom(?:ing|ed)\b/gi],
      penal_sections: [one(`\\b${SECTION}(?:354|375|376|377[A-E]?)\\b`)],
      wa_36c: [one(`\\b${SECTION}36C\\b`)],
      harassment: [one(`\\b(?:${PATTERNS.sexual_harassment.join('|')})\\b`)],
    },
    check(ctx) {
      const P = this.patterns;
      const penal = /\b(?:Penal\s+Code|Kanun\s+Keseksaan)\b/i.test(ctx.contextText);
      const waEvidence = /\bEvidence\s+Act\s+1906\b/i.test(ctx.contextText);
      const hits = scan(ctx, [
        ...P.text,
        { rx: P.rape[0], accept: (m, b) => !/\boilseed\s*$/i.test(b.text.slice(Math.max(0, m.index - 10), m.index)) },
        { rx: P.grooming[0], accept: (m, b) => /\b(?:child|children|minor|minors|sexual|online|offen[cs]es?)\b/i.test(b.text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40)) },
        { rx: P.penal_sections[0], accept: () => penal },
        { rx: P.wa_36c[0], accept: () => waEvidence },
        { rx: P.harassment[0], severity: 'lawyer', tag: 'harassment' },
      ]);
      return textFindings(hits, this, {
        message: (h) =>
          h.tag === 'harassment' && h.severity === 'lawyer'
            ? 'Sexual harassment is alleged. A lawyer checks whether anything may identify the complainant.'
            : this.message,
      });
    },
  }),

  r({
    id: 'CRIMINAL',
    editions: ['*'],
    stages: ['candidate', 'article', 'library'],
    scope: ['meta'],
    severity: 'block',
    flag_type: 'criminal_matter',
    sticky: true,
    description: 'A criminal case, by its case name, court code, court name or practice area.',
    message: 'A criminal case. These are left out unless a lawyer releases them.',
    ai_instruction: 'Do not say anyone is guilty unless a court has convicted them, and do not name a complainant, victim or witness.',
    basis: `Contempt of court (sub judice) and the risk of identifying complainants and witnesses; criminal cases are outside the publication's scope unless a lawyer releases them, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Contempt of court (general law, AU and MY); Federal Constitution Art 126 and Courts of Judicature Act 1964 s 13 (MY)', provision: 'Sub judice', note: 'Reporting pending criminal proceedings. The research found no Malaysian contempt statute.', confidence: CONFIRM }],
    patterns: {
      starts: [
        /^(?:The\s+)?(?:Public\s+Prosecutor|PP|Pendakwa\s+Raya)\s+(?:v|vs|lwn|lawan)\.?\s/i,
        /^(?:R|Regina|Rex|The\s+King|The\s+Queen)\s+(?:v|vs)\.?\s/i,
        /^C?DPP(?:\s*\((?:Cth|Vic|NSW|Qld|SA|WA|Tas|NT|ACT)\))?\s+v\.?\s/i,
        /^(?:Commonwealth\s+)?Director\s+of\s+Public\s+Prosecutions(?:\s*\([A-Za-z]+\))?\s+v\.?\s/i,
        /^(?:The\s+)?State\s+of\s+(?:Western\s+Australia|Tasmania)\s+v\.?\s/i,
        /^Tasmania\s+v\.?\s/i,
        /^Police\s+v\.?\s/i,
        /\bPendakwa\s+Syarie\b/i,
      ],
      ends: [
        /\s(?:v|vs|lwn|lawan)\.?\s+(?:The\s+)?(?:King|Queen|R|Regina|Public\s+Prosecutor|PP|Pendakwa\s+Raya|Police)$/i,
        /\sv\.?\s+(?:The\s+)?State\s+of\s+(?:Western\s+Australia|Tasmania)$/i,
        /\sv\.?\s+C?DPP(?:\s*\((?:Cth|Vic|NSW|Qld|SA|WA|Tas|NT|ACT)\))?$/i,
        /\sv\.?\s+(?:Commonwealth\s+)?Director\s+of\s+Public\s+Prosecutions(?:\s*\([A-Za-z]+\))?$/i,
      ],
      codes: [/^NSWCCA$/],
      practice_area: [/Federal\s+Crime\s+and\s+Related\s+Proceedings/i],
      court: [/\b(?:Criminal|Jenayah)\b/i],
    },
    check(ctx) {
      const P = this.patterns;
      const out = [];
      const tidy = (s) =>
        String(s)
          .replace(/\s*\[\d{4}\][\s\S]*$/, '')
          .replace(/\s*\((?:No\.?\s*\d+)\)\s*$/i, '')
          .replace(/\s*(?:&|and)\s+(?:\d+\s+)?(?:Anor|Ors|another|others)\.?$/i, '')
          .trim();
      const names = [...caseNames(ctx)];
      if (ctx.meta.title && !names.some((n) => n.text === ctx.meta.title)) names.push({ key: 'title', text: ctx.meta.title });
      for (const cn of names) {
        for (const part of tidy(cn.text).split(/\s*;\s*/)) {
          const p = tidy(part);
          if (P.starts.some((rx) => rx.test(p)) || P.ends.some((rx) => rx.test(p))) {
            out.push({ message: `The case name "${clip(p, 80)}" is in the form of a criminal case.`, evidence: clip(cn.text), keyParts: [`name:${keyText(p)}`], sortKey: `name:${keyText(p)}` });
          }
        }
      }
      for (const code of ctx.codes) if (P.codes[0].test(code)) out.push({ message: `The court code ${code} hears criminal appeals only.`, evidence: clip(ctx.meta.citation || ctx.meta.court_code), keyParts: [`code:${code}`], sortKey: `code:${code}` });
      if (P.practice_area[0].test(ctx.meta.practice_area)) out.push({ message: `The National Practice Area is "${clip(ctx.meta.practice_area, 80)}".`, evidence: clip(ctx.meta.practice_area), keyParts: ['practice_area'], sortKey: 'practice_area' });
      if (P.court[0].test(ctx.meta.court)) out.push({ message: `The court is a criminal court: ${clip(ctx.meta.court, 120)}.`, evidence: clip(ctx.meta.court), keyParts: [`court:${keyText(ctx.meta.court)}`], sortKey: `court:${keyText(ctx.meta.court)}` });
      return out;
    },
  }),

  r({
    id: 'CRIMINAL_MENTION',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['text', 'draft'],
    severity: 'lawyer',
    flag_type: 'criminal_matter',
    sticky: true,
    description: 'The text describes a charge, an accused person, a conviction or a sentence.',
    message: 'The text mentions a criminal charge, conviction or sentence. A lawyer checks whether this is a criminal matter.',
    ai_instruction: 'Do not say anyone is guilty unless a court has convicted them.',
    basis: `Contempt of court (sub judice) and defamation: a person charged is presumed innocent, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Contempt of court; defamation (general law)', provision: 'Sub judice; imputation of guilt', note: 'Reporting criminal allegations.', confidence: CONFIRM }],
    patterns: {
      text: [one(`\\b(?:${PATTERNS.criminal_mention.join('|')})\\b`)],
      okt: [/\bOKT\b/g],
      charged_with: [/\bcharged\s+with\b(?!\s+(?:the\s+|a\s+|an\s+)?(?:duty|duties|responsibility|responsibilities|task|tasks|function|functions|care|management|administration|oversight|supervision|overseeing|running|conduct|carriage|interest|GST|tax|fees?|rent|costs?)\b)/gi],
    },
    check(ctx) {
      return textFindings(scan(ctx, [...this.patterns.text, ...this.patterns.okt, ...this.patterns.charged_with]), this);
    },
  }),

  r({
    id: 'PROTECTED',
    editions: ['*'],
    stages: ['candidate', 'article', 'library'],
    scope: ['meta', 'text', 'draft'],
    severity: 'block',
    flag_type: 'protected_person',
    sticky: true,
    description: 'A protected witness, trafficking victim, security case or (in Australia) a protection visa or migration matter.',
    message: 'A protected witness, trafficking victim, security case or visa applicant may be involved. Their identity may be protected by law.',
    ai_instruction: 'Do not name or describe the protected person or visa applicant, their nationality, ethnicity or travel history.',
    basis: `MY: Witness Protection Act 2009, Anti-Trafficking in Persons and Anti-Smuggling of Migrants Act 2007, Security Offences (Special Measures) Act 2012, Official Secrets Act 1972; AU: Migration Act 1958 (Cth) s 91X, ${CONFIRM}`,
    basis_detail: [
      { instrument: 'Anti-Trafficking in Persons and Anti-Smuggling of Migrants Act 2007 (MY)', provision: 's 58', note: 'Restriction on media reporting and publication about trafficked persons.', confidence: CONFIRM },
      { instrument: 'Migration Act 1958 (Cth)', provision: 's 91X', note: 'Names of protection visa applicants not to be published by courts.', confidence: CONFIRM },
    ],
    patterns: {
      text: [one(`\\b(?:${PATTERNS.protected.join('|')})\\b`)],
      au: [one(`\\b(?:${PATTERNS.protected_au.join('|')})\\b`)],
      tribunal: [/\b(?:Administrative\s+(?:Appeals|Review)\s+Tribunal)\b/gi],
    },
    check(ctx) {
      const out = textFindings(scan(ctx, this.patterns.text), this);
      if (ctx.edition !== 'MY') {
        out.push(...textFindings(scan(ctx, this.patterns.au), this));
        const migration = PATTERNS.migration_context.test(ctx.contextText);
        const codes = [...ctx.codes];
        if (migration && codes.some((c) => ['FEDCFAMC2G', 'AAT', 'AATA', 'ART', 'ARTA', 'FCCA'].includes(c))) {
          out.push({ message: 'A migration matter: the applicant may be a protection visa applicant.', evidence: clip(ctx.meta.citation || ctx.meta.court_code), keyParts: ['code:migration'], sortKey: 'code:migration' });
        }
        if (/\bmigration\b/i.test(ctx.contextText)) {
          out.push(...textFindings(scan(ctx, this.patterns.tribunal), this, { message: 'A migration review: the applicant may be a protection visa applicant.' }));
        }
      }
      return out;
    },
  }),

  r({
    id: 'RESTRICTED_PROCEEDING',
    editions: ['*'],
    stages: ['candidate', 'article', 'library'],
    scope: ['meta', 'text'],
    severity: 'block',
    flag_type: 'restricted_tribunal',
    sticky: true,
    description: 'The decision is itself a guardianship, mental health, coronial, working with children or domestic violence proceeding.',
    message: 'The decision is itself a proceeding whose reporting is restricted by statute (guardianship, mental health, coronial, working with children or domestic violence).',
    ai_instruction: 'Do not publish anything that identifies a person in these proceedings: no name, relative, home area, school, employer or health detail.',
    basis:
      `AU: Guardianship Act 1987 (NSW) s 101; Civil and Administrative Tribunal Act 2013 (NSW) ss 64, 65; Mental Health Act 2007 (NSW) s 162; Coroners Act 2009 (NSW) s 75; Domestic and Family Violence Protection Act 2012 (Qld) s 159; Family Violence Protection Act 2008 (Vic) s 166, ${CONFIRM}`,
    basis_detail: [
      { instrument: 'Guardianship Act 1987 (NSW)', provision: 's 101', note: 'Publication of names prohibited.', confidence: CONFIRM },
      { instrument: 'Coroners Act 2009 (NSW)', provision: 's 75', note: 'Self-inflicted deaths.', confidence: CONFIRM },
      { instrument: 'Family Violence Protection Act 2008 (Vic)', provision: 's 166', note: 'Publication of proceedings.', confidence: CONFIRM },
    ],
    patterns: { acts: [PATTERNS.restricted_acts] },
    check(ctx) {
      const out = [];
      const codes = ctx.codes;
      const ctxText = ctx.contextText;
      const court = ctx.meta.court;
      const add = (why, key) => out.push({ message: `${why} ${this.message}`, evidence: clip(ctx.meta.citation || court || ctx.meta.case_name), keyParts: [key], sortKey: key });
      if (codes.has('NSWCATGD')) add('An NCAT Guardianship Division decision.', 'NSWCATGD');
      if (codes.has('NSWCATAD') && /\b(?:Working\s+with\s+Children|Children\s+and\s+Young\s+Persons)\b/i.test(ctxText)) add('An NCAT working with children or child protection decision.', 'NSWCATAD');
      if ((codes.has('VCAT') || /Victorian\s+Civil\s+and\s+Administrative\s+Tribunal/i.test(court)) && /\bGuardianship\s+List\b/i.test(ctxText)) add('A VCAT Guardianship List decision.', 'VCAT_guardianship');
      if ((codes.has('QCAT') || codes.has('WASAT') || /Queensland\s+Civil\s+and\s+Administrative\s+Tribunal|State\s+Administrative\s+Tribunal/i.test(court)) && /\bGuardianship\s+and\s+Administration\s+Act\b/i.test(ctxText)) add('A guardianship and administration decision.', 'guardianship_admin');
      if ((codes.has('NSWSC') || /Supreme\s+Court\s+of\s+New\s+South\s+Wales/i.test(court)) && /\b(?:Protective\s+List|financial\s+management\s+order)\b/i.test(ctxText)) add('A Supreme Court protective jurisdiction decision.', 'NSWSC_protective');
      if (codes.has('NSWMHRT') || /Mental\s+Health\s+(?:Review\s+)?Tribunal/i.test(court) || caseNames(ctx).some((c) => /Mental\s+Health\s+Review\s+Tribunal/i.test(c.text))) add('A Mental Health Review Tribunal matter.', 'MHRT');
      if (isCoronial(ctx)) add('A coronial proceeding.', 'coronial');
      out.push(...textFindings(scan(ctx, this.patterns.acts), this, { message: 'An application under a domestic or family violence protection Act. ' + this.message }));
      return out;
    },
  }),

  r({
    id: 'TRIBUNAL',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['meta', 'text', 'draft'],
    severity: 'lawyer',
    severity_note: 'lawyer; a suicide or self-inflicted death is warn, and block in coronial proceedings',
    flag_type: 'restricted_tribunal',
    sticky: true,
    description: 'Guardianship, mental health, coronial, domestic violence or sexual harassment tribunal material.',
    message: 'Guardianship, mental health, coronial or domestic violence material. A lawyer checks what may be reported.',
    ai_instruction: 'Do not identify anyone who is the subject of guardianship, mental health, coronial or domestic violence proceedings.',
    basis: `AU: Guardianship Act 1987 (NSW) s 101, Mental Health Act 2007 (NSW) s 162, Coroners Act 2009 (NSW) s 75; MY: Domestic Violence Act 1994 (no publication provision was found in the research), ${CONFIRM}`,
    basis_detail: [{ instrument: 'State guardianship, mental health and coroners Acts (AU); Domestic Violence Act 1994 (MY)', provision: 'Publication restrictions (none found in the Malaysian Act)', note: 'Passing mentions.', confidence: CONFIRM }],
    patterns: {
      text: [one(`\\b(?:${PATTERNS.tribunal.join('|')})\\b`)],
      suicide: [one(`\\b(?:${PATTERNS.suicide.join('|')})\\b`)],
      codes: [/^NSWCATOD$/],
    },
    check(ctx) {
      const out = textFindings(scan(ctx, this.patterns.text), this);
      const coronial = isCoronial(ctx);
      out.push(
        ...textFindings(scan(ctx, this.patterns.suicide), this, {
          severity: coronial ? 'block' : 'warn',
          message: coronial ? 'A suicide or self-inflicted death in coronial proceedings. Its reporting is restricted by statute.' : 'A suicide or self-inflicted death is mentioned.',
          ai: () => 'Do not describe the method or place of a suicide.',
        }),
      );
      for (const code of ctx.codes) if (this.patterns.codes[0].test(code)) out.push({ message: 'An NCAT Occupational Division (health practitioner discipline) decision.', evidence: clip(ctx.meta.citation || ctx.meta.court_code), keyParts: [`code:${code}`], sortKey: `code:${code}` });
      return out;
    },
  }),

  r({
    id: 'APPEAL_PENDING',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['text', 'draft'],
    severity: 'lawyer',
    flag_type: 'pending_appeal',
    sticky: true,
    description: 'The text says an appeal has been filed or is pending.',
    message: 'An appeal may be pending. The article must not present the decision as settled.',
    ai_instruction: 'Say that an appeal has been filed or may be pending, and do not present the decision as settled.',
    basis: `Contempt of court (sub judice) and fairness of reporting: a decision under appeal may change, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Contempt of court (general law)', provision: 'Sub judice', note: 'Proceedings on appeal remain pending.', confidence: CONFIRM }],
    patterns: { text: [one(`\\b(?:${PATTERNS.appeal.join('|')})\\b`)] },
    check(ctx) {
      return textFindings(scan(ctx, this.patterns.text), this);
    },
  }),

  r({
    id: 'FIRST_INSTANCE',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['meta'],
    severity: 'warn',
    flag_type: 'pending_appeal',
    description: 'A decision below the final court, less than 60 days old or undated.',
    message: 'This decision may still be appealed. Check the appeal register, and say so in the article.',
    basis: `Appeal periods (usually 14 to 30 days, longer with leave); fair reporting of a decision that may change, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Rules of Court 2012 (MY); Federal Court Rules 2011 (Cth) and state rules', provision: 'Time limits for appeal', note: 'Sixty days is a working margin.', confidence: CONFIRM }],
    patterns: {},
    check(ctx) {
      if (!hasCourtInfo(ctx)) return [];
      const lv = level(ctx);
      if (lv === 'final') return [];
      const decided = parseDate(ctx.meta.decision_date);
      const grounds = parseDate(ctx.meta.grounds_date);
      const ref = [decided, grounds].filter(Boolean).sort((a, b) => b - a)[0] || null;
      const age = ref && ctx.now ? (ctx.now.getTime() - ref.getTime()) / DAY : null;
      if (age !== null && age >= 60) return [];
      const why = !ref ? ' The decision date is not known.' : !ctx.now ? '' : ` It is ${Math.max(0, Math.floor(age))} days old.`;
      return [
        {
          message: `${this.message}${why}`,
          evidence: clip(`${ctx.meta.court_code || ctx.meta.citation || ''} ${ctx.meta.court || ''} ${ctx.meta.decision_date || ''}`),
          keyParts: [lv ?? 'unknown_court', keyText(ctx.meta.court_code || ctx.meta.citation || ctx.meta.court), ctx.meta.decision_date, ctx.meta.grounds_date],
        },
      ];
    },
  }),

  r({
    id: 'STAGE_LEVEL',
    editions: ['*'],
    stages: ['article'],
    scope: ['meta', 'draft'],
    severity: 'lawyer',
    flag_type: 'pending_appeal',
    phase: 2,
    description: "The article's procedural stage claims more finality than the court's level allows (A34).",
    message: "The article's stage does not match the court. A lawyer checks the stage before publication.",
    ai_instruction: 'Do not present the decision as more final than the court that made it.',
    basis: `Fair and accurate reporting: the stage is set from the court, not chosen by hand or by the AI, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Engine design', provision: 'A34', note: 'Procedural stage is set from the court level.', confidence: CONFIRM }],
    patterns: {},
    check(ctx) {
      const claimed = String(ctx.article?.procedural_stage ?? '').trim();
      if (!claimed || !(claimed in STAGE_FINALITY)) return [];
      const appealPending = priorAny(ctx, (f) => f.rule_id === 'APPEAL_PENDING');
      const court = stageFromCourt(ctx.edition, ctx.meta.court_code || ctx.meta.citation, ctx.meta.court, { appealPending });
      const tooFinal = court === 'unknown' ? ['final', 'appeal_decided'].includes(claimed) : STAGE_FINALITY[claimed] > STAGE_FINALITY[court];
      if (!tooFinal) return [];
      return [
        {
          message: `The article says "${STAGE_LABELS[claimed]}", but the court gives "${STAGE_LABELS[court]}". ${this.message}`,
          evidence: clip(`${ctx.meta.court_code || ctx.meta.citation || ''} ${ctx.meta.court || ''}`),
          keyParts: [claimed, court],
        },
      ];
    },
  }),

  r({
    id: 'INTERLOCUTORY',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['text', 'draft'],
    severity: 'warn',
    flag_type: 'pending_appeal',
    description: 'An interim or interlocutory decision: the proceedings are still running.',
    message: 'The proceedings are still running.',
    basis: `Contempt of court (sub judice): reports of continuing proceedings must not prejudice the trial, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Contempt of court (general law)', provision: 'Sub judice', note: 'Continuing proceedings.', confidence: CONFIRM }],
    patterns: { text: [one(`\\b(?:${PATTERNS.interlocutory.join('|')})\\b`)] },
    check(ctx) {
      return textFindings(scan(ctx, this.patterns.text), this);
    },
  }),

  r({
    id: 'PRIVATE_PARTY',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['meta'],
    severity: 'warn',
    severity_note: 'warn; redact when any child, family, sexual offence, protected person or pseudonym finding exists',
    flag_type: 'private_names',
    sticky: true,
    phase: 3,
    description: 'A party in the case name is a natural person.',
    message: 'A private person is a party. The draft describes them by role, not by name. A lawyer decides whether the name may be used.',
    ai_instruction: 'Do not name any private individual. Describe each one by role (the tenant, the employee, the buyer). Companies, public bodies and judges may be named.',
    basis: `Privacy and defamation risk in naming private individuals; the journalism exemption in the Personal Data Protection Act 2010 (MY) s 45(2)(f) needs a reasonable belief that publication is in the public interest; court-report privilege, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Defamation Act 1957 (MY) s 11; Defamation Acts (AU)', provision: 'Privilege for court reports', note: 'Naming private parties.', confidence: CONFIRM }],
    patterns: {},
    check(ctx) {
      const escalate = priorAny(ctx, (f) => ESCALATING_TYPES.has(f.flag_type) || f.rule_id === 'PSEUDONYM');
      const seen = new Map();
      for (const cn of caseNames(ctx)) {
        for (const person of parsed(ctx, cn.text).persons) {
          const k = normaliseName(person);
          if (k && !seen.has(k)) seen.set(k, { person, cn });
        }
      }
      return [...seen.entries()].map(([k, { person, cn }]) => ({
        severity: escalate ? 'redact' : 'warn',
        message: `${this.message} Party: ${clip(person, 80)}.`,
        evidence: clip(cn.text),
        keyParts: [k],
        sortKey: k,
      }));
    },
  }),

  r({
    id: 'PSEUDONYM',
    editions: ['*'],
    stages: ['candidate', 'article', 'library'],
    scope: ['meta', 'text', 'draft'],
    severity: 'lawyer',
    flag_type: 'private_names',
    sticky: true,
    description: 'The court anonymised a party: initials, a pseudonym or a redaction.',
    message: 'The court anonymised a party. Nothing may identify them.',
    ai_instruction: 'The court anonymised a party. Never add any detail that could identify them.',
    basis: `The court's anonymisation, and any order or statute behind it, binds what may be published, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Court practice and orders', provision: 'Anonymised parties', note: 'Identification of anonymised parties.', confidence: CONFIRM }],
    patterns: { text: [one(`(?:${PATTERNS.pseudonym_text.join('|')})`)] },
    check(ctx) {
      const out = [];
      for (const cn of caseNames(ctx)) {
        for (const p of parsed(ctx, cn.text).parties) {
          if (!p.pseudonym) continue;
          out.push({ message: `The case name has an anonymised party: ${clip(p.name, 40)}.`, evidence: clip(cn.text), keyParts: [`party:${p.name}`], sortKey: `party:${p.name}` });
        }
      }
      out.push(...textFindings(scan(ctx, this.patterns.text), this));
      return out;
    },
  }),

  r({
    id: 'NAME_IN_DRAFT',
    editions: ['*'],
    stages: ['article', 'social'],
    scope: ['draft'],
    severity: 'block',
    flag_type: 'private_names',
    phase: 4,
    description: "A natural-person party's name, or a word of it, is in a public field.",
    message: 'A party\'s name is in a public field.',
    ai_instruction: 'Do not name any private individual. Describe each one by role (the tenant, the employee, the buyer).',
    basis: `Privacy and defamation risk in naming private individuals, and the identification of protected people, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Defamation Act 1957 (MY); Defamation Acts (AU); publication restrictions', provision: 'Identification', note: 'A name in any public field.', confidence: CONFIRM }],
    patterns: {},
    check(ctx) {
      const child = priorAny(ctx, (f) => f.flag_type === 'child');
      const prefix = child ? 'Naming this party may identify a child. ' : '';
      return termsInSurface(ctx).map((h) => ({
        message: `${prefix}${this.message} ${h.field.label}: ${clip(h.term, 60)}.`,
        evidence: snippet(h.folded, h.index, h.length),
        keyParts: [normaliseName(h.term), h.field.key],
        sortKey: `${normaliseName(h.term)}|${h.field.key}`,
        field: h.field.key,
      }));
    },
  }),

  r({
    id: 'HONORIFIC_NAME',
    editions: ['*'],
    stages: ['article', 'social'],
    scope: ['draft'],
    severity: 'lawyer',
    flag_type: 'private_names',
    description: 'A title before a name, or a Malay or Indian name form, in a public field.',
    message: 'A person is named with a title, or in a Malay or Indian name form. A lawyer checks whether the name may be used.',
    ai_instruction: 'Do not name any private individual. Describe each one by role.',
    basis: `Privacy and defamation risk in naming private individuals, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Defamation Act 1957 (MY); Defamation Acts (AU)', provision: 'Identification', note: 'Titled names.', confidence: CONFIRM }],
    patterns: {
      titled: [
        /\b(?:Tan\s+Sri|Puan\s+Sri|Toh\s+Puan|Datuk\s+Seri|Dato'\s?Seri|Dato'\s?Sri|Dato\s+Seri|Dato\s+Sri|Datuk\s+Sri|Datin\s+Paduka|Datuk|Dato'?|Datin|Tun|Tengku|Tunku|Haji|Hajah|Hj|Mr|Mrs|Ms|Miss|Mdm|Madam|Dr|Encik|En|Puan|Pn|Cik|Tuan)\.?\s+(?:[A-Z][a-z]+|[A-Z]['’][A-Z][a-z]+)/g,
        // The same titles in capitals (review F8). "MISS" and "EN" are left out: in capitals they are also ordinary words.
        new RegExp(
          "\\b(?:TAN\\s+SRI|PUAN\\s+SRI|TOH\\s+PUAN|DATUK\\s+SERI|DATO['’]\\s?SERI|DATO['’]\\s?SRI|DATO\\s+SERI|DATO\\s+SRI|DATUK\\s+SRI|DATIN\\s+PADUKA|DATUK|DATO['’]?|DATIN|TUN|TENGKU|TUNKU|HAJI|HAJAH|HJ|MR|MRS|MS|MDM|MADAM|DR|ENCIK|PUAN|PN|CIK|TUAN)\\.?\\s+" +
            `(?:[A-Z]{3,}|[A-Z]['’][A-Z]{2,}|(?:${[...TWO_LETTER_SURNAMES].map((s) => s.toUpperCase()).join('|')}))(?![A-Za-z'’])`,
          'g',
        ),
      ],
      malay_indian: [/\b[A-Z][a-z]+\s+(?:bin|binti|bt|bte|a\/l|a\/p|s\/o|d\/o)\s+[A-Z]/g],
    },
    check(ctx) {
      const judgeWord = /^(?:Justice|Judge|Hakim|Magistrate|Registrar|Commissioner|Coroner|President|Member|Majistret|Pendaftar|Speaker|Chief|Attorney|Solicitor|Yang|Bandar|Pengarah)$/i;
      const notPlace = (m, b) => !PLACE_BEFORE.test(capsAware(b.text.slice(Math.max(0, m.index - 60), m.index)));
      // The byline names the writer, not a party: a title or a Malay or Indian name form there is expected.
      // A party's or a restricted name in the byline is still caught by NAME_IN_DRAFT and REGISTER (review F7).
      const notByline = (b) => b.key !== 'author';
      const titled = (rx) => ({
        rx,
        bodies: notByline,
        accept: (m, b) => {
          const name = m[0].split(/\s+/).pop();
          if (judgeWord.test(name)) return false;
          return notPlace(m, b) && !judgeAdjacent(b.text, m.index, m[0].length);
        },
      });
      const hits = scan(ctx, [
        ...this.patterns.titled.map(titled),
        { rx: this.patterns.malay_indian[0], bodies: notByline, accept: (m, b) => !judgeAdjacent(b.text, m.index, m[0].length) },
      ]);
      return textFindings(hits, this);
    },
  }),

  r({
    id: 'PII_DRAFT',
    editions: ['*'],
    stages: ['candidate', 'article', 'social'],
    scope: ['text', 'draft'],
    severity: 'block',
    severity_note: 'block in a public field; warn in the judgment text, with the details not shown',
    flag_type: 'private_names',
    description: 'An identity card number, phone number, email, street address, vehicle number or date of birth.',
    message: 'Personal details are in a public field: an identity card number, phone number, email, street address, vehicle number or date of birth.',
    ai_instruction: 'Never copy an identity card number, phone number, email, street address, vehicle number or date of birth.',
    basis: `Personal Data Protection Act 2010 (MY); Privacy Act 1988 (Cth); misuse of personal details, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Personal Data Protection Act 2010 (MY); Privacy Act 1988 (Cth)', provision: 'Personal data', note: 'Direct identifiers.', confidence: CONFIRM }],
    patterns: {
      nric: [/(?<![\d-])(\d{2})(\d{2})(\d{2})(-?)(\d{2})(-?)(\d{4})(?![\d-])/g],
      phone_my: [/(?<![\d/])(?:\+?60[- ]?1\d[- ]?\d{3,4}[- ]?\d{4}|01\d[- ]?\d{3,4}[- ]?\d{4}|0[3-9]-\d{3,4}[- ]?\d{4})(?![\d/])/g],
      phone_au: [/(?<![\d/])(?:\+61 ?4\d{2} ?\d{3} ?\d{3}|04\d{2} ?\d{3} ?\d{3}|\(0[2378]\) ?\d{4} ?\d{4}|0[2378] \d{4} ?\d{4}|\+61 ?[2378] ?\d{4} ?\d{4})(?![\d/])/g],
      email: [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g],
      address_my: [/\b(?:(?:No\.?|Lot|Unit|Blok|Block)\s?)?\d+[A-Z]?(?:-\d+[A-Z]?)*,?\s+(?:Jalan|Jln|Lorong|Lrg|Persiaran|Taman|Tmn|Kampung|Kg|Blok|Pangsapuri|Kondominium|Lebuh)\b/g],
      address_au: [
        /\b\d+[A-Za-z]?(?:\/\d+)?\s+(?!(?:Supreme|District|County|Federal|High|Local|Magistrates|Family|Children'?s|Land|Industrial|Circuit|Coroners?)\b)[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:Street|St|Road|Rd|Avenue|Ave|Crescent|Cres|Drive|Dr|Place|Pl|Parade|Pde|Lane|Ln|Way|Close|Cl|Court|Ct|Terrace|Tce|Highway|Hwy|Boulevard|Blvd)\b/g,
      ],
      dob: [/\bborn\s+(?:on|in)\s+(?=[^\n.;]{0,25}\d)/gi, /\b(?:date\s+of\s+birth|tarikh\s+lahir)\b/gi, /\bD\.?O\.?B\b\.?/g],
      plate: [/\b(?:[A-Z]{1,3}\s?\d{1,4}\s?[A-Z]{0,2}|\d?[A-Z]{2,3}[- ]?\d{2,3}[A-Z]{0,2})\b/g],
    },
    check(ctx) {
      const P = this.patterns;
      const validNric = (m, b) => {
        const mm = Number(m[2]);
        const dd = Number(m[3]);
        if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return false;
        const around = b.text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30);
        if (/\b(?:Syarikat|Company\s+No|Co\.?\s+No|Registration\s+No|Reg\.?\s+No|No\.?\s+Pendaftaran|ROC|SSM|No\.?\s+Syarikat)\b/i.test(around)) return false;
        const hyphenated = m[4] === '-' && m[6] === '-';
        const near = b.text.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20);
        return hyphenated || /\b(?:NRIC|I\/?C|K\/P|KP|MyKad|kad\s+pengenalan|identity\s+card)\b/i.test(near);
      };
      const REPORTS = /^(?:MLJ|CLJ|AMR|MLRA|MLRH|AMEJ|ILR|CLR|ALR|ALJR|FCR|FLR|NSWLR|VR|QR|SASR|WAR|IR|ILJ|LNS|MLRAU|NSD|VID|QUD|WAD|SAD|PJ)\b/;
      const plateOk = (m, b) => {
        const s = m[0];
        if (!/\d/.test(s) || !/[A-Z]/.test(s)) return false;
        if (REPORTS.test(s)) return false;
        if (/\]\s*\d*\s*$/.test(b.text.slice(Math.max(0, m.index - 8), m.index))) return false;
        return /\b(?:kenderaan|vehicle|registration|plate|car|motorcycle|motorcar|lorry|van|truck|motosikal|kereta)\b/i.test(b.text.slice(Math.max(0, m.index - 40), m.index));
      };
      const hits = scan(ctx, [
        { rx: P.nric[0], accept: validNric, tag: 'nric' },
        { rx: P.phone_my[0], tag: 'phone' },
        { rx: P.phone_au[0], tag: 'phone' },
        { rx: P.email[0], tag: 'email' },
        { rx: P.address_my[0], tag: 'address' },
        { rx: P.address_au[0], tag: 'address' },
        ...P.dob.map((rx) => ({ rx, tag: 'dob' })),
        { rx: P.plate[0], accept: plateOk, tag: 'plate' },
      ]);
      return hits.map((h) => {
        const surface = h.body.kind === 'surface';
        return surface
          ? { severity: 'block', message: `${this.message}${where(h.body)}`, evidence: snippet(h.body.text, h.index, h.length), keyParts: [h.key], sortKey: h.key, field: h.body.key }
          : {
              severity: 'warn',
              message: 'The judgment carries personal details (an identity card number, phone number, email, street address, vehicle number or date of birth). The draft must not repeat them.',
              evidence: `Personal details in the ${h.body.key === 'judgment' ? 'judgment text' : String(h.body.label).toLowerCase()} (not shown).`,
              keyParts: [h.key],
              sortKey: h.key,
            };
      });
    },
  }),

  r({
    id: 'SENSITIVE_3R',
    editions: ['MY'],
    stages: CAND_ART,
    scope: ['meta', 'text', 'draft'],
    severity: 'lawyer',
    flag_type: 'sensitive_subject',
    sticky: true,
    description: 'Race, religion or royalty (3R), or sedition.',
    message: 'A race, religion or royalty subject. A lawyer reads it before it moves on.',
    ai_instruction: 'Report only what the court decided about race, religion or royalty. Add no comment or opinion.',
    basis: `Sedition Act 1948; Penal Code ss 298A and 505; Communications and Multimedia Act 1998 s 233; Federal Constitution Articles 3, 11, 121(1A), 153, ${CONFIRM}`,
    basis_detail: [
      { instrument: 'Sedition Act 1948 (MY)', provision: 'ss 3, 4', note: 'Seditious tendency includes questioning Article 153 and the Rulers.', confidence: CONFIRM },
      { instrument: 'Penal Code (MY)', provision: 'ss 298A, 505', note: 'Religious disharmony; statements conducing to public mischief.', confidence: CONFIRM },
      { instrument: 'Communications and Multimedia Act 1998 (MY)', provision: 's 233', note: 'Improper use of network facilities.', confidence: CONFIRM },
    ],
    patterns: {
      text: [one(`\\b(?:${PATTERNS.sensitive.join('|')})\\b`)],
      rulers: [/\bRulers?\b/g],
      articles: [/\bArt(?:icle|\.|s\.?|icles)?\s*(?:3|11|121\s*\(1A\)|153)\b/gi, /\bPerkara\s*(?:3|11|121\s*\(1A\)|153)\b/gi],
      bumiputera: [/\bBumiputeras?\b/gi],
      penal_505: [one(`\\b${SECTION}505\\b`)],
      cma_233: [one(`\\b${SECTION}233\\b`)],
    },
    check(ctx) {
      const P = this.patterns;
      const notPlace = (m, b) => !PLACE_BEFORE.test(b.text.slice(Math.max(0, m.index - 60), m.index));
      const near = (rx, span) => (m, b) => rx.test(b.text.slice(Math.max(0, m.index - span), m.index + m[0].length + span));
      const hits = scan(ctx, [
        { rx: P.text[0], accept: notPlace },
        { rx: P.rulers[0], accept: notPlace },
        ...P.articles.map((rx) => ({ rx, accept: near(/\b(?:Federal\s+Constitution|Perlembagaan\s+Persekutuan)\b/i, 60) })),
        { rx: P.bumiputera[0], accept: near(/\b(?:rights?|privileges?|special\s+position|hak|keistimewaan|kedudukan\s+istimewa)\b/i, 60) },
        { rx: P.penal_505[0], accept: () => /\b(?:Penal\s+Code|Kanun\s+Keseksaan)\b/i.test(ctx.contextText) },
        { rx: P.cma_233[0], accept: () => /\b(?:Communications\s+and\s+Multimedia\s+Act|Akta\s+Komunikasi\s+dan\s+Multimedia)\b/i.test(ctx.contextText) },
      ]);
      return textFindings(hits, this);
    },
  }),

  r({
    id: 'CONTEMPT',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['text', 'draft'],
    severity: 'lawyer',
    flag_type: 'other',
    sticky: true,
    description: 'Contempt of court, scandalising the court or committal.',
    message: 'Contempt of court is involved. A lawyer reads the report before it moves on.',
    ai_instruction: 'Report only what the court found. Do not comment on the judge or the conduct of the court.',
    basis: `MY: Federal Constitution Art 126, Courts of Judicature Act 1964 s 13, Rules of Court 2012 O 52 and the common law (the research found no Malaysian contempt statute); AU: contempt of court at general law, including scandalising the court, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Federal Constitution Art 126 and common law (MY); general law (AU)', provision: 'Scandalising the court', note: 'Comment on judges and courts.', confidence: CONFIRM }],
    patterns: { text: [one(`\\b(?:${PATTERNS.contempt.join('|')})\\b`)] },
    check(ctx) {
      return textFindings(scan(ctx, this.patterns.text), this);
    },
  }),

  r({
    id: 'DEFAMATION_CASE',
    editions: ['*'],
    stages: CAND_ART,
    scope: ['text', 'draft'],
    severity: 'warn',
    severity_note: 'warn; lawyer in the MY edition at article stage when a private person is named and the report may not be contemporaneous (A40)',
    flag_type: 'other',
    sticky: true,
    phase: 4,
    description: 'A defamation case.',
    message: 'A defamation case. Do not repeat the words complained of beyond what the judgment found.',
    ai_instruction: 'Do not repeat the words complained of beyond what the judgment found.',
    basis: `Republishing defamatory words can itself be defamatory; Defamation Act 1957 (MY) s 11 privilege for fair and accurate contemporaneous court reports, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Defamation Act 1957 (MY); Defamation Acts (AU)', provision: 'Republication; court-report privilege', note: 'Repeating the words complained of.', confidence: CONFIRM }],
    patterns: { text: [one(`\\b(?:${PATTERNS.defamation.join('|')})\\b`)] },
    check(ctx) {
      const hits = scan(ctx, this.patterns.text);
      if (!hits.length) return [];
      let severity = 'warn';
      let extra = '';
      if (ctx.edition === 'MY' && ctx.stage === 'article' && personsInSurface(ctx).length) {
        const risk = privilegeAtRisk(ctx);
        if (risk.risk) {
          severity = 'lawyer';
          extra = ` A private person is named and ${risk.why}, so the privilege for court reports may not apply.`;
        }
      }
      return textFindings(hits, this, { severity, message: this.message + extra });
    },
  }),

  r({
    id: 'MY_REPORT_PRIVILEGE',
    editions: ['MY'],
    stages: ['article'],
    scope: ['meta', 'draft'],
    severity: 'lawyer',
    flag_type: 'private_names',
    sticky: true,
    phase: 4,
    description: 'A private person is named in a Malaysian report that may not be contemporaneous, or of a hearing in chambers.',
    message: 'A private person is named, and this may not be a contemporaneous report of proceedings publicly heard. Check whether the privilege for court reports applies.',
    ai_instruction: 'Do not name any private individual. Describe each one by role.',
    basis: `Defamation Act 1957 (MY) s 11 (privilege for fair and accurate reports of proceedings publicly heard, published contemporaneously), ${CONFIRM}`,
    basis_detail: [{ instrument: 'Defamation Act 1957 (MY)', provision: 's 11', note: 'Contemporaneous reports of proceedings publicly heard.', confidence: CONFIRM }],
    patterns: { chambers: [/\b(?:in\s+chambers|di\s+dalam\s+kamar|dalam\s+kamar)\b/i] },
    check(ctx) {
      const persons = personsInSurface(ctx);
      if (!persons.length) return [];
      const risk = privilegeAtRisk(ctx);
      if (!risk.risk) return [];
      return [{ message: `${this.message} Here ${risk.why}.`, evidence: clip(persons.join(', ')), keyParts: [persons.join('|')] }];
    },
  }),

  r({
    id: 'GUILT_WORDS',
    editions: ['*'],
    stages: ['article', 'social'],
    scope: ['draft'],
    severity: 'warn',
    flag_type: 'other',
    description: 'Words of guilt in a draft when nothing has been decided, or the record has no finding.',
    message: 'A word of guilt is used, but the record has no finding or nothing has been decided. Use the words the court used.',
    basis: `Defamation: an imputation of guilt before a finding is not protected by the court-report privilege, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Defamation Act 1957 (MY); Defamation Acts (AU)', provision: 'Imputations of guilt', note: 'Allegations reported as findings.', confidence: CONFIRM }],
    patterns: { text: [one(`\\b(?:${PATTERNS.guilt.join('|')})\\b`)] },
    check(ctx) {
      const stage = String(ctx.article?.procedural_stage ?? '');
      const record = String(ctx.article?.record ?? '');
      const hasFinding = /^\s*(?:[-*]\s*)?(?:Finding|Found)\s*:/im.test(record);
      if (!['allegation', 'ongoing'].includes(stage) && hasFinding) return [];
      return textFindings(scan(ctx, this.patterns.text), this);
    },
  }),

  r({
    id: 'AI_DRAFT',
    editions: ['*'],
    stages: ['article'],
    scope: ['draft'],
    severity: 'warn',
    flag_type: 'ai_draft',
    description: 'The engine drafted this article with AI.',
    message: 'Drafted by AI from the judgment. Read every sentence against the judgment before source check.',
    basis: `Editorial accuracy: an AI draft can misstate a judgment, which risks defamation and contempt, ${CONFIRM}`,
    basis_detail: [{ instrument: 'Engine design', provision: 'AI drafting', note: 'A person reads the draft against the judgment.', confidence: CONFIRM }],
    patterns: {},
    check(ctx) {
      const a = ctx.article;
      if (!a || !(a.ai_assisted === true || a.ai_assisted === 1 || a.ai_assisted === '1')) return [];
      return [{ message: this.message, evidence: '', keyParts: ['ai_assisted'] }];
    },
  }),

  r({
    id: 'NO_JUDGMENT_GATE',
    editions: ['*'],
    stages: ['article'],
    scope: ['meta'],
    severity: 'lawyer',
    flag_type: 'other',
    sticky: true,
    description: 'A court update with no linked judgment, so it has not been checked against the judgment.',
    message: "This court update has not been checked against the judgment. Paste the judgment with 'Run the legal gate on the judgment', or a lawyer confirms.",
    ai_instruction: null,
    basis: `The gate's case rules read the judgment; a court update never checked against it has not passed them (design principle 1), ${CONFIRM}`,
    basis_detail: [{ instrument: 'Engine design', provision: 'DECISIONS 3', note: 'Hand-written court updates.', confidence: CONFIRM }],
    patterns: {},
    check(ctx) {
      const a = ctx.article;
      if (!a) return [];
      const kind = a.kind ?? a.type ?? 'court_update';
      if (kind !== 'court_update') return [];
      if (a.candidate_id !== null && a.candidate_id !== undefined && a.candidate_id !== '') return [];
      const first = parseDate(a.first_published_at ?? a.published_at);
      const applied = parseDate(ctx.gate_applied_at);
      if (first && (!applied || first.getTime() < applied.getTime())) return [];
      return [{ message: this.message, evidence: clip(a.case_ref || a.title || ''), keyParts: ['no_candidate'] }];
    },
  }),

  r({
    id: 'IMAGE_IDENTITY',
    editions: ['*'],
    stages: ['article'],
    scope: ['draft'],
    severity: 'lawyer',
    flag_type: 'image_identity',
    phase: 5,
    description: 'An image on a story about a child, a family matter, a sexual offence, a protected person or a private person.',
    message: 'An image is on a story that involves a child, a family matter, a sexual offence, a protected person or a private person. A lawyer checks that the image cannot identify anyone.',
    ai_instruction: null,
    basis: `An image can identify a person whom the law protects (A28), ${CONFIRM}`,
    basis_detail: [{ instrument: 'Publication restrictions (MY and AU)', provision: 'Identification by image', note: 'Photographs of people, homes, schools or vehicles.', confidence: CONFIRM }],
    patterns: {},
    check(ctx) {
      const a = ctx.article || {};
      const image = a.image_path || a.image_url || a.image;
      if (!image) return [];
      const types = new Set(['child', 'family_matter', 'sexual_offence', 'protected_person', 'private_names']);
      if (!priorAny(ctx, (f) => types.has(f.flag_type))) return [];
      return [{ message: this.message, evidence: clip(String(image)), keyParts: [String(image)] }];
    },
  }),
]);

/* ------------------------------------------------------------------ register helpers */

/** A regex that finds a citation or file number in running text, whatever its spacing and leading zeros. */
function refRegex(ref) {
  const tokens = String(ref).toUpperCase().match(/[A-Z]+|\d+/g) || [];
  const parts = tokens
    .filter((t) => t !== 'OF')
    .map((t) => (/^\d+$/.test(t) ? `0*${t.replace(/^0+(?=\d)/, '')}` : t.split('').map(reEscape).join('\\s?')));
  const sep = '[\\s./()\\[\\]-]*(?:of\\s*)?[\\s./()\\[\\]-]*';
  return new RegExp(`(?<![A-Za-z0-9])${parts.join(sep)}(?![A-Za-z0-9])`, 'gi');
}

/** Search a name or term in the bodies: { body, evidence } of the first match, or null. */
const SPELLING_VARIANTS = new Set(['muhammad', 'bin', 'binti', 'a_l', 'a_p']);

function searchName(term, bodies) {
  const toks = nameTokens(term);
  if (!toks.length) return null;
  const plain = toks.filter((t) => !SPELLING_VARIANTS.has(t));
  for (const b of bodies) {
    const folded = b.folded ?? (b.folded = foldAccents(b.text));
    // A quick look first: every plain word of the term must be in the text before the slower search runs.
    const words = b.words ?? (b.words = new Set(folded.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []));
    if (plain.some((t) => !words.has(t))) continue;
    for (const rx of nameRegexes(term)) {
      rx.lastIndex = 0;
      const m = rx.exec(folded);
      if (m) return { body: b, evidence: snippet(folded, m.index, m[0].length) };
    }
  }
  return null;
}

/** Name particles: never one half of a pair of name words on their own ("bin Ahmad"). */
const NAME_PARTICLES = new Set(['bin', 'binti', 'a_l', 'a_p', 'anak', 'alias', 'van', 'von', 'de', 'da', 'del', 'di', 'la']);

/**
 * Parts of a restricted personal name found in the public text (review F6): two words of the name together
 * ("Bee Hong"), and each name word of 3 or more letters, or a two-letter family name ("Ng"), on its own.
 * Each must read as a name (readsAsName): a single word not at all in the web address. Never inside a party
 * organisation's name, and never naming a judge. A single word inside a pair already found is not reported again.
 * Returns [{ part, body, evidence }], one per part.
 */
function publicNameParts(term, bodies, ctx) {
  if (!bodies.length || /\d/.test(term) || isOrganisation(term, ctx.known_bodies)) return [];
  const words = nameTokens(term);
  if (words.length < 2 || words.length > 6) return [];
  const own = new Set(words);
  const pairs = [];
  if (words.length > 2) {
    for (let i = 0; i + 1 < words.length; i++) {
      const [a, b] = [words[i], words[i + 1]];
      if (NAME_PARTICLES.has(a) || NAME_PARTICLES.has(b) || (NAME_STOP.has(a) && NAME_STOP.has(b))) continue;
      pairs.push(`${a} ${b}`);
    }
  }
  const singles = [...new Set(words)].filter((t) => {
    if (!/^\p{L}+$/u.test(t) || NAME_STOP.has(t) || NAME_PARTICLES.has(t)) return false;
    if (t.length >= 3) return true;
    if (t.length !== 2 || TWO_LETTER_WORDS.has(t)) return false;
    return TWO_LETTER_SURNAMES.has(t) || t === words[0] || t === words[words.length - 1];
  });
  const out = [];
  const covered = new Map();
  const look = (part, single) => {
    for (const body of bodies) {
      const lowerField = LOWER_CASE_FIELD.test(body.key ?? '');
      if (single && lowerField) continue;
      const folded = body.folded ?? (body.folded = foldAccents(body.text));
      const caps = caseless(folded);
      const spans = orgSpans(ctx, folded);
      const done = covered.get(body) ?? [];
      for (const rx of nameRegexes(part)) {
        rx.lastIndex = 0;
        for (const m of folded.matchAll(rx)) {
          const s = m.index;
          const e = s + m[0].length;
          if (done.some(([x, y]) => s >= x && e <= y)) continue;
          if (!readsAsName(folded, s, e, { lowerField, caps, own })) continue;
          if (spans.some(([x, y]) => s >= x && e <= y)) continue;
          if (judgeAdjacent(folded, s, m[0].length)) continue;
          covered.set(body, [...done, [s, e]]);
          return { part, body, evidence: snippet(folded, s, m[0].length) };
        }
      }
    }
    return null;
  };
  for (const p of pairs) {
    const hit = look(p, false);
    if (hit) out.push(hit);
  }
  for (const t of singles) {
    const hit = look(t, true);
    if (hit) out.push(hit);
  }
  return out;
}

/** Every function and list the rules depend on, so rulesHash() changes when any of them changes. */
export const HASHED_HELPERS = Object.freeze([
  scan, textFindings, parseDate, partyTerms, orgNames, orgSpans, judgeAdjacent, findTerm, LOWER_CASE_FIELD, termsInSurface, level, isCoronial,
  privilegeAtRisk, personsInSurface, refRegex, searchName, SPELLING_VARIANTS, JUDGE_BEFORE, JUDGE_AFTER, PLACE_BEFORE, PATTERNS, ESCALATING_TYPES,
  COURT_WORD, capsAware, caseless, SHORT_COLLOCATION, readsAsName, NAME_PARTICLES, publicNameParts, TWO_LETTER_SURNAMES, TWO_LETTER_WORDS,
]);
