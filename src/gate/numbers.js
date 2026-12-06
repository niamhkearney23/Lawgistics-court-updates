/**
 * File numbers, citations and the FCA practice area (amendments A26, A32).
 * Numbers are compared in one form: case, spaces, dots and the difference between "of" and "/" are
 * ignored, and leading zeros in each number are dropped.
 */
import { normalise } from './normalise.js';

const LABEL_RX =
  /(?:^|\n)[ \t]*(?:File\s+(?:Number|No)\.?\(?s?\)?|File\s+Numbers|Court\s+File\s+No\.?|Case\s+(?:Number|No)\.?|Matter\s+(?:Number|No)\.?|Proceeding\s+(?:Number|No)\.?|Guaman\s+No\.?|Saman\s+Pemula\s+No\.?|Permohonan\s+No\.?|Rayuan\s+Sivil\s+No\.?|Rayuan\s+Jenayah\s+No\.?|Petisyen\s+No\.?|Petisyen\s+Perceraian\s+No\.?|Suit\s+No\.?|Originating\s+Summons\s+No\.?|Originating\s+Motion\s+No\.?|Civil\s+Appeal\s+No\.?|Civil\s+Suit\s+No\.?|Criminal\s+Appeal\s+No\.?|Divorce\s+Petition\s+No\.?|Judicial\s+Review\s+No\.?|Application\s+No\.?|Appeal\s+No\.?|Bankruptcy\s+No\.?|Winding\s+Up\s+(?:Petition\s+)?No\.?|No\.?\s+(?:Guaman|Saman\s+Pemula|Permohonan|Rayuan|Petisyen))\s*[:.]?[ \t]*([^\n]{1,200})/gi;

const NUMBER_PATTERNS = [
  // Federal Court of Australia: NSD 1234 of 2025, VID123/2025
  /(?<![A-Za-z0-9])(?:NSD|VID|QUD|WAD|SAD|TAD|ACD|NTD)\s*\d{1,5}\s*(?:of|\/)\s*\d{4}(?![0-9])/gi,
  // NSW: 2025/00123456
  /(?<![0-9/])(?:19|20)\d{2}\s*\/\s*\d{5,8}(?![0-9])/g,
  // Victoria: S ECI 2025 01234, S APCI 2025 0012, S CR 2025 0001
  /(?<![A-Za-z0-9])S\s?(?:E?CI|APCI|APCR|CR)\s?\d{4}\s?\d{4,5}(?![0-9])/g,
  // Malaysia: WA-22NCvC-123-01/2025, BA-24NCvC-12-03/2026, W-02(NCVC)(W)-1234-07/2025, JA-12BNCvC-39-08/2025
  /(?<![A-Za-z0-9])[A-Z]{1,3}-\d{2}[A-Za-z]*(?:\([A-Za-z]+\))*-\d{1,6}-\d{2}\/\d{4}(?![0-9])/g,
  // Malaysia, older and appellate forms: 02(f)-12-03/2025, 01(i)-5-02/2024
  /(?<![A-Za-z0-9])\d{2}\([a-z]\)-\d{1,6}-\d{2}\/\d{4}(?![0-9])/gi,
];

/**
 * One comparable form for a file number or a citation: upper case, letters joined, each number without
 * leading zeros between '#' marks, "of" dropped. "NSD 1234 of 2025" and "nsd1234/2025" give the same form.
 */
export function normaliseFileNumber(s) {
  const tokens = String(s ?? '').toUpperCase().match(/[A-Z]+|\d+/g) || [];
  let out = '';
  for (const t of tokens) {
    if (t === 'OF') continue;
    if (/^\d+$/.test(t)) out += `#${t.replace(/^0+(?=\d)/, '')}#`;
    else out += t;
  }
  return out;
}

/** Every file number in the header of a judgment, as written. */
export function extractFileNumbers(text) {
  const t = normalise(String(text ?? '').slice(0, 60000));
  const found = [];
  const seen = new Set();
  const add = (raw) => {
    const v = String(raw).replace(/\s+/g, ' ').trim();
    const key = normaliseFileNumber(v);
    if (!key || !/\d/.test(key) || key.length < 4 || seen.has(key)) return;
    seen.add(key);
    found.push(v);
  };
  const scan = (s) => {
    let any = false;
    for (const rx of NUMBER_PATTERNS) {
      rx.lastIndex = 0;
      for (const m of s.matchAll(rx)) {
        add(m[0]);
        any = true;
      }
    }
    return any;
  };
  for (const m of t.matchAll(LABEL_RX)) {
    const value = m[1].trim();
    if (/^(?:nil|none|n\/a|not applicable)\b/i.test(value)) continue;
    if (!scan(value)) {
      // A labelled number in a form we do not know: keep each comma or semicolon separated part with a digit.
      for (const part of value.split(/\s*[;,]\s*|\s+(?:and|dan)\s+/i)) {
        const p = part.replace(/[.\s]+$/, '').trim();
        if (/\d/.test(p) && p.length <= 60 && /^[A-Za-z0-9 ()/.\-]+$/.test(p)) add(p);
      }
    }
  }
  scan(t.slice(0, 8000));
  return found;
}

/** The FCA cover sheet's "National Practice Area", or ''. */
export function extractPracticeArea(text) {
  const m = normalise(String(text ?? '').slice(0, 30000)).match(/National\s+Practice\s+Area\s*:?\s*([^\n]{1,160})/i);
  return m ? m[1].trim() : '';
}

/** The year, court code and number of a neutral citation such as "[2026] NSWSC 1500", or null. */
export function citationParts(citation) {
  const m = String(citation ?? '').match(/\[(\d{4})\]\s+([A-Za-z][A-Za-z0-9]*)\s+(\d+)/);
  return m ? { year: Number(m[1]), code: m[2], number: Number(m[3]) } : null;
}

/** The court code in a neutral citation, or ''. */
export const citationCode = (citation) => citationParts(citation)?.code ?? '';
