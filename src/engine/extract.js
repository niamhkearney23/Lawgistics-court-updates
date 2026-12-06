/**
 * What the engine reads from a judgment's header before the gate runs: the citation, the court, the
 * decision date, the file numbers (A26), the FCA practice area (A32), the party names (A22), any
 * restriction notice, and the decision an appeal came from (A34). Pure functions.
 */
import { normalise } from '../gate/normalise.js';
import { extractFileNumbers, extractPracticeArea, extractPartyTerms, citationCode } from '../gate/index.js';

/** The neutral citation in a feed title (DESIGN, collect.js). */
export const CITATION_RX = /\[(\d{4})\]\s+([A-Za-z]+[A-Za-z0-9]*)\s+(\d+)/;
const CITATION_G = /\[(\d{4})\]\s+([A-Za-z]+[A-Za-z0-9]*)\s+(\d+)/g;

/** "[2026] FCA 12" from a title, in one spacing, or ''. */
export function citationFromTitle(title) {
  const m = CITATION_RX.exec(String(title ?? ''));
  return m ? `[${m[1]}] ${m[2]} ${m[3]}` : '';
}

/** The case name in a feed title: the title without its citation and trailing punctuation. */
export function caseNameFromTitle(title, citation) {
  let s = normalise(title).replace(/\s*\n\s*/g, ' ');
  if (citation) {
    const m = CITATION_RX.exec(s);
    if (m) s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`;
  }
  return s.replace(/\s+/g, ' ').replace(/^[\s,;:-]+|[\s,;:(-]+$/g, '').replace(/\(\s*\)$/, '').trim();
}

/** Court names for the codes the engine meets most often. Anything else is left blank for a person. */
const COURT_NAMES = Object.freeze({
  HCA: 'High Court of Australia',
  FCA: 'Federal Court of Australia',
  FCAFC: 'Federal Court of Australia (Full Court)',
  NSWSC: 'Supreme Court of New South Wales',
  NSWCA: 'New South Wales Court of Appeal',
  NSWDC: 'District Court of New South Wales',
  NSWLC: 'Local Court of New South Wales',
  NSWCATCD: 'NSW Civil and Administrative Tribunal',
  VSC: 'Supreme Court of Victoria',
  VSCA: 'Victorian Court of Appeal',
  QSC: 'Supreme Court of Queensland',
  QCA: 'Queensland Court of Appeal',
  WASC: 'Supreme Court of Western Australia',
  WASCA: 'Western Australian Court of Appeal',
});
export const courtFromCode = (code) => COURT_NAMES[String(code ?? '').toUpperCase()] ?? '';

const MONTHS = {
  january: 1, jan: 1, januari: 1, february: 2, feb: 2, februari: 2, march: 3, mar: 3, mac: 3, april: 4, apr: 4,
  may: 5, mei: 5, june: 6, jun: 6, july: 7, jul: 7, julai: 7, august: 8, aug: 8, ogos: 8, ogo: 8, september: 9, sep: 9, sept: 9,
  october: 10, oct: 10, oktober: 10, okt: 10, november: 11, nov: 11, december: 12, dec: 12, disember: 12, dis: 12,
};

/** A date written in a judgment header as YYYY-MM-DD, or ''. Accepts "3 March 2026", "03/03/2026" and "2026-03-03". */
export function parseHeaderDate(s) {
  const t = String(s ?? '').trim();
  const valid = (y, m, d) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y > 1900 && y < 2200;
  };
  const pad = (n) => String(n).padStart(2, '0');
  let m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/.exec(t);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase()];
    const y = Number(m[3]);
    const d = Number(m[1]);
    if (mo && valid(y, mo, d)) return `${y}-${pad(mo)}-${pad(d)}`;
  }
  m = /\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/.exec(t);
  if (m) {
    const mo = MONTHS[m[1].toLowerCase()];
    const y = Number(m[3]);
    const d = Number(m[2]);
    if (mo && valid(y, mo, d)) return `${y}-${pad(mo)}-${pad(d)}`;
  }
  m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
  if (m && valid(Number(m[1]), Number(m[2]), Number(m[3]))) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/.exec(t);
  if (m && valid(Number(m[3]), Number(m[2]), Number(m[1]))) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return '';
}

/** The decision date in a judgment header, or ''. */
export function extractDecisionDate(text) {
  const head = normalise(String(text ?? '').slice(0, 30000));
  const m = /(?:^|\n)[ \t]*(?:Date\s+of\s+(?:judgment|judgement|decision|orders?)|Judgment\s+date|Decision\s+date|Date\s+of\s+hearing\s+and\s+judgment|Tarikh\s+(?:keputusan|penghakiman))\s*[:.]?[ \t]*([^\n]{1,80})/i.exec(head);
  return m ? parseHeaderDate(m[1]) : '';
}

/** A publication restriction printed in the header (NSW "Publication restriction:"), or ''. */
export function extractRestrictionNotice(text) {
  const head = normalise(String(text ?? '').slice(0, 30000));
  const m = /(?:^|\n)[ \t]*(?:Publication\s+restrictions?|Non-?publication(?:\s+orders?)?|Suppression(?:\s+orders?)?|Restriction\s+on\s+publication|Sekatan\s+penerbitan)\s*:[ \t]*([^\n]{1,400})/i.exec(head);
  return m ? m[1].trim() : '';
}

/**
 * The decision an appeal came from (A34): FCAFC "Appeal from:", NSWCA "Decision under appeal:",
 * "On appeal from", MY "Rayuan daripada". Returns { citations, file_numbers, text } or null.
 */
export function extractAppealFrom(text) {
  const head = normalise(String(text ?? '').slice(0, 40000));
  const m = /(?:^|\n|\()[ \t]*(?:On\s+appeal\s+from|Appeal\s+from|Decision\s+under\s+appeal|Rayuan\s+daripada|Dalam\s+perkara\s+rayuan\s+daripada)\b\s*:?/i.exec(head);
  if (!m) return null;
  const chunk = head.slice(m.index, m.index + 900);
  const citations = [...new Set([...chunk.matchAll(CITATION_G)].map((x) => `[${x[1]}] ${x[2]} ${x[3]}`))];
  const fileNumbers = extractFileNumbers(chunk);
  if (!citations.length && !fileNumbers.length) return null;
  return { citations, file_numbers: fileNumbers, text: chunk.slice(0, 300) };
}

/** File numbers from the judgment header plus the intake field (A26), without repeats. */
export function fileNumbersFrom(text, field = '') {
  const list = [...extractFileNumbers(text)];
  const extra = String(field ?? '').trim();
  if (extra && !/^none(\s+shown)?\.?$/i.test(extra)) {
    for (const part of extra.split(/\s*[;,\n]\s*/)) {
      const p = part.trim();
      if (p && /\d/.test(p) && !list.includes(p)) list.push(p.slice(0, 80));
    }
  }
  return list;
}

/** Party names (A22): from the case name, the judgment's parties block and the intake's parties field. */
export function partyTermsFrom(caseName, text, { parties = '', known_bodies = '' } = {}) {
  const fromField = String(parties ?? '').trim();
  const body = fromField ? `${String(text ?? '')}\n\nParties: ${fromField}` : String(text ?? '');
  try {
    return extractPartyTerms(caseName, body, { parties: fromField, known_bodies });
  } catch {
    return [];
  }
}

/** Everything the header gives, for a candidate row. */
export function headerFacts({ text = '', citation = '', court = '', decision_date = '', file_numbers_field = '', case_name = '', parties = '', known_bodies = '' } = {}) {
  const code = citationCode(citation);
  const appeal = extractAppealFrom(text);
  return {
    court_code: code,
    court: String(court || '').trim() || courtFromCode(code),
    decision_date: String(decision_date || '').trim() || extractDecisionDate(text),
    practice_area: extractPracticeArea(text),
    file_numbers: fileNumbersFrom(text, file_numbers_field),
    party_terms: partyTermsFrom(case_name, text, { parties, known_bodies }),
    appeal_from: appeal ? JSON.stringify(appeal) : '',
    restriction_found: extractRestrictionNotice(text),
  };
}
