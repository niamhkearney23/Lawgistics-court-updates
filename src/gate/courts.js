/**
 * Court levels and the procedural stage they set (amendment A34, DECISIONS 7).
 * Australian levels come from the court code; Malaysian levels from the court name, because most
 * Malaysian judgments carry no neutral citation.
 */
import { citationCode } from './numbers.js';

const AU_FINAL = new Set(['HCA']);
const AU_APPEAL = new Set([
  'FCAFC', 'NSWCA', 'NSWCCA', 'VSCA', 'QCA', 'WASCA', 'SASCA', 'SASCFC', 'TASCCA', 'TASFC', 'ACTCA', 'NTCA', 'NTCCA',
  'FAMCAFC', 'FEDCFAMC1A', 'NSWCATAP', 'FWCFB', 'QCATA', 'VSCA', 'ACTSCFC', 'NSWLECAP',
]);
const AU_FIRST = new Set([
  'FCA', 'NSWSC', 'NSWDC', 'NSWLC', 'NSWLEC', 'NSWIRCOMM', 'NSWIC', 'NSWCHC', 'NSWDDT', 'VSC', 'VCC', 'VMC', 'VCHC', 'QSC', 'QDC',
  'QMC', 'QCHC', 'QCHCM', 'QLC', 'QPEC', 'WASC', 'WADC', 'WAMC', 'SASC', 'SADC', 'SAMC', 'SAYC', 'SAET', 'SAERDC', 'TASSC',
  'TASMC', 'ACTSC', 'ACTMC', 'NTSC', 'NTLC', 'FEDCFAMC2G', 'FEDCFAMC1F', 'FEDCFAMC2F', 'FAMCA', 'FCWA', 'FCWAM', 'FCCA', 'FMCA',
  'FMCAFAM', 'VCAT', 'QCAT', 'WASAT', 'AAT', 'AATA', 'ART', 'ARTA', 'FWC', 'NCAT', 'ACAT', 'NTCAT', 'TASCAT', 'SACAT', 'VCHC',
  'NSWMHRT', 'IRC', 'AIRC', 'NNTT', 'COPYRT', 'ACOMPT', 'ADT',
]);

const MY_CODES = { MYFC: 'final', MYFCC: 'final', MYCA: 'appeal_decided', MYHC: 'decided_first' };

/**
 * 'final', 'appeal_decided', 'decided_first', or null when the level cannot be told.
 * courtCode may be a bare code or a neutral citation.
 */
export function courtLevel(edition, courtCode, courtName) {
  const raw = String(courtCode ?? '').trim();
  const code = (citationCode(raw) || raw).replace(/\s+/g, '').toUpperCase();
  const name = String(courtName ?? '').replace(/\s+/g, ' ').trim();
  const ed = String(edition ?? '').toUpperCase();

  if (ed !== 'AU') {
    if (MY_CODES[code]) return MY_CODES[code];
    if (/\b(?:Federal\s+Court\s+of\s+Malaysia|Mahkamah\s+Persekutuan)\b/i.test(name)) return 'final';
    if (ed === 'MY' && /^Federal\s+Court\b/i.test(name) && !/Australia/i.test(name)) return 'final';
    if (/\b(?:Court\s+of\s+Appeal|Mahkamah\s+Rayuan)\b/i.test(name)) return 'appeal_decided';
    if (/\b(?:High\s+Court|Mahkamah\s+Tinggi|Sessions|Sesyen|Magistrates?'?|Majistret|Industrial\s+Court|Mahkamah\s+Perusahaan|Tribunal|Mahkamah\s+Syariah|Syariah\s+Court|Court\s+for\s+Children|Mahkamah\s+Bagi\s+Kanak)/i.test(name)) {
      return 'decided_first';
    }
    if (ed === 'MY') return null;
  }

  if (code) {
    if (AU_FINAL.has(code)) return 'final';
    if (AU_APPEAL.has(code)) return 'appeal_decided';
    if (AU_FIRST.has(code)) return 'decided_first';
    if (/CAT(?!AP)[A-Z]*$/.test(code) || /^NCAT/.test(code)) return 'decided_first';
  }
  if (name) {
    if (/\bHigh\s+Court\s+of\s+Australia\b/i.test(name)) return 'final';
    if (/\b(?:Court\s+of\s+Appeal|Full\s+Court|Court\s+of\s+Criminal\s+Appeal|Appeal\s+Panel|Full\s+Bench|Appeal\s+Division|Division\s+1\s+\(Appellate\))\b/i.test(name)) return 'appeal_decided';
    if (/\b(?:Supreme\s+Court|District\s+Court|County\s+Court|Local\s+Court|Magistrates'?\s+Court|Tribunal|Commission|Federal\s+Court|Federal\s+Circuit|Family\s+Court|Children'?s\s+Court|Coroners?'?\s+Court|Land\s+and\s+Environment\s+Court|Industrial\s+Relations)\b/i.test(name)) {
      return 'decided_first';
    }
  }
  return null;
}

/**
 * The procedural stage set from the court, never from the AI (A34):
 * 'final', 'appeal_decided', 'decided_first', 'appeal_pending' (below the final court with an appeal
 * pending), or 'unknown'.
 */
export function stageFromCourt(edition, courtCode, courtName, { appealPending = false } = {}) {
  const level = courtLevel(edition, courtCode, courtName);
  if (!level) return 'unknown';
  if (appealPending && level !== 'final') return 'appeal_pending';
  return level;
}

/** How settled each stage is, for comparing the article's stage with the court's. Higher is more settled. */
export const STAGE_FINALITY = Object.freeze({
  allegation: 0,
  ongoing: 0,
  unknown: 0,
  appeal_pending: 1,
  decided_first: 2,
  appeal_decided: 3,
  final: 4,
});
