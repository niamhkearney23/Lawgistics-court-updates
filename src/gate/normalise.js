/**
 * Text normalisation for the legal gate (amendment A8), and the small helpers every rule shares.
 * Pure: no database, no network, no clock.
 */
import { createHash } from 'node:crypto';

const NAMED_ENTITIES = Object.freeze(
  Object.assign(Object.create(null), {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', hairsp: ' ',
    rsquo: "'", lsquo: "'", sbquo: "'", rdquo: '"', ldquo: '"', bdquo: '"', laquo: '"', raquo: '"', prime: "'", Prime: '"',
    ndash: '-', mdash: '-', minus: '-', hyphen: '-', dash: '-', hellip: '...', middot: '.', bull: '*',
    shy: '', zwj: '', zwnj: '', lrm: '', rlm: '', sect: 's ', para: '', copy: '(c)', reg: '(r)', trade: '(tm)',
    eacute: 'é', Eacute: 'É', egrave: 'è', aacute: 'á', agrave: 'à', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ',
    uuml: 'ü', ouml: 'ö', auml: 'ä', ccedil: 'ç', frac12: '1/2', frac14: '1/4', frac34: '3/4', deg: ' degrees',
  }),
);

/** Decode HTML named and numeric entities, including double-encoded ones such as "&amp;nbsp;". */
export function decodeEntities(input) {
  let s = String(input ?? '');
  for (let i = 0; i < 3 && /&(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,9});/i.test(s); i++) {
    const before = s;
    s = s.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,9});/gi, (whole, body) => {
      if (body[0] === '#') {
        const n = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return '';
        return String.fromCodePoint(n);
      }
      const named = NAMED_ENTITIES[body] ?? NAMED_ENTITIES[body.toLowerCase()];
      return named === undefined ? whole : named;
    });
    if (s === before) break;
  }
  return s;
}

/**
 * Normalise text before any rule reads it (A8): decode entities, NFKC, straight quotes and apostrophes,
 * plain hyphens, ordinary spaces, no invisible characters. Line breaks are kept (some header rules read
 * whole lines); runs of spaces and of blank lines are collapsed.
 */
export function normalise(input) {
  if (input === null || input === undefined) return '';
  let s = decodeEntities(String(input));
  s = s.normalize('NFKC');
  s = s
    .replace(/[\u2018\u2019\u201A\u201B\u02BC\u2032`\u00B4]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u00AB\u00BB]/g, '"')
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, '-')
    .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF\u200E\u200F]/g, '')
    .replace(/\u00A7\u00A7/g, 'ss ')
    .replace(/\u00A7/g, 's ')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029\u0085\f\v]/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return s;
}

/** Fold accents away (for name matching only). Changes length, so evidence is cut from the folded text. */
export const foldAccents = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}+/gu, '');

/** The words of a match, lowercased with whitespace collapsed: the part of a cond_key that names the signal. */
export const keyText = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Evidence: the matched words with up to about 80 characters either side, whitespace collapsed,
 * never more than `max` characters.
 */
export function snippet(text, index, length, max = 200) {
  const t = String(text ?? '');
  const at = Math.max(0, Math.min(index | 0, t.length));
  const len = Math.max(0, Math.min(length | 0, t.length - at));
  const mLen = Math.min(len, max);
  const budget = max - mLen;
  const before = Math.min(80, Math.floor(budget / 2), at);
  const after = Math.min(80, budget - before);
  const out = t.slice(at - before, at + mLen + after).replace(/\s+/g, ' ').trim();
  return out.length > max ? out.slice(0, max) : out;
}

/** Cut a value for evidence: whitespace collapsed, at most `max` characters. */
export const clip = (s, max = 200) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max) : t;
};

/** The sentence around a match, for quoting an order back to the drafting instructions. */
export function sentenceAround(text, index, length, max = 300) {
  const t = String(text ?? '');
  let start = index;
  while (start > 0 && index - start < max && !/[.!?\n]/.test(t[start - 1])) start--;
  let end = index + length;
  while (end < t.length && end - start < max && !/[.!?\n]/.test(t[end])) end++;
  if (end < t.length && /[.!?]/.test(t[end])) end++;
  return clip(t.slice(start, end), max);
}

/** A stable, short key: sha256 of the parts, 16 hex characters. */
export function hashKey(...parts) {
  return createHash('sha256')
    .update(parts.map((p) => (p === null || p === undefined ? '' : String(p))).join('\u001f'))
    .digest('hex')
    .slice(0, 16);
}

export const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');

/** True when the text has letters and none of them is lower case, as in Malaysian cause titles. */
export const isAllCaps = (s) => /\p{Lu}/u.test(String(s ?? '')) && !/\p{Ll}/u.test(String(s ?? ''));

const LOWER_WORDS = new Set(['v', 'vs', 'v.', 'vs.', 'lwn', 'lwn.', 'lawan', 'bin', 'binti', 'bt', 'bte', 'a/l', 'a/p', 's/o', 'd/o', 'of', 'and', 'the', 'dan', 'for', 'as', 't/a', 't/as', 'in', 'on', 'by', 'to', 'at', 'an', 'a', 'de', 'van', 'von']);

/**
 * Title-case an all-capitals cause title before testing it (A36), keeping the joining words in lower case.
 * Text that is not all capitals is returned unchanged.
 */
export function titleCaseIfAllCaps(input) {
  const s = String(input ?? '');
  if (!isAllCaps(s)) return s;
  let first = true;
  return s.replace(/[^\s]+/g, (word) => {
    const lower = word.toLowerCase();
    const bare = lower.replace(/^[("'[]+|[)"',.;:\]]+$/g, '');
    let out;
    if (!first && LOWER_WORDS.has(bare)) out = lower;
    else out = lower.replace(/\p{L}/u, (c) => c.toUpperCase());
    first = false;
    return out;
  });
}

/** Read a list that may come as an array, a JSON array string, or newline-separated text. */
export function asList(v) {
  if (v === null || v === undefined || v === '') return [];
  if (Array.isArray(v)) return v.map((x) => String(x ?? '').trim()).filter(Boolean);
  const s = String(v).trim();
  if (s.startsWith('[')) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x ?? '').trim()).filter(Boolean);
    } catch {
      /* fall through to line splitting */
    }
  }
  return s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
}

/** Escape text for use inside a RegExp. */
export const reEscape = (s) => String(s).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
