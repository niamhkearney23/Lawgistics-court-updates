/**
 * Name normalisation for the restrictions register and for party names (amendments A22, A26).
 * Case, punctuation, hyphens and accents are ignored; Mohd, Mohamad, Mohamed, Muhammad and Muhamad
 * are one form; bin, b. and bn are one form; binti, bt, bte and binte are one form; a/l and s/o are
 * one form; a/p and d/o are one form; "Surname, Given" is read as "Given Surname".
 */
import { normalise, foldAccents, reEscape } from './normalise.js';

const CANON = new Map([
  ...['muhammad', 'mohammad', 'mohammed', 'mohamad', 'mohamed', 'muhamad', 'muhamed', 'mohd', 'muhd', 'mohamud'].map((v) => [v, 'muhammad']),
  ...['bin', 'bn', 'b'].map((v) => [v, 'bin']),
  ...['binti', 'binte', 'bint', 'bte', 'bt'].map((v) => [v, 'binti']),
  ['a/l', 'a_l'], ['s/o', 'a_l'],
  ['a/p', 'a_p'], ['d/o', 'a_p'],
]);

/** Every spelling a canonical name token can have in running text. */
const ALTS = Object.freeze({
  muhammad: ['muhammad', 'mohammad', 'mohammed', 'mohamad', 'mohamed', 'muhamad', 'muhamed', 'mohamud', 'mohd', 'muhd'],
  bin: ['bin', 'bn', 'b'],
  binti: ['binti', 'binte', 'bint', 'bte', 'bt'],
  a_l: ['a/l', 's/o'],
  a_p: ['a/p', 'd/o'],
});

/** Titles and honorifics that are not part of a name (taken off the front before a name becomes a term). */
export const TITLE_RX = /^(?:(?:tan\s+sri|puan\s+sri|toh\s+puan|datuk\s+seri|dato'?\s+seri|dato'?\s+sri|datuk\s+sri|datin\s+paduka|datuk|dato'?|datin|tun|tengku|tunku|haji|hajah|hj|hjh|mr|mrs|ms|miss|mdm|madam|dr|prof|professor|sir|dame|encik|en|puan|pn|cik|tuan|yb|yab|ybhg|yang\s+berbahagia|the\s+hon(?:ourable)?|hon)\.?\s+)+/i;

const TOKEN_RX = /(?<![\p{L}\p{N}])(?:[as]\/[lo]|[ad]\/[po])(?![\p{L}\p{N}])|[\p{L}\p{N}]+/gu;

/** The canonical tokens of a name. */
export function nameTokens(input) {
  let s = foldAccents(normalise(input)).toLowerCase().replace(/\s+/g, ' ').trim();
  const comma = s.match(/^([^,]+),\s*([^,]+)$/);
  if (comma && !/\b(?:sdn|bhd|berhad|ltd|pty|inc|limited|llp|plc)\b/.test(s)) s = `${comma[2]} ${comma[1]}`;
  const out = [];
  for (const m of s.matchAll(TOKEN_RX)) {
    const t = m[0];
    out.push(CANON.get(t) ?? t);
  }
  return out;
}

/** A name in one comparable form: lower case, no punctuation, spelling variants folded together. */
export const normaliseName = (input) => nameTokens(input).join(' ');

const SEP = '[^\\p{L}\\p{N}]{1,6}';

function tokenSource(tok) {
  const alts = ALTS[tok];
  if (alts) return `(?:${alts.map(reEscape).join('|')})`;
  return reEscape(tok);
}

/**
 * Regular expressions that find a name as whole words in running text (case-insensitive, after
 * folding accents). A name of two or more words is also looked for with its last word first, so
 * "Smith, John" in a judgment matches the term "John Smith".
 */
export function nameRegexes(term) {
  const toks = nameTokens(term);
  if (!toks.length) return [];
  const orders = [toks];
  if (toks.length >= 2) orders.push([toks[toks.length - 1], ...toks.slice(0, -1)]);
  const comma = foldAccents(normalise(term)).toLowerCase().match(/^([^,]+),\s*([^,]+)$/);
  if (comma) {
    const literal = [...nameTokensRaw(comma[1]), ...nameTokensRaw(comma[2])];
    if (literal.length) orders.push(literal);
  }
  const seen = new Set();
  const out = [];
  for (const order of orders) {
    const src = `(?<![\\p{L}\\p{N}])${order.map(tokenSource).join(SEP)}(?![\\p{L}\\p{N}])`;
    if (seen.has(src)) continue;
    seen.add(src);
    out.push(new RegExp(src, 'giu'));
  }
  return out;
}

function nameTokensRaw(s) {
  return [...String(s).matchAll(TOKEN_RX)].map((m) => CANON.get(m[0]) ?? m[0]);
}

/** Find a name in text. Returns the first match as { index, length, text } in the folded text, or null. */
export function findName(term, foldedText) {
  for (const rx of nameRegexes(term)) {
    rx.lastIndex = 0;
    const m = rx.exec(foldedText);
    if (m) return { index: m.index, length: m[0].length, text: m[0] };
  }
  return null;
}
