/**
 * Case names and parties (amendments A20, A22, A36).
 *  - parseParties(caseName, opts) splits a case name into parties and marks each one as an
 *    organisation, a natural person, or a party the court anonymised.
 *  - extractPartyTerms(caseName, text, opts) lists the natural-person names a draft must not carry:
 *    each full name and each name word of 3 or more letters, from the case name, the intake
 *    "Parties" field and the parties block of the judgment.
 */
import { normalise, titleCaseIfAllCaps, isAllCaps, reEscape, asList } from './normalise.js';
import { nameTokens, normaliseName, TITLE_RX } from './names.js';

/** Words that make a party an organisation or public body (DESIGN, A20, A36). Matched as whole words, any case. */
export const ORG_WORDS = Object.freeze([
  'Sdn Bhd', 'Bhd', 'Berhad', 'Ltd', 'Limited', 'Pty', 'Pte', 'Inc', 'Incorporated', 'PLC', 'PLT', 'LLP', 'LLC', 'Corp', 'Corporation',
  'Partnership', 'Partners', 'Associates', 'Messrs', 'Tetuan',
  'Company', 'Holdings', 'Group', 'Bank', 'Insurance', 'Assurance', 'Takaful',
  'Council', 'Majlis', 'Government', 'Kerajaan', 'Minister', 'Menteri', 'Ketua', 'Pengarah', 'Director', 'Commissioner',
  'Registrar', 'Authority', 'Lembaga', 'Commission', 'Suruhanjaya', 'Board', 'Agency', 'Jabatan', 'Department',
  'Kementerian', 'Ministry', 'University', 'Universiti', 'Hospital', 'Association', 'Persatuan', 'Union', 'Kesatuan',
  'Society', 'Club', 'Trust', 'Trustees', 'Fund', 'Foundation', 'Yayasan', 'Syarikat', 'Perbadanan', 'State of',
  'Commonwealth', 'Attorney', 'Attorney-General', 'Pendakwa Raya', 'Public Prosecutor', 'Bar Council', 'Malaysian Bar',
  'Majlis Peguam', 'Tribunal', 'Mahkamah', 'Court', 'Ombudsman', 'Pendaftar', 'Peguam Negara', 'Dewan', 'Bandaraya',
  'Pentadbir Tanah', 'Pemungut Hasil Tanah', 'Pesuruhjaya', 'Datuk Bandar', 'Setiausaha', 'Koperasi', 'Secretary',
  'Official Receiver', 'Pertubuhan', 'Police', 'Polis', 'Crown', 'Shire', 'City of', 'Municipal', 'Pihak Berkuasa',
  'Strata Plan', 'Owners Corporation', 'Management Corporation', 'Management Body', 'Pendakwa Syarie',
  'Director of Public Prosecutions', 'DPP', 'CDPP', 'Public Trustee',
  'ASIC', 'ACCC', 'ATO', 'LHDN', 'LHDNM', 'KWSP', 'DBKL', 'MBPJ', 'TNB', 'UiTM', 'PERKESO', 'SOCSO', 'EPF', 'MACC', 'SPRM', 'SSM', 'PDRM',
]);

/** Whole parties that are the Crown, a State or a public prosecutor. */
const WHOLE_PARTY_BODIES = new Set(
  ['r', 'rex', 'regina', 'the king', 'the queen', 'king', 'queen', 'pp', 'tasmania', 'western australia', 'new south wales', 'victoria',
    'queensland', 'south australia', 'northern territory', 'australian capital territory', 'malaysia', 'commonwealth of australia',
    'the commonwealth', 'the state', 'the crown'],
);

const ORG_RX = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${ORG_WORDS.map((w) => reEscape(w).replace(/\\? /g, '\\s+')).join('|')})(?![\\p{L}\\p{N}])` +
    // "Co" only in a company form: "& Co", "Co.", "Co Ltd" or at the end of the party, never a person called Co.
    `|&\\s*Co(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])Co\\.|(?<![\\p{L}\\p{N}])Co\\s+(?:Ltd|Inc|Pty|Sdn|Limited)(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])Co\\s*$`,
  'iu',
);

/** Words that are never a name term on their own. */
export const NAME_STOP = new Set([
  // name particles and relationships
  'bin', 'binti', 'a_l', 'a_p', 'al', 'ap', 'anak', 'alias', 'aka', 'also', 'known',
  // common Malay name prefixes that identify nobody alone (the full name is still a term)
  'muhammad', 'abdul', 'abd', 'nur', 'noor', 'nor', 'siti', 'wan', 'nik', 'che', 'syed', 'sharifah', 'megat', 'puteri', 'tengku', 'tunku', 'ku',
  // titles
  'puan', 'datuk', 'dato', 'datin', 'paduka', 'tun', 'haji', 'hajah', 'encik', 'cik', 'tuan', 'mr', 'mrs', 'ms', 'miss', 'mdm', 'madam', 'dr', 'prof', 'professor', 'sir', 'dame', 'hon',
  // roles and case words
  'applicant', 'applicants', 'respondent', 'respondents', 'plaintiff', 'plaintiffs', 'defendant', 'defendants', 'appellant', 'appellants',
  'plaintif', 'defendan', 'perayu', 'responden', 'pemohon', 'first', 'second', 'third', 'fourth', 'fifth', 'anor', 'another', 'ors', 'others',
  'estate', 'deceased', 'late', 'matter', 'application', 'trustee', 'trustees', 'executor', 'executrix', 'administrator', 'administratrix',
  'minor', 'infant', 'child', 'next', 'friend', 'litigation', 'guardian', 'tutor', 'father', 'mother', 'sahabat', 'wakil', 'pseudonym',
  // common English and Malay words
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'his', 'her', 'its', 'are', 'was', 'not', 'all', 'any', 'one', 'two', 'new', 'old',
  'man', 'men', 'may', 'can', 'see', 'how', 'who', 'why', 'our', 'out', 'own', 'per', 'via', 'yes', 'but', 'has', 'had', 'him', 'she', 'they',
  'them', 'some', 'more', 'most', 'other', 'trading', 'suing', 'capacity', 'behalf', 'dan', 'lwn', 'lawan', 'yang', 'untuk', 'dari', 'kepada',
  'dengan', 'oleh', 'bagi', 'pihak', 'dirinya', 'lain', 'lagi', 'satu', 'dua', 'tiga', 'orang', 'seorang', 'kanak',
]);
for (const w of ORG_WORDS) for (const t of nameTokens(w)) NAME_STOP.add(t);
// Surnames that are also title words stay name terms: titles are taken off the front of a name instead.
for (const t of ['tan', 'sri', 'seri', 'toh']) NAME_STOP.delete(t);

const TRAILER_RX =
  /(?:\s*(?:&|and)\s+(?:\d+\s+)?(?:anor|another|ors|others)(?:\s+(?:appeals?|matters?|applications?|cases?))?\.?|\s*\(?\s*(?:&|and)\s+(?:\d+\s+)?other\s+(?:appeals?|matters?|applications?|proceedings?|cases?|suits?)\s*\)?|\s*\[\d{4}\][\s\S]*|\s*\((?:19|20)\d{2}\)\s+\d+[\s\S]*|\s*\(No\.?\s*\d+\))\s*$/i;

const SEPARATOR_RX = /\s+(?:v|vs|versus|lwn|lawan)\.?\s+/i;
const PREFIX_RX = /^(?:re|in\s+re|in\s+the\s+matter\s+of|in\s+the\s+estate\s+of|the\s+estate\s+of|estate\s+of|ex\s+parte|ex\s+p|application\s+by|application\s+of|dalam\s+perkara|dalam\s+hal)\s+/i;
const CAPACITY_RX =
  /,?\s+(?:as\s+(?:the\s+)?(?:sole\s+)?(?:trustees?|executors?|executrix|administrators?|administratrix|personal\s+representatives?|liquidators?|receivers?)|trading\s+as|t\/as|t\/a|suing\s+as|in\s+(?:his|her|their)\s+capacity\s+as|bagi\s+pihak|(?:the\s+)?(?:sole\s+)?proprietor\s+of)(?![\p{L}\p{N}])[\s\S]*$/iu;
const NEXT_FRIEND_RX =
  /\b(?:by|through|melalui)\s+(?:(?:his|her|their)\s+)?(?:[a-z]+\s+(?:and\s+)?)?(?:next\s+friend|litigation\s+guardian|tutor|sahabat\s+wakil|guardian\s+ad\s+litem)(?:\s+and\s+[a-z]+)?\s*,?\s+([A-Z][^()[\];]*)/u;
const PSEUDONYM_TAG_RX = /\(\s*(?:a\s+)?pseudonym\s*\)/i;

const PSEUDONYM_PARTY = [
  /^(?:[A-Z]\.?\s?){1,3}$/,
  /^[A-Z]{3}\d{2}$/,
  /^(?:Plaintiff|Applicant)\s+[A-Z]\d+\/\d{4}$/,
  /^(?:Mr|Ms|Mrs|Miss|Dr)\.?\s+[A-Z]\.?$/,
];

/** Read the owner's list of known bodies (acronyms or names), one per line or as an array. */
export const knownBodiesList = (v) => asList(v);

/** Words that mark a personal name ("bin", "a/l", "anak", "@"): a party with one is a person, whatever acronym it holds. */
const PERSON_MARKER_RX = /(?<![\p{L}\p{N}])(?:bin|binti|binte|bte|bt|a\/l|a\/p|s\/o|d\/o|anak|alias)(?![\p{L}\p{N}])|\s@\s/iu;

/** The party as a known body is written on its own: no leading "the" and no "(M)" or "(Malaysia)". */
const bodyCore = (p) => p.replace(/^the\s+/i, '').replace(/\s*\((?:M|Malaysia)\)\s*/gi, ' ').replace(/\s+/g, ' ').trim();

/**
 * True when one of the owner's known bodies names this party (A36, review F19). A known body matches the whole
 * party in any case. Inside a longer party it matches only where it cannot be part of a personal name: an
 * acronym ("MARA") letter for letter in a party not written all in capitals ("Kolej MARA Banting", never
 * "Mara binti Yusof" or "MARA BINTI YUSOF"), and a body of two or more words in any case. Never inside a party
 * with a personal-name marker such as "bin" or "a/l".
 */
function knownBodyMatch(p, kb) {
  const body = String(kb ?? '').replace(/\s+/g, ' ').trim();
  if (!body) return false;
  if (bodyCore(p).toLowerCase() === bodyCore(body).toLowerCase()) return true;
  if (PERSON_MARKER_RX.test(p)) return false;
  const src = `(?<![\\p{L}\\p{N}])${reEscape(body).replace(/\\? /g, '\\s+')}(?![\\p{L}\\p{N}])`;
  if (/\s/.test(body)) return new RegExp(src, 'iu').test(p);
  const acronym = /^[\p{L}\p{N}&.-]+$/u.test(body) && (body.match(/\p{Lu}/gu) || []).length >= 2;
  if (!acronym || isAllCaps(p)) return false;
  return new RegExp(src, 'u').test(p);
}

/** True when a party is an organisation or public body. */
export function isOrganisation(party, knownBodies = []) {
  const p = String(party ?? '').replace(/\s+/g, ' ').trim();
  if (!p) return false;
  const bare = p.replace(/^the\s+/i, '').toLowerCase();
  if (WHOLE_PARTY_BODIES.has(p.toLowerCase()) || WHOLE_PARTY_BODIES.has(bare)) return true;
  if (ORG_RX.test(p)) return true;
  return knownBodiesList(knownBodies).some((kb) => knownBodyMatch(p, kb));
}

/** True when the whole party is how a court writes an anonymised party: initials, "BZD17", "Plaintiff M70/2011". */
export function isPseudonymParty(original) {
  const p = String(original ?? '').replace(PSEUDONYM_TAG_RX, '').replace(/\s+/g, ' ').trim();
  return PSEUDONYM_PARTY.some((rx) => rx.test(p));
}

function stripTrailers(s) {
  let out = s;
  for (let i = 0; i < 6; i++) {
    const next = out.replace(TRAILER_RX, '').trim();
    if (next === out) break;
    out = next;
  }
  return out;
}

const cleanEnds = (s) => String(s).replace(/^[\s,;:(&]+|[\s,;:(&]+$/g, '').replace(/\(\s*$/, '').trim();

/** Words in a firm's or company's name that name nobody: "& Co", "& Sons", "dan Anak-Anak", "& Partners". */
const FIRM_FILLER = new Set(['co', 'son', 'sons', 'daughter', 'daughters', 'brother', 'brothers', 'bros', 'sister', 'sisters', 'family', 'keluarga',
  'anak', 'rakan', 'rakan-rakan', 'kongsi', 'partner', 'partners', 'associate', 'associates', 'company', 'companies']);

/** True when a piece of a side reads as one person's name: two or more name words, or a title and one, and no digits. */
function personLike(piece) {
  if (/\d/.test(piece)) return false;
  const titled = TITLE_RX.test(piece);
  const words = piece.replace(TITLE_RX, '').split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 7) return false;
  if (!words.every((w) => /^[\p{L}][\p{L}'’.\/-]*$/u.test(w) || w === '@')) return false;
  if (!words.some((w) => /^\p{Lu}/u.test(w))) return false;
  return words.length >= 2 || titled;
}

/** True when a company's name carries a word of its own ("Tan Holdings Sdn Bhd"), not only "& Co" or "& Sons Sdn Bhd". */
const distinctiveOrg = (piece) =>
  nameTokens(piece.replace(/-/g, ' ')).some((t) => /^\p{L}{3,}$/u.test(t) && !NAME_STOP.has(t) && !FIRM_FILLER.has(t));

/**
 * A side that joins a person and a company ("Tan Ah Kow & Tan Holdings Sdn Bhd", "Tan Ah Kow dan Tan Holdings
 * Sdn Bhd") is read as two parties, so the person stays a private party (review F5). The side is split only
 * when every piece is a person's name or a company with a word of its own: a firm such as "Zaid Ibrahim & Co",
 * "Lim Kok Wing & Sons Sdn Bhd" or "Tan & Tan Developments Bhd" stays one organisation.
 */
function splitMixedSide(tested, knownBodies) {
  if (!/\s(?:&|and|dan)\s/i.test(tested)) return null;
  const pieces = tested.split(/\s*,\s*|\s+(?:&|and|dan)\s+/i).map(cleanEnds).filter(Boolean);
  if (pieces.length < 2) return null;
  const kinds = pieces.map((piece) => {
    if (isOrganisation(piece, knownBodies)) return distinctiveOrg(piece) ? 'org' : null;
    return personLike(piece) ? 'person' : null;
  });
  if (kinds.includes(null) || !kinds.includes('org') || !kinds.includes('person')) return null;
  return pieces.map((piece, i) => ({ piece, org: kinds[i] === 'org' }));
}

function analyseParty(raw, knownBodies, role = 'party') {
  const original = cleanEnds(stripTrailers(String(raw)));
  if (!original) return [];
  const out = [];
  const pseudonymTag = PSEUDONYM_TAG_RX.test(original);
  let work = original.replace(PSEUDONYM_TAG_RX, ' ');
  // A next friend, tutor or litigation guardian named in the case name is a natural person (A22).
  const nf = work.match(NEXT_FRIEND_RX);
  if (nf) {
    const friend = cleanEnds(nf[1]);
    if (friend) out.push(...analyseParty(friend, knownBodies, 'next_friend'));
    work = work.replace(/\([^()]*\b(?:next\s+friend|litigation\s+guardian|tutor|sahabat\s+wakil|guardian\s+ad\s+litem)\b[^()]*\)/i, ' ');
    work = work.replace(NEXT_FRIEND_RX, ' ');
  }
  // Child-party tags such as "(a minor)" are not part of the name.
  work = work.replace(/\(\s*(?:a\s+|an\s+)?(?:minor|child|infant|kanak-?\s?kanak)\s*\)/gi, ' ');
  work = cleanEnds(work.replace(PREFIX_RX, '').replace(/\s+/g, ' '));
  if (!work) return out;
  // Capacity wording: the part before "as trustee", "t/a" and the like is tested as a person (A36).
  const cap = work.match(CAPACITY_RX);
  const capacity = cap ? cap[0].replace(/^,?\s+/, '') : '';
  const tested = cleanEnds(cap ? work.slice(0, cap.index) : work);
  if (!tested) return out;
  const org = isOrganisation(tested, knownBodies);
  const mixed = org ? splitMixedSide(tested, knownBodies) : null;
  const sides = mixed ?? [{ piece: tested, org }];
  const here = sides.map(({ piece, org: isOrg }) => {
    const pseudonym = !isOrg && (pseudonymTag || isPseudonymParty(piece));
    return { name: pseudonym ? piece : titleCaseIfAllCaps(piece), original: piece, org: isOrg, person: !isOrg, pseudonym, capacity, role };
  });
  out.unshift(...here);
  return out;
}

/**
 * Split a case name into parties.
 * Returns { original, display, parties: [{ name, original, org, person, pseudonym, capacity, role }],
 *           persons: [names of natural persons who are not anonymised], pseudonymous, family_form }.
 */
export function parseParties(caseName, opts = {}) {
  const knownBodies = opts.known_bodies ?? opts.knownBodies ?? [];
  const original = normalise(caseName).replace(/\n+/g, ' ');
  const result = { original, display: titleCaseIfAllCaps(original), parties: [], persons: [], pseudonymous: false, family_form: false };
  if (!original) return result;
  const whole = stripTrailers(original);
  for (const part of whole.split(/\s*;\s*/)) {
    const p = stripTrailers(part.trim());
    if (!p) continue;
    let sides = p.split(SEPARATOR_RX);
    if (sides.length === 1) {
      // "X & Y" with no "v" is how Australian family cases are named (A31). Split on "&" only then,
      // and only when the whole is not a firm or company ("Tan & Tan Sdn Bhd", "Tan & Co").
      const single = p.replace(PREFIX_RX, '');
      if (/\s&\s/.test(single) && !isOrganisation(single, knownBodies)) {
        sides = single.split(/\s+&\s+/);
        if (sides.length === 2 && sides.every((s) => s.trim() && !isOrganisation(s, knownBodies))) result.family_form = true;
      }
    }
    for (const side of sides) result.parties.push(...analyseParty(side, knownBodies));
  }
  for (const party of result.parties) {
    if (party.pseudonym) result.pseudonymous = true;
    else if (party.person) result.persons.push(party.name);
  }
  return result;
}

const ROLE_WORDS =
  '(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|pertama|kedua|ketiga)?\\s*(?:plaintiffs?|defendants?|applicants?|respondents?|appellants?|claimants?|cross-claimants?|cross-defendants?|interveners?|intervenors?|third\\s+part(?:y|ies)|plaintif|defendan|perayu|perayu-perayu|responden|pemohon|pemohon-pemohon|penentang)';
const ROLE_PAREN_RX = new RegExp(`\\(\\s*${ROLE_WORDS}[^)]*\\)`, 'gi');
const ROLE_LINE_RX = new RegExp(`^\\s*\\.*\\s*${ROLE_WORDS}\\s*(?:\\/\\s*${ROLE_WORDS})?\\s*[.:]*\\s*$`, 'i');
const ROLE_TAIL_RX = new RegExp(`\\s*\\.{0,}\\s*${ROLE_WORDS}\\s*$`, 'i');
const BLOCK_END =
  /\n\s*(?:JUDGMENT|GROUNDS\s+OF\s+JUDG(?:E)?MENT|ALASAN\s+PENGHAKIMAN|PENGHAKIMAN|CORAM|BEFORE|DI\s+HADAPAN|ORDERS?|REASONS\s+FOR\s+JUDG(?:E)?MENT|INTRODUCTION|PENDAHULUAN|JUDGE|JUDGMENT\s+OF|DATE\s+OF)\b/;

function cleanNameLine(line) {
  return cleanEnds(
    String(line)
      .replace(/\((?:[^()]*\b(?:No\.?|NRIC|I\/C|K\/P|KP|MyKad|Company|Syarikat|Registration|Pendaftaran|ABN|ACN|ROC)\b[^()]*)\)/gi, ' ')
      .replace(/\b(?:No\.?\s*)?(?:K\/P|NRIC|I\/C)\s*:?\s*[\d-]+/gi, ' ')
      .replace(/^\s*(?:\d{1,2}[.)]|\(\d{1,2}\)|[a-z][.)])\s+/i, '')
      .replace(ROLE_TAIL_RX, '')
      .replace(/\s+/g, ' '),
  );
}

/** Natural-person names from the parties blocks of a judgment (NSW "Parties:", FCA and Malaysian BETWEEN or ANTARA). */
export function partiesFromText(text, opts = {}) {
  const t = normalise(String(text ?? '').slice(0, 40000));
  const names = [];
  const add = (line) => {
    const n = cleanNameLine(line);
    if (n.length >= 2 && n.length <= 160 && /\p{L}/u.test(n) && !ROLE_LINE_RX.test(n) && !/^(?:and|dan|between|antara)$/i.test(n)) names.push(n);
  };
  const nsw = t.match(
    /(?:^|\n)\s*Parties\s*:\s*([\s\S]{0,1500}?)(?=\n\s*(?:Representation|Counsel|Solicitors|File\s+Numbers?|Publication\s+restrictions?|Decision\s+under\s+appeal|Category|Jurisdiction|Before|Hearing\s+dates?|Date\s+of\s+orders|Decision\s+date|Catchwords|Legislation\s+Cited|Cases\s+Cited|Texts\s+Cited|Medium\s+Neutral\s+Citation)\b|$)/i,
  );
  if (nsw) {
    const block = nsw[1];
    if (ROLE_PAREN_RX.test(block)) {
      ROLE_PAREN_RX.lastIndex = 0;
      for (const seg of block.split(ROLE_PAREN_RX)) for (const line of seg.split('\n')) add(line);
    } else for (const line of block.split('\n')) add(line);
    ROLE_PAREN_RX.lastIndex = 0;
  }
  const blockRx = /(?:^|\n)\s*(?:BETWEEN|ANTARA|Between\s*:)\s*:?/g;
  let m;
  let count = 0;
  while ((m = blockRx.exec(t)) && count < 3) {
    count++;
    let block = t.slice(m.index + m[0].length, m.index + m[0].length + 3000);
    const end = block.search(BLOCK_END);
    if (end > 0) block = block.slice(0, end);
    for (const rawLine of block.split('\n')) {
      for (const piece of rawLine.split(/\s+(?:AND|DAN)\s*:?\s+|^\s*(?:AND|DAN)\s*:?\s*/)) {
        if (piece && piece.trim()) add(piece);
      }
    }
  }
  for (const extra of asList(opts.parties)) for (const piece of extra.split(/\s*;\s*/)) add(piece);
  return names;
}

function splitAliases(name) {
  return String(name)
    .split(/\s+(?:@|alias|als\.?|also\s+known\s+as|a\.?k\.?a\.?)\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

const stripTitles = (name) => String(name).replace(TITLE_RX, '').trim();

/** Family names of two letters (review F4): a name word in any place of a party's name. */
export const TWO_LETTER_SURNAMES = new Set(['ng', 'ho', 'ma', 'ip', 'wu', 'yu', 'lo', 'ko', 'au', 'oh', 'ee', 'yi', 'li', 'lu', 'hu', 'xu', 'ye', 'vo', 'vu', 'ly', 'le', 'ou']);

/** Two-letter words that are everyday English or Malay, or the middle of a Chinese name ("Ah"): never a term alone. */
export const TWO_LETTER_WORDS = new Set(['no', 'on', 'do', 'to', 'an', 'ah', 'in', 'at', 'as', 'am', 'be', 'by', 'go', 'he', 'if', 'is', 'it', 'me',
  'my', 'of', 'or', 'so', 'up', 'us', 'we', 'di', 'ke', 'ni', 'tu', 'ia', 'ya', 'la', 'pa', 'al', 'ap', 'ok', 'hi', 'eh', 'ex', 'id', 'mc', 'st',
  'jr', 'sr', 'mr', 'ms', 'dr', 'en', 'pn', 'hj', 'bt', 'bn', 'de', 'da', 'du', 'el', 'ad', 're', 'vs', 'yb']);

/**
 * True when a two-letter word of a person's name is kept as a term: a known family name in any place, or the
 * first or last word of a name of two or more words ("Jo Smith", "Ng Ah Bi"), never an everyday word.
 */
function keepShortWord(w, index, count) {
  const lower = w.toLowerCase();
  if (TWO_LETTER_WORDS.has(lower) || NAME_STOP.has(lower)) return false;
  if (TWO_LETTER_SURNAMES.has(lower)) return true;
  return count >= 2 && (index === 0 || index === count - 1);
}

/**
 * The name terms a public text must not carry: every natural-person party's full name (each alias
 * too, without titles) and each name word of 3 or more letters that is not a stop word.
 * Sources: the case name, the intake "Parties" field (opts.parties), and the judgment's parties block.
 * Anonymised parties ("AB", "BZD17") are left out: the court's pseudonym may be used.
 */
export function extractPartyTerms(caseName, text = '', opts = {}) {
  const knownBodies = opts.known_bodies ?? opts.knownBodies ?? [];
  const persons = [...parseParties(caseName, { known_bodies: knownBodies }).persons];
  for (const raw of partiesFromText(text, opts)) {
    for (const party of analyseParty(raw, knownBodies)) if (party.person && !party.pseudonym) persons.push(party.name);
  }
  const full = [];
  const tokens = [];
  const seen = new Set();
  const push = (list, term) => {
    const key = normaliseName(term);
    if (!key || seen.has(key)) return;
    seen.add(key);
    list.push(term);
  };
  for (const person of persons) {
    for (const alias of splitAliases(isAllCaps(person) ? titleCaseIfAllCaps(person) : person)) {
      const bare = stripTitles(alias);
      if (!bare || !/\p{L}{2}/u.test(bare)) continue;
      push(full, bare);
      const words = bare.split(/[^\p{L}\p{N}'/]+/u).filter(Boolean);
      words.forEach((word, i) => {
        const w = word.replace(/'/g, '');
        const canon = nameTokens(w)[0];
        if (!canon || !/^\p{L}+$/u.test(w) || NAME_STOP.has(canon)) return;
        if (w.length < 2 || (w.length === 2 && !keepShortWord(w, i, words.length))) return;
        push(tokens, w);
      });
    }
  }
  return [...full, ...tokens];
}

/** The helpers behind parseParties and extractPartyTerms, so rulesHash() changes when any of them changes. */
export const PARTY_HELPERS = Object.freeze([
  analyseParty, stripTrailers, cleanEnds, splitMixedSide, personLike, distinctiveOrg, FIRM_FILLER, knownBodyMatch, PERSON_MARKER_RX, bodyCore,
  keepShortWord, TWO_LETTER_SURNAMES, TWO_LETTER_WORDS, splitAliases, stripTitles, cleanNameLine, WHOLE_PARTY_BODIES, ORG_RX,
]);
