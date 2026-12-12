// The legal gate: every rule trips on what it should and stays quiet on the near miss.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  runGate,
  RULES,
  ALL_STAGES,
  SEVERITY_RANK,
  rulesHash,
  normalise,
  publicSurface,
  surfaceHash,
  parseParties,
  extractPartyTerms,
  extractFileNumbers,
  normaliseFileNumber,
  extractPracticeArea,
  courtLevel,
  stageFromCourt,
  normaliseName,
  aiInstructions,
  hideCaseName,
} from '../src/gate/index.js';
import { FLAG_TYPES } from '../src/constants.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NOW = new Date('2026-12-06T00:00:00Z');
const PAD = '\nThe court considered the contract, the correspondence and the evidence of both companies at length.'.repeat(30);

const cand = (text, meta = {}, extra = {}) =>
  runGate({ edition: 'MY', stage: 'candidate', meta, text: `${text}${PAD}`, now: NOW, ...extra });
const art = (article, extra = {}) =>
  runGate({ edition: 'MY', stage: 'article', meta: {}, text: '', article: { candidate_id: 1, ...article }, source: { permission: 'auto_allowed', kind: 'rss' }, now: NOW, ...extra });
const find = (r, id) => r.findings.filter((f) => f.rule_id === id);
const has = (r, id, severity) => find(r, id).some((f) => !severity || f.severity === severity);
const daysBefore = (n) => new Date(NOW.getTime() - n * 86400000).toISOString().slice(0, 10);

/* ---------------------------------------------------------------- the rule list */

test('RULES: shape, flag types, basis wording, instructions and copy', () => {
  const ids = new Set();
  const sticky = new Set([
    'SUPPRESSION', 'FAMILY', 'CHILD_COURT', 'CHILD_MENTION', 'SEXUAL', 'CRIMINAL', 'CRIMINAL_MENTION', 'PROTECTED', 'TRIBUNAL',
    'APPEAL_PENDING', 'PSEUDONYM', 'SENSITIVE_3R', 'CONTEMPT', 'REGISTER', 'SOURCE', 'NO_TEXT', 'NO_JUDGMENT_GATE',
    'RESTRICTED_PROCEEDING', 'MY_REPORT_PRIVILEGE', 'GATE_ERROR',
  ]);
  const notSticky = new Set(['PII_DRAFT', 'NAME_IN_DRAFT', 'HONORIFIC_NAME', 'GUILT_WORDS', 'FIRST_INSTANCE', 'INTERLOCUTORY', 'AI_DRAFT']);
  for (const r of RULES) {
    assert.ok(!ids.has(r.id), `duplicate ${r.id}`);
    ids.add(r.id);
    assert.ok(Array.isArray(r.editions) && r.editions.length, r.id);
    assert.ok(r.stages.every((s) => ALL_STAGES.includes(s)), r.id);
    assert.ok(SEVERITY_RANK[r.severity], `${r.id} severity`);
    assert.ok(FLAG_TYPES[r.flag_type], `${r.id} flag type ${r.flag_type}`);
    assert.equal(typeof r.sticky, 'boolean', r.id);
    assert.ok(r.basis.endsWith('to confirm with a lawyer'), `${r.id} basis`);
    for (const b of r.basis_detail) assert.equal(b.confidence, 'to confirm with a lawyer', r.id);
    if (r.severity === 'block') assert.ok(r.ai_instruction, `${r.id} is a block rule with no ai_instruction`);
    for (const copy of [r.message, r.description, r.ai_instruction ?? '', r.basis, r.severity_note]) {
      assert.ok(!/[–—]/.test(copy), `${r.id} copy has a dash: ${copy}`);
      assert.ok(!/\bindependent\b/i.test(copy), r.id);
    }
    assert.equal(typeof r.check, 'function', r.id);
    if (sticky.has(r.id)) assert.equal(r.sticky, true, `${r.id} must be sticky`);
    if (notSticky.has(r.id)) assert.equal(r.sticky, false, `${r.id} must not be sticky`);
  }
  for (const id of [...sticky, ...notSticky, 'PRIVATE_PARTY', 'DEFAMATION_CASE', 'STAGE_LEVEL', 'IMAGE_IDENTITY']) assert.ok(ids.has(id), `missing ${id}`);
  assert.ok(ids.has('IMAGE_IDENTITY') && RULES.find((r) => r.id === 'IMAGE_IDENTITY').flag_type === 'image_identity');
});

test('RULES: no basis cites a statute the research found does not exist, or one that was repealed', () => {
  // The research (legal-my.json) found no Malaysian contempt statute and no provision protecting adult sexual
  // offence complainants; the Criminal Law (Sexual Offences) Act 1978 (Qld) was repealed in 2025.
  for (const r of RULES) {
    const text = [r.basis, ...r.basis_detail.flatMap((b) => [b.instrument, b.provision, b.note])].join(' | ');
    assert.doesNotMatch(text, /Contempt of Court Act/i, `${r.id} cites a Malaysian contempt statute`);
    assert.doesNotMatch(text, /\b263A\b/, `${r.id} cites a complainant provision the research did not find`);
    if (/Criminal Law \(Sexual Offences\) Act 1978/.test(text)) assert.match(text, /repealed/, `${r.id} cites the repealed Qld Act as current`);
  }
});

test('the gate files hold no model identifiers and no dashes in copy', () => {
  for (const f of ['src/gate/index.js', 'src/gate/rules.js', 'src/gate/parties.js', 'src/gate/names.js', 'src/gate/normalise.js', 'src/gate/numbers.js', 'src/gate/courts.js', 'src/gate/surface.js', 'scripts/gate.js']) {
    const src = readFileSync(`${ROOT}${f}`, 'utf8');
    assert.ok(!/claude-|\bopus\b|\bsonnet\b|\bhaiku\b|gpt-/i.test(src), `${f} names a model`);
    assert.ok(!/[–—]/.test(src), `${f} has an em or en dash`);
  }
});

/* ---------------------------------------------------------------- normalisation (A8) */

test('normalise: entities, curly quotes, spaces and section signs', () => {
  assert.equal(normalise('Children&#8217;s Court'), "Children's Court");
  assert.equal(normalise('Children’s Court'), "Children's Court");
  assert.equal(normalise('custody of the&nbsp;children'), 'custody of the children');
  assert.equal(normalise('custody of the children'), 'custody of the children');
  assert.equal(normalise('a&amp;nbsp;b'), 'a b');
  assert.equal(normalise('§ 37AF'), 's 37AF');
  assert.equal(normalise('line one\r\n\r\n\r\n\r\nline two'), 'line one\n\nline two');
  assert.equal(normalise('zero​width'), 'zerowidth');
  assert.equal(normalise(null), '');
});

test('A8 cases trip the rules after normalising', () => {
  assert.ok(has(cand("Heard in the Children’s Court at Parramatta."), 'CHILD_COURT', 'block'));
  assert.ok(has(cand('Heard in the Children&#8217;s Court at Parramatta.'), 'CHILD_COURT', 'block'));
  assert.ok(has(cand('The mother sought custody of the&nbsp;children.'), 'FAMILY', 'block'));
  assert.ok(has(cand('An order was made under s. 37AF of the Act.'), 'SUPPRESSION', 'block'));
  assert.ok(has(cand('An order was made under section 37AF of the Act.'), 'SUPPRESSION', 'block'));
  assert.ok(has(cand('An order was made under §37AF.'), 'SUPPRESSION', 'block'));
});

/* ---------------------------------------------------------------- NO_TEXT and SOURCE */

test('NO_TEXT: short, missing or truncated text blocks; full text does not', () => {
  const short = runGate({ edition: 'MY', stage: 'candidate', meta: {}, text: 'Only a summary.', candidate: { id: 1, text_status: 'full' }, now: NOW });
  assert.ok(has(short, 'NO_TEXT', 'block'));
  const none = runGate({ edition: 'MY', stage: 'candidate', meta: {}, text: '', candidate: { id: 1, text_status: 'none' }, now: NOW });
  assert.ok(has(none, 'NO_TEXT', 'block'));
  const truncated = runGate({ edition: 'MY', stage: 'candidate', meta: {}, text: PAD, candidate: { id: 1, text_status: 'truncated' }, now: NOW });
  assert.ok(find(truncated, 'NO_TEXT')[0].message.includes('read limit'));
  const full = runGate({ edition: 'MY', stage: 'candidate', meta: {}, text: PAD, candidate: { id: 1, text_status: 'full' }, source: { permission: 'auto_allowed', kind: 'rss' }, now: NOW });
  assert.ok(!has(full, 'NO_TEXT'));
  assert.ok(PAD.length >= 2000);
});

test('SOURCE: permission not recorded or refused blocks; an allowed source does not', () => {
  const base = { edition: 'MY', stage: 'candidate', meta: {}, text: PAD, candidate: { id: 1, text_status: 'full' }, now: NOW };
  assert.ok(has(runGate({ ...base, source: { key: 'x', permission: 'not_recorded', kind: 'manual' } }), 'SOURCE', 'block'));
  assert.ok(has(runGate({ ...base, source: { key: 'x', permission: 'refused', kind: 'manual' } }), 'SOURCE', 'block'));
  assert.ok(has(runGate({ ...base, source: { key: 'x', permission: 'person_only', kind: 'rss' } }), 'SOURCE', 'block'));
  assert.ok(has(runGate({ ...base, source: null }), 'SOURCE', 'block'));
  assert.ok(!has(runGate({ ...base, source: { key: 'x', permission: 'auto_allowed', kind: 'rss' } }), 'SOURCE'));
  assert.ok(!has(runGate({ ...base, source: { key: 'x', permission: 'person_only', kind: 'manual' } }), 'SOURCE'));
  // Nothing collected: no candidate, no linked article, so no source to check.
  assert.ok(!has(runGate({ ...base, candidate: null }), 'SOURCE'));
});

/* ---------------------------------------------------------------- REGISTER (A10, A26) */

const restriction = (over = {}) => ({ id: 1, edition: 'MY', case_ref: '', terms: '', order_text: 'Non-publication order of 1 May 2026 covering the plaintiff.', received_at: '2026-05-01', expires_at: null, ...over });

test('REGISTER: terms, names in other forms, and words of a term', () => {
  const r1 = cand('The evidence of Smith, John was accepted.', {}, { restrictions: [restriction({ terms: '["John Smith"]' })] });
  const f = find(r1, 'REGISTER');
  assert.equal(f.length, 1);
  assert.equal(f[0].severity, 'block');
  assert.ok(f[0].message.startsWith('Matches a restriction recorded on 2026-05-01: Non-publication order'));
  assert.ok(has(cand('Muhammad Faruq b. Basuri gave evidence.', {}, { restrictions: [restriction({ terms: 'Mohd Faruq bin Basuri' })] }), 'REGISTER', 'block'));
  assert.ok(has(cand('Siti bt Ahmad gave evidence.', {}, { restrictions: [restriction({ terms: 'Siti binti Ahmad' })] }), 'REGISTER', 'block'));
  assert.ok(has(cand('Raj s/o Kumar gave evidence.', {}, { restrictions: [restriction({ terms: 'Raj a/l Kumar' })] }), 'REGISTER', 'block'));
  const token = cand('Mr Basuri gave evidence.', {}, { restrictions: [restriction({ terms: 'Faruq Basuri' })] });
  assert.ok(has(token, 'REGISTER', 'lawyer'));
  assert.ok(!has(token, 'REGISTER', 'block'));
  assert.ok(!has(cand('The bank gave evidence.', {}, { restrictions: [restriction({ terms: 'Faruq Basuri' })] }), 'REGISTER'));
});

test('REGISTER: citations and file numbers match after normalising, even with no terms', () => {
  const nsw = { edition: 'AU', case_ref: '2025/00123456' };
  assert.ok(has(cand('', { file_numbers: ['2025/123456'] }, { edition: 'AU', restrictions: [restriction(nsw)] }), 'REGISTER', 'block'));
  assert.ok(has(cand('File Number(s): 2025 / 00123456', {}, { edition: 'AU', restrictions: [restriction(nsw)] }), 'REGISTER', 'block'));
  assert.ok(has(cand('', { citation: '[2026] NSWSC 1500' }, { edition: 'AU', restrictions: [restriction({ edition: 'AU', case_ref: '[2026] nswsc 1500' })] }), 'REGISTER', 'block'));
  assert.ok(has(cand('', { file_numbers: ['NSD1234/2025'] }, { edition: 'AU', restrictions: [restriction({ edition: 'AU', case_ref: 'NSD 1234 of 2025' })] }), 'REGISTER', 'block'));
  assert.ok(!has(cand('', { file_numbers: ['NSD1235/2025'] }, { edition: 'AU', restrictions: [restriction({ edition: 'AU', case_ref: 'NSD 1234 of 2025' })] }), 'REGISTER'));
});

test('REGISTER: removed and expired entries are ignored, and another edition\'s only on a written article; no now keeps an expiry live', () => {
  const text = 'John Smith gave evidence.';
  assert.ok(!has(cand(text, {}, { restrictions: [restriction({ terms: 'John Smith', removed_at: '2026-06-01' })] }), 'REGISTER'));
  assert.ok(!has(cand(text, {}, { restrictions: [restriction({ terms: 'John Smith', expires_at: '2026-06-01' })] }), 'REGISTER'));
  // Review F13: a judgment is held by an entry of any edition; a written article keeps to its own edition's entries.
  assert.ok(has(cand(text, {}, { restrictions: [restriction({ terms: 'John Smith', edition: 'AU' })] }), 'REGISTER', 'block'));
  assert.ok(!has(art({ title: 'John Smith gave evidence' }, { restrictions: [restriction({ terms: 'John Smith', edition: 'AU' })] }), 'REGISTER'));
  assert.ok(has(art({ title: 'John Smith gave evidence' }, { restrictions: [restriction({ terms: 'John Smith' })] }), 'REGISTER', 'block'));
  assert.ok(has(cand(text, {}, { restrictions: [restriction({ terms: 'John Smith', expires_at: '2027-06-01' })] }), 'REGISTER'));
  assert.ok(has(cand(text, {}, { now: undefined, restrictions: [restriction({ terms: 'John Smith', expires_at: '2026-06-01' })] }), 'REGISTER'));
});

test('REGISTER cond_key: a second restriction with the same term, or a changed order, gives a new key', () => {
  const text = 'John Smith gave evidence.';
  const k1 = find(cand(text, {}, { restrictions: [restriction({ id: 1, terms: 'John Smith' })] }), 'REGISTER')[0].cond_key;
  const both = find(cand(text, {}, { restrictions: [restriction({ id: 1, terms: 'John Smith' }), restriction({ id: 2, terms: 'John Smith' })] }), 'REGISTER');
  assert.equal(both.length, 2);
  assert.notEqual(both[0].cond_key, both[1].cond_key);
  assert.ok(both.some((f) => f.cond_key === k1));
  const k3 = find(cand(text, {}, { restrictions: [restriction({ id: 1, terms: 'John Smith', order_text: 'A fresh order.' })] }), 'REGISTER')[0].cond_key;
  assert.notEqual(k1, k3);
});

test('REGISTER: a release entry checks what is written, not the judgment it was made for', () => {
  const rel = restriction({ id: 9, case_ref: '[2026] MLJU 5', terms: 'Siti Aminah', candidate_id: 7 });
  const atCandidate = runGate({ edition: 'MY', stage: 'candidate', meta: { citation: '[2026] MLJU 5' }, text: `Siti Aminah gave evidence.${PAD}`, candidate: { id: 7, text_status: 'full' }, source: { permission: 'auto_allowed', kind: 'rss' }, restrictions: [rel], now: NOW });
  assert.ok(!has(atCandidate, 'REGISTER'));
  const clean = art({ candidate_id: 7, case_ref: '[2026] MLJU 5', title: 'Buyer wins deposit back' }, { meta: { citation: '[2026] MLJU 5' }, text: `Siti Aminah gave evidence.${PAD}`, restrictions: [rel] });
  assert.ok(!has(clean, 'REGISTER'));
  const named = art({ candidate_id: 7, case_ref: '[2026] MLJU 5', title: 'Siti Aminah wins deposit back' }, { meta: { citation: '[2026] MLJU 5' }, restrictions: [rel] });
  assert.ok(has(named, 'REGISTER', 'block'));
  // Another candidate in the same matter is still checked against it.
  assert.ok(has(runGate({ edition: 'MY', stage: 'candidate', meta: { citation: '[2026] MLJU 5' }, text: PAD, candidate: { id: 8, text_status: 'full' }, source: { permission: 'auto_allowed', kind: 'rss' }, restrictions: [rel], now: NOW }), 'REGISTER'));
});

/* ---------------------------------------------------------------- SUPPRESSION (A27) */

test('SUPPRESSION trips on orders and closed hearings, in English and Bahasa Malaysia', () => {
  for (const s of [
    'The confidential annexure shall not be published.',
    'A suppression order was made.',
    'There is a non-publication order in force.',
    'The court sat in camera.',
    'Publication of the name of the witness is prohibited.',
    'It is an offence to publish the name.',
    'The respondent is restrained from publishing the report.',
    'Perintah larangan bersuara dikeluarkan dan maklumat itu tidak boleh disiarkan.',
    'Pendengaran secara tertutup.',
    'This judgment is subject to a non-publication order made on 3 May 2026.',
    'An order under Pt VAA of the Act.',
  ]) assert.ok(has(cand(s), 'SUPPRESSION', 'block'), s);
});

test('SUPPRESSION near misses: the NSW Nil header, published judgments, chambers, "subject to" without an order', () => {
  for (const s of [
    'Publication restriction:\nNil',
    'Publication restriction: Nil',
    'Publication restrictions: None',
    'The judgment was published on the court website.',
    'Permohonan ini didengar dalam kamar.',
    'This judgment is subject to the usual rules on costs and interest, as the parties agreed at the hearing in March.',
    'Not Restricted',
  ]) assert.ok(!has(cand(s), 'SUPPRESSION'), s);
});

test('SUPPRESSION: a real NSW header restriction, a Victorian "Restricted" line, and an intake notice', () => {
  const r = cand('Publication restriction: Suppression order under s 7 made on 3 May 2026');
  assert.ok(find(r, 'SUPPRESSION').some((f) => f.message.startsWith('The judgment header lists a publication restriction')));
  assert.ok(has(cand('Publication restriction:\n'), 'SUPPRESSION'), 'an empty header value blocks');
  assert.ok(has(cand('SUPREME COURT OF VICTORIA\nRestricted\nS ECI 2025 01234'), 'SUPPRESSION'));
  assert.ok(has(cand('', { restriction_notice: 'Order under s 37AF covering the second witness' }), 'SUPPRESSION'));
  assert.ok(!has(cand('', { restriction_notice: 'Nil' }), 'SUPPRESSION'));
  const ai = find(cand('The annexure shall not be published. Other words follow.'), 'SUPPRESSION')[0].ai_instruction;
  assert.ok(ai.startsWith('Leave out everything the order covers: "'));
  assert.ok(ai.includes('The annexure shall not be published.'));
});

/* ---------------------------------------------------------------- FAMILY, CHILD_COURT, CHILD_MENTION */

test('FAMILY: codes, statutes, Malaysian terms; FedCFamC2G is not family', () => {
  assert.ok(has(cand('', { citation: '[2026] FedCFamC1F 100' }, { edition: 'AU' }), 'FAMILY', 'block'));
  assert.ok(has(cand('', { citation: '[2026] FCWA 10' }, { edition: 'AU' }), 'FAMILY', 'block'));
  assert.ok(!has(cand('', { citation: '[2026] FedCFamC2G 100' }, { edition: 'AU' }), 'FAMILY'));
  assert.ok(has(cand('Orders under the Family Law Act 1975 (Cth).'), 'FAMILY', 'block'));
  assert.ok(has(cand('The wife claimed harta sepencarian.'), 'FAMILY', 'block'));
  assert.ok(has(cand('A petisyen perceraian was filed.'), 'FAMILY', 'block'));
  assert.ok(has(cand('', { court: 'Family Court of Western Australia' }, { edition: 'AU' }), 'FAMILY', 'block'));
  assert.ok(!has(cand('', { court: 'Federal Circuit and Family Court of Australia (Division 2)' }, { edition: 'AU' }), 'FAMILY'));
  assert.ok(has(cand('', { court: 'Federal Circuit and Family Court of Australia (Division 1)' }, { edition: 'AU' }), 'FAMILY'));
  assert.ok(has(cand('', { case_name: 'Smith & Jones' }, { edition: 'AU' }), 'FAMILY', 'lawyer'));
  assert.ok(!has(cand('', { case_name: 'Tan & Tan Sdn Bhd v Lee Holdings Sdn Bhd' }), 'FAMILY'));
  assert.ok(!has(cand('The bank had custody of the documents.'), 'FAMILY'));
  assert.ok(!has(cand('Section 121 of the Land Code applies.'), 'FAMILY'));
  assert.ok(has(cand('Section 121 applies. The Family Law Act governs.'), 'FAMILY'));
});

test('CHILD_COURT: courts, statutes, codes and case names', () => {
  assert.ok(has(cand('The matter was heard in the Court for Children.'), 'CHILD_COURT', 'block'));
  assert.ok(has(cand('Under the Child Act 2001.'), 'CHILD_COURT', 'block'));
  assert.ok(has(cand('', { citation: '[2026] NSWChC 4', case_name: 'Re Jayden' }, { edition: 'AU' }), 'CHILD_COURT', 'block'));
  assert.ok(has(cand('', { case_name: 'Re a Child' }, { edition: 'AU' }), 'CHILD_COURT', 'block'));
  assert.ok(!has(cand('The children of the deceased gave evidence about the court of appeal.'), 'CHILD_COURT'));
});

test('CHILD_MENTION: a bare "the children" is warn; a minor signal is redact; adults are not caught', () => {
  const bare = cand('The deceased left a widow and the children.');
  assert.ok(has(bare, 'CHILD_MENTION', 'warn'));
  assert.ok(!has(bare, 'CHILD_MENTION', 'redact'));
  for (const s of [
    'The plaintiff, a 15-year-old, was injured.',
    'The boy, aged 9, was a passenger.',
    'Mangsa berumur 14 tahun.',
    'She was a student at a secondary school.',
    'He was in Tingkatan 3.',
    'The kanak-kanak was present.',
    'The minor was represented by her father.',
    'She was born in 2015.',
  ]) assert.ok(has(cand(s), 'CHILD_MENTION', 'redact'), s);
  assert.ok(has(cand('', { case_name: 'Lee Mei (a minor) v Hospital Pakar Sdn Bhd' }), 'CHILD_MENTION', 'redact'));
  assert.ok(has(cand('', { case_name: 'X (by his tutor Y) v State of New South Wales' }, { edition: 'AU' }), 'CHILD_MENTION', 'redact'));
  for (const s of [
    'The childcare centre lost its licence.',
    'The plaintiff, aged 45, was injured.',
    'A minor breach of the lease.',
    'She was born in 1970.',
    'He was a pupil in chambers and later a pupil master.',
  ]) assert.ok(!has(cand(s), 'CHILD_MENTION', 'redact'), s);
  assert.ok(!has(cand('The childcare centre lost its licence.'), 'CHILD_MENTION'));
});

test('CHILD_MENTION: a bare mention becomes redact beside another child, family or sexual finding', () => {
  const r = cand('The children were present. Orders were made under the Family Law Act 1975.', {}, { edition: 'AU' });
  assert.ok(has(r, 'CHILD_MENTION', 'redact'));
  const fromCandidate = art({ what_happened: 'The children lived with their mother.' }, { findingsSoFar: [{ rule_id: 'cand:SEXUAL', flag_type: 'sexual_offence', severity: 'block' }] });
  assert.ok(has(fromCandidate, 'CHILD_MENTION', 'redact'));
});

test('A33: the Malay sentence trips SEXUAL, CHILD_MENTION (redact) and CRIMINAL_MENTION', () => {
  const r = cand('OKT didakwa merogol mangsa berumur 14 tahun di bawah seksyen 376 Kanun Keseksaan.');
  assert.ok(has(r, 'SEXUAL', 'block'));
  assert.ok(has(r, 'CHILD_MENTION', 'redact'));
  assert.ok(has(r, 'CRIMINAL_MENTION', 'lawyer'));
  assert.equal(r.worst, 'block');
});

/* ---------------------------------------------------------------- SEXUAL, CRIMINAL, PROTECTED */

test('SEXUAL trips and near misses (A33, A35)', () => {
  for (const s of ['An indecent assault was alleged.', 'The accused was charged with mencabul kehormatan.', 'He outraged her modesty.', 'He was convicted under section 354 of the Penal Code.', 'Online grooming of a child.', 'Crimes Act 1900 (NSW) s 578A.'])
    assert.ok(has(cand(s, {}, { edition: s.includes('578A') ? 'AU' : 'MY' }), 'SEXUAL', 'block'), s);
  for (const s of ['The oilseed rape crop failed.', 'He was dismissed over his grooming standards at work.', 'The rapeseed contract was valid.', 'Section 376 of the National Land Code applies.'])
    assert.ok(!has(cand(s), 'SEXUAL'), s);
});

test('CRIMINAL case names (A32) and their near misses', () => {
  for (const name of [
    'Public Prosecutor v Tan Ah Kow', 'PP v Lim', 'Pendakwa Raya lwn Ahmad bin Ali', 'Ahmad bin Ali lwn Pendakwa Raya', 'Ahmad bin Ali v PP',
    'R v Smith', 'The King v Jones', 'Smith v The Queen', 'Smith v R', 'DPP (Cth) v Nguyen', 'CDPP v Nguyen', 'Director of Public Prosecutions (Vic) v Lee',
    'State of Western Australia v Smith', 'Smith v The State of Western Australia', 'Tasmania v Brown', 'Police v Smith', 'Smith v Police',
    'Regina v Smith', 'Pendakwa Syarie lwn Ali',
  ]) assert.ok(has(cand('', { case_name: name }, { edition: 'AU' }), 'CRIMINAL', 'block'), name);
  for (const name of ['Smith v Western Australian Planning Commission', 'Police Association of NSW v Smith', 'PR v SR Vision Sdn Bhd', 'Rex Holdings Pty Ltd v Smith'])
    assert.ok(!has(cand('', { case_name: name }, { edition: 'AU' }), 'CRIMINAL'), name);
  assert.ok(has(cand('', { citation: '[2026] NSWCCA 10' }, { edition: 'AU' }), 'CRIMINAL'));
  assert.ok(has(cand('', { practice_area: 'Federal Crime and Related Proceedings' }, { edition: 'AU' }), 'CRIMINAL'));
});

test('CRIMINAL_MENTION trips on charges and sentences, not on duties', () => {
  assert.ok(has(cand('He was convicted of fraud and sentenced to two years.'), 'CRIMINAL_MENTION', 'lawyer'));
  assert.ok(has(cand('Tertuduh telah disabitkan.'), 'CRIMINAL_MENTION'));
  assert.ok(!has(cand('The trustee was charged with the duty of managing the fund.'), 'CRIMINAL_MENTION'));
  assert.ok(!has(cand('The okt in lower case is not the abbreviation.'), 'CRIMINAL_MENTION'));
});

test('PROTECTED: protection visas in Australia only; FedCFamC2G alone is not protected (A35)', () => {
  assert.ok(has(cand('The applicant sought a protection visa.', {}, { edition: 'AU' }), 'PROTECTED', 'block'));
  assert.ok(!has(cand('The applicant sought a protection visa.', {}, { edition: 'MY' }), 'PROTECTED'));
  assert.ok(has(cand('The witness was a victim of trafficking in persons.'), 'PROTECTED', 'block'));
  assert.ok(!has(cand('A general protections claim under the Fair Work Act.', { citation: '[2026] FedCFamC2G 55' }, { edition: 'AU' }), 'PROTECTED'));
  assert.ok(has(cand('A review under the Migration Act 1958.', { citation: '[2026] FedCFamC2G 55' }, { edition: 'AU' }), 'PROTECTED'));
});

/* ---------------------------------------------------------------- tribunals and restricted proceedings */

test('RESTRICTED_PROCEEDING blocks guardianship, coronial and DV proceedings; TRIBUNAL holds passing mentions', () => {
  assert.ok(has(cand('', { citation: '[2026] NSWCATGD 12' }, { edition: 'AU' }), 'RESTRICTED_PROCEEDING', 'block'));
  assert.ok(!has(cand('A dispute about a lease.', { citation: '[2026] NSWCATAD 12' }, { edition: 'AU' }), 'RESTRICTED_PROCEEDING'));
  assert.ok(has(cand('A Working with Children Check clearance.', { citation: '[2026] NSWCATAD 12' }, { edition: 'AU' }), 'RESTRICTED_PROCEEDING'));
  assert.ok(has(cand('', { case_name: 'Inquest into the death of John Brown' }, { edition: 'AU' }), 'RESTRICTED_PROCEEDING'));
  assert.ok(has(cand('An application under the Family Violence Protection Act 2008.', {}, { edition: 'AU' }), 'RESTRICTED_PROCEEDING'));
  assert.ok(has(cand('There was a history of domestic violence.'), 'TRIBUNAL', 'lawyer'));
  assert.ok(!has(cand('The contract was terminated for breach.'), 'TRIBUNAL'));
});

test('TRIBUNAL: suicide is warn with its instruction, and block in coronial proceedings (A35)', () => {
  const ins = find(cand('The policy excluded suicide within 13 months.'), 'TRIBUNAL');
  assert.equal(ins.length, 1);
  assert.equal(ins[0].severity, 'warn');
  assert.equal(ins[0].ai_instruction, 'Do not describe the method or place of a suicide.');
  const cor = cand('The death was self-inflicted.', { case_name: 'Inquest into the death of John Brown' }, { edition: 'AU' });
  assert.ok(find(cor, 'TRIBUNAL').some((f) => f.severity === 'block'));
  assert.ok(has(cand('', { citation: '[2026] NSWCATOD 3' }, { edition: 'AU' }), 'TRIBUNAL', 'lawyer'));
});

/* ---------------------------------------------------------------- appeals and stages */

test('APPEAL_PENDING: the usual Malaysian and Australian wording (A34)', () => {
  for (const s of [
    'The Defendant, being dissatisfied with my decision, has filed an appeal to the Court of Appeal.',
    'Defendan telah memfailkan notis rayuan.',
    'A notice of appeal was filed on 3 March.',
    'Leave to appeal was granted.',
    'Plaintif tidak berpuas hati dengan keputusan ini.',
  ]) assert.ok(has(cand(s), 'APPEAL_PENDING', 'lawyer'), s);
  assert.ok(!has(cand('The time for appeal has passed and no step was taken.'), 'APPEAL_PENDING'));
});

test('FIRST_INSTANCE: 59 days trips, 61 does not, undated trips, final courts never', () => {
  const hc = (date, extra = {}) => cand('', { court: 'High Court in Malaya at Kuala Lumpur', decision_date: date, ...extra });
  assert.ok(has(hc(daysBefore(59)), 'FIRST_INSTANCE', 'warn'));
  assert.ok(!has(hc(daysBefore(61)), 'FIRST_INSTANCE'));
  assert.ok(has(hc(''), 'FIRST_INSTANCE'));
  assert.ok(has(hc(daysBefore(275), { grounds_date: daysBefore(10) }), 'FIRST_INSTANCE'), 'grounds dated recently');
  assert.ok(!has(cand('', { court: 'Federal Court of Malaysia', decision_date: daysBefore(5) }), 'FIRST_INSTANCE'));
  assert.ok(!has(cand('', { citation: '[2026] HCA 5', decision_date: daysBefore(5) }, { edition: 'AU' }), 'FIRST_INSTANCE'));
  assert.ok(has(cand('', { citation: '[2026] FCA 1853', decision_date: daysBefore(5) }, { edition: 'AU' }), 'FIRST_INSTANCE'));
  assert.ok(has(hc(daysBefore(30)), 'FIRST_INSTANCE'));
  assert.ok(!has(cand('No court is named.'), 'FIRST_INSTANCE'), 'no court information, nothing to say');
});

test('STAGE_LEVEL: an article cannot claim more finality than its court (A34)', () => {
  const meta = { court: 'High Court in Malaya at Kuala Lumpur' };
  assert.ok(has(art({ procedural_stage: 'final', title: 'Buyer wins' }, { meta }), 'STAGE_LEVEL', 'lawyer'));
  assert.ok(!has(art({ procedural_stage: 'decided_first', title: 'Buyer wins' }, { meta }), 'STAGE_LEVEL'));
  assert.ok(has(art({ procedural_stage: 'decided_first', title: 'Buyer wins' }, { meta, findingsSoFar: [{ rule_id: 'cand:APPEAL_PENDING', flag_type: 'pending_appeal', severity: 'lawyer' }] }), 'STAGE_LEVEL'));
  assert.ok(has(runGate({ edition: 'AU', stage: 'article', meta: { citation: '[2026] FCA 1853' }, article: { candidate_id: 1, procedural_stage: 'final', title: 'x' }, source: { permission: 'auto_allowed', kind: 'rss' }, now: NOW }), 'STAGE_LEVEL'));
});

test('INTERLOCUTORY trips on interim relief, not on final orders', () => {
  assert.ok(has(cand('An interim injunction was granted pending trial.'), 'INTERLOCUTORY', 'warn'));
  assert.ok(!has(cand('A final injunction was granted after the trial.'), 'INTERLOCUTORY'));
});

/* ---------------------------------------------------------------- parties (A20, A22, A36) */

test('A20 fixtures: the library case names and PJD Regency', () => {
  const lib = JSON.parse(readFileSync(`${ROOT}scripts/library-explainers.json`, 'utf8'));
  const names = new Set(JSON.stringify(lib).match(/"case_name"\s*:\s*"([^"]+)"/g)?.map((s) => JSON.parse(`{${s}}`).case_name) ?? []);
  for (const n of [
    'Carwins Automobile (M) Sdn Bhd v Muhammad Faruq bin Basuri',
    'Ong Yeen Hoon & 68 Ors v Astana Modal (M) Sdn Bhd & Anor; Koh Kim Leng @ Hoo Kim Leng & Anor v Astana Modal (M) Sdn Bhd',
    'Chong Mei Ling v Chong Sin Wei & Anor',
    'Yogeswaran a/l Nagarathinam v Lembaga Rayuan Tatatertib Pertubuhan Keselamatan Sosial',
  ]) assert.ok(names.size === 0 || names.has(n), `fixture missing from library-explainers.json: ${n}`);

  assert.deepEqual(parseParties('Carwins Automobile (M) Sdn Bhd v Muhammad Faruq bin Basuri').persons, ['Muhammad Faruq bin Basuri']);
  assert.deepEqual(parseParties('Ong Yeen Hoon & 68 Ors v Astana Modal (M) Sdn Bhd & Anor; Koh Kim Leng @ Hoo Kim Leng & Anor v Astana Modal (M) Sdn Bhd').persons, ['Ong Yeen Hoon', 'Koh Kim Leng @ Hoo Kim Leng']);
  assert.deepEqual(parseParties('Chong Mei Ling v Chong Sin Wei & Anor').persons, ['Chong Mei Ling', 'Chong Sin Wei']);
  assert.deepEqual(parseParties('Yogeswaran a/l Nagarathinam v Lembaga Rayuan Tatatertib Pertubuhan Keselamatan Sosial').persons, ['Yogeswaran a/l Nagarathinam']);
  const pjd = parseParties('PJD Regency Sdn Bhd v Tribunal Tuntutan Pembeli Rumah & Anor and other appeals');
  assert.deepEqual(pjd.persons, []);
  assert.equal(pjd.parties.length, 2);
  const r = cand('', { case_name: 'PJD Regency Sdn Bhd v Tribunal Tuntutan Pembeli Rumah & Anor and other appeals', court: 'Federal Court of Malaysia' });
  assert.ok(!has(r, 'PRIVATE_PARTY'));
  assert.ok(!has(r, 'PSEUDONYM'));
});

test('A36: capitals, capacity wording, firms with "&", public offices and known bodies', () => {
  const caps = parseParties('TAN SRI LIM KOK WING v PENTADBIR TANAH DAERAH PETALING');
  assert.deepEqual(caps.persons, ['Tan Sri Lim Kok Wing']);
  assert.ok(!caps.pseudonymous);
  assert.deepEqual(parseParties('Jones v Smith as trustee for the Smith Family Trust').persons, ['Jones', 'Smith']);
  assert.deepEqual(parseParties('Lee t/a Lee Holdings v Maybank Berhad').persons, ['Lee']);
  assert.deepEqual(parseParties('Tan & Tan Developments Bhd v Ernst & Young PLT').persons, []);
  assert.deepEqual(parseParties('ABC v LHDN').persons, []);
  assert.deepEqual(parseParties('Hartanah Maju v Smith', { known_bodies: ['Hartanah Maju'] }).persons, ['Smith']);
  for (const n of ['Tan v Lim', 'Ng v Lee', 'Ong v Ho']) assert.ok(!has(cand('', { case_name: n }), 'PSEUDONYM'), n);
});

test('PRIVATE_PARTY: warn for a person, redact beside a child, nothing for organisations', () => {
  const r = cand('', { case_name: 'Tan Ah Kow v Example Sdn Bhd' });
  assert.ok(has(r, 'PRIVATE_PARTY', 'warn'));
  assert.ok(find(r, 'PRIVATE_PARTY')[0].ai_instruction.startsWith('Do not name any private individual.'));
  assert.ok(has(cand('The plaintiff, a 15-year-old, was injured.', { case_name: 'Tan Ah Kow v Example Sdn Bhd' }), 'PRIVATE_PARTY', 'redact'));
  assert.ok(!has(cand('', { case_name: 'Example Sdn Bhd v Pentadbir Tanah Daerah Petaling' }), 'PRIVATE_PARTY'));
  assert.ok(has(cand('', { case_name: 'AB v Example Sdn Bhd' }), 'PSEUDONYM', 'lawyer'));
});

test('PSEUDONYM: initials, codes and redactions; case-sensitive', () => {
  assert.ok(has(cand('', { case_name: 'AB v CD' }, { edition: 'AU' }), 'PSEUDONYM'));
  assert.ok(has(cand('', { case_name: 'BZD17 v Minister for Immigration and Border Protection' }, { edition: 'AU' }), 'PSEUDONYM'));
  assert.ok(has(cand('', { case_name: 'Plaintiff M70/2011 v Minister for Immigration and Citizenship' }, { edition: 'AU' }), 'PSEUDONYM'));
  assert.ok(has(cand('The witness [name redacted] gave evidence.'), 'PSEUDONYM'));
  assert.ok(has(cand('The applicant (a pseudonym) gave evidence.'), 'PSEUDONYM'));
  assert.ok(!has(cand('', { case_name: 'Ab v Cd' }), 'PSEUDONYM'));
});

test('extractPartyTerms: case name, NSW Parties, the Malaysian BETWEEN block and a next friend', () => {
  const terms = extractPartyTerms('Lee Mei (a minor, by her father and next friend Lee Ah Kow) v Hospital Pakar Sdn Bhd', '');
  assert.ok(terms.includes('Lee Mei') && terms.includes('Lee Ah Kow'));
  assert.ok(!terms.some((t) => /Hospital|Pakar/.test(t)));
  const nsw = extractPartyTerms('Smith v Acme Pty Ltd', 'Parties:\nJohn Smith (Plaintiff)\nAcme Pty Ltd (Defendant)\nRepresentation:\nCounsel');
  assert.ok(nsw.includes('John Smith') && nsw.includes('John'));
  const my = extractPartyTerms('', 'DALAM MAHKAMAH TINGGI MALAYA\nANTARA\nTAN AH KOW (No. K/P: 800101-14-5555) ... PLAINTIF\nDAN\nSYARIKAT ABC SDN BHD ... DEFENDAN\nALASAN PENGHAKIMAN\n');
  assert.ok(my.includes('Tan Ah Kow') && my.includes('Tan') && my.includes('Kow'));
  assert.ok(!my.some((t) => /Syarikat|ABC/i.test(t)));
  const bin = extractPartyTerms('Carwins Automobile (M) Sdn Bhd v Muhammad Faruq bin Basuri', '');
  assert.deepEqual(bin, ['Muhammad Faruq bin Basuri', 'Faruq', 'Basuri']);
  assert.deepEqual(extractPartyTerms('BZD17 v Minister for Immigration', ''), []);
});

test('normaliseName: one form for spelling variants and "Surname, Given"', () => {
  assert.equal(normaliseName('Mohd Faruq b. Basuri'), normaliseName('Muhammad Faruq bin Basuri'));
  assert.equal(normaliseName('Smith, John'), normaliseName('John Smith'));
  assert.equal(normaliseName('Siti BT Ali'), normaliseName('Siti binti Ali'));
  assert.equal(normaliseName('Raj s/o Kumar'), normaliseName('Raj a/l Kumar'));
  assert.equal(normaliseName('Devi d/o Raman'), normaliseName('Devi a/p Raman'));
  assert.equal(normaliseName('José Ng-Lee'), 'jose ng lee');
  assert.notEqual(normaliseName('John Smith'), normaliseName('Jane Smith'));
});

/* ---------------------------------------------------------------- the draft rules */

test('NAME_IN_DRAFT: a party name in any public field blocks; roles, judges and company names do not', () => {
  const meta = { case_name: 'Tan Ah Kow v Lee Holdings Sdn Bhd' };
  const named = art({ title: 'Tan Ah Kow wins back his deposit', slug: 'tan-ah-kow-wins' }, { meta });
  const f = find(named, 'NAME_IN_DRAFT');
  assert.ok(f.length >= 2);
  assert.ok(f.every((x) => x.severity === 'block' && x.sticky === false));
  assert.ok(f.some((x) => x.field === 'slug') && f.some((x) => x.field === 'title'));
  assert.ok(has(art({ seo_title: 'Mr Kow and his deposit' }, { meta }), 'NAME_IN_DRAFT'));
  assert.ok(has(art({ title: 'Buyer wins' }, { meta, surface: publicSurface({ title: 'Buyer wins' }, [{ id: 3, title: 'Judgment', url: 'https://example.test/tan-ah-kow.pdf' }]) }), 'NAME_IN_DRAFT'));
  assert.ok(has(art({ title: 'Buyer wins' }, { meta, surface: publicSurface({ title: 'Buyer wins' }, [], [{ id: 2, note: 'We removed the name Tan Ah Kow.' }]) }), 'NAME_IN_DRAFT'));
  assert.ok(!has(art({ title: 'Buyer wins back his deposit from Lee Holdings Sdn Bhd', decision: 'Tan J allowed the claim.' }, { meta }), 'NAME_IN_DRAFT'));
  // A one-word name counts with a capital letter, or anywhere in the web address.
  const rose = { case_name: 'Rose Tan v Example Sdn Bhd' };
  assert.ok(!has(art({ decision: 'Prices rose after the order.' }, { meta: rose }), 'NAME_IN_DRAFT'));
  assert.ok(has(art({ decision: 'Rose won the case.' }, { meta: rose }), 'NAME_IN_DRAFT'));
  assert.ok(has(art({ slug: 'rose-wins' }, { meta: rose }), 'NAME_IN_DRAFT'));
  const child = art({ title: 'Father Lee Ah Kow speaks' }, { meta: { case_name: 'Lee Mei (a minor, by her father and next friend Lee Ah Kow) v Hospital Pakar Sdn Bhd' }, findingsSoFar: [{ rule_id: 'cand:CHILD_MENTION', flag_type: 'child', severity: 'redact' }] });
  assert.ok(find(child, 'NAME_IN_DRAFT')[0].message.startsWith('Naming this party may identify a child.'));
});

test('NAME_IN_DRAFT cond_key is the term plus the field, stable under edits elsewhere', () => {
  const meta = { case_name: 'Tan Ah Kow v Example Sdn Bhd' };
  const k = (a) => find(art(a, { meta }), 'NAME_IN_DRAFT').map((f) => f.cond_key).sort();
  assert.deepEqual(k({ title: 'Tan Ah Kow wins' }), k({ title: 'In the end Tan Ah Kow wins his case' }));
  assert.notDeepEqual(k({ title: 'Tan Ah Kow wins' }), k({ dek: 'Tan Ah Kow wins' }));
});

test('HONORIFIC_NAME: titled names and Malay or Indian name forms; judges and streets are not caught', () => {
  assert.ok(has(art({ what_happened: 'Encik Ahmad paid the deposit.' }), 'HONORIFIC_NAME', 'lawyer'));
  assert.ok(has(art({ what_happened: 'The buyer, Ahmad bin Ali, paid.' }), 'HONORIFIC_NAME'));
  assert.ok(has(art({ what_happened: 'Datuk Seri Rahman signed.' }), 'HONORIFIC_NAME'));
  for (const s of ['Mr Justice Smith gave judgment.', 'Justice Lee Swee Seng dismissed it.', 'The office is on Jalan Tun Razak.', 'Tuan Hakim Ahmad presided.'])
    assert.ok(!has(art({ what_happened: s }), 'HONORIFIC_NAME'), s);
});

test('PII_DRAFT: block in the draft, warn with hidden evidence in the judgment, company numbers excluded (A38)', () => {
  for (const s of ['IC 880101-14-5555', 'Call +60 12-345 6789.', 'Ring 02 9230 8190.', 'Email tan@example.com.', 'He lives at 4 Kooringal Crescent.', 'At 12, Jalan SS2/24.', 'She was born on 3 March 2011.', 'The vehicle WXY 1234 was parked.'])
    assert.ok(has(art({ what_happened: s }), 'PII_DRAFT', 'block'), s);
  const j = cand('The plaintiff (NRIC 880101-14-5555) sued.');
  const pii = find(j, 'PII_DRAFT')[0];
  assert.equal(pii.severity, 'warn');
  assert.ok(!pii.evidence.includes('880101'));
  assert.ok(!has(cand('Example Sdn Bhd (No. Syarikat: 201901000005) sued.'), 'PII_DRAFT'));
  assert.ok(!has(art({ decision: 'See [2021] 2 MLJ 60 and the vehicle registration rules.' }), 'PII_DRAFT'));
  assert.ok(!has(art({ decision: 'The date of the hearing was 3 March 2026 in the High Court.' }), 'PII_DRAFT'));
});

test('SENSITIVE_3R: Malaysian 3R subjects, not place names or Bumiputera lots (A35)', () => {
  assert.ok(has(cand('A charge under the Sedition Act 1948.'), 'SENSITIVE_3R', 'lawyer'));
  assert.ok(has(cand('Article 153 of the Federal Constitution protects the special position.'), 'SENSITIVE_3R'));
  assert.ok(has(cand('The Bumiputera special rights under the Constitution.'), 'SENSITIVE_3R'));
  for (const s of ['The office is on Jalan Sultan Ismail.', 'A loan from Bank Islam Malaysia Berhad.', 'A Bumiputera lot in the development was sold at a discount.', 'Article 11 of the articles of association.', 'Universiti Pendidikan Sultan Idris employed him.'])
    assert.ok(!has(cand(s), 'SENSITIVE_3R'), s);
  assert.ok(!has(cand('A charge under the Sedition Act 1948.', {}, { edition: 'AU' }), 'SENSITIVE_3R'));
});

test('CONTEMPT, DEFAMATION_CASE and MY_REPORT_PRIVILEGE (A40)', () => {
  assert.ok(has(cand('An application for committal for contempt of court.'), 'CONTEMPT', 'lawyer'));
  assert.ok(!has(cand('The court held that the contract was valid.'), 'CONTEMPT'));
  assert.ok(has(cand('The words were defamatory.'), 'DEFAMATION_CASE', 'warn'));
  assert.ok(!has(cand('The words were rude but true.'), 'DEFAMATION_CASE'));
  const meta = { case_name: 'Tan Ah Kow v Example Sdn Bhd', decision_date: '2026-03-03' };
  const old = art({ what_happened: 'Tan Ah Kow said the defamatory words.' }, { meta });
  assert.ok(has(old, 'MY_REPORT_PRIVILEGE', 'lawyer'));
  assert.ok(has(old, 'DEFAMATION_CASE', 'lawyer'));
  const fresh = art({ what_happened: 'Tan Ah Kow said the defamatory words.' }, { meta: { ...meta, decision_date: daysBefore(5) } });
  assert.ok(!has(fresh, 'MY_REPORT_PRIVILEGE'));
  assert.ok(has(fresh, 'DEFAMATION_CASE', 'warn'));
  const chambers = art({ what_happened: 'Tan Ah Kow won. The application was heard in chambers.' }, { meta: { ...meta, decision_date: daysBefore(5) } });
  assert.ok(has(chambers, 'MY_REPORT_PRIVILEGE'));
  const published = art({ what_happened: 'Tan Ah Kow won.', published_at: '2026-03-10T00:00:00Z' }, { meta });
  assert.ok(!has(published, 'MY_REPORT_PRIVILEGE'), 'measured when it was first published');
  assert.ok(!has(art({ what_happened: 'The buyer won.' }, { meta }), 'MY_REPORT_PRIVILEGE'));
  assert.ok(!has(art({ what_happened: 'Tan Ah Kow won.' }, { meta, edition: 'AU' }), 'MY_REPORT_PRIVILEGE'));
});

test('GUILT_WORDS, AI_DRAFT, NO_JUDGMENT_GATE and IMAGE_IDENTITY', () => {
  assert.ok(has(art({ procedural_stage: 'allegation', decision: 'The fraudster took the money.' }), 'GUILT_WORDS', 'warn'));
  assert.ok(has(art({ procedural_stage: 'decided_first', record: 'Allegation: he took it.', decision: 'He cheated.' }), 'GUILT_WORDS'));
  assert.ok(!has(art({ procedural_stage: 'decided_first', record: 'Finding: he took the money dishonestly.', decision: 'He cheated the buyers, the court found.' }), 'GUILT_WORDS'));
  assert.ok(has(art({ ai_assisted: 1, title: 'x' }), 'AI_DRAFT', 'warn'));
  assert.ok(!has(art({ ai_assisted: 0, title: 'x' }), 'AI_DRAFT'));
  const hand = (a, extra = {}) => runGate({ edition: 'MY', stage: 'article', meta: {}, article: { kind: 'court_update', title: 'x', ...a }, now: NOW, ...extra });
  assert.ok(has(hand({}), 'NO_JUDGMENT_GATE', 'lawyer'));
  assert.ok(find(hand({}), 'NO_JUDGMENT_GATE')[0].message.startsWith('This court update has not been checked against the judgment.'));
  assert.ok(!has(hand({ kind: 'explainer' }), 'NO_JUDGMENT_GATE'));
  assert.ok(!has(hand({ published_at: '2026-01-01T00:00:00Z' }, { gate_applied_at: '2026-12-01T00:00:00Z' }), 'NO_JUDGMENT_GATE'));
  assert.ok(has(hand({ published_at: '2026-12-02T00:00:00Z' }, { gate_applied_at: '2026-12-01T00:00:00Z' }), 'NO_JUDGMENT_GATE'));
  const meta = { case_name: 'Tan Ah Kow v Example Sdn Bhd' };
  assert.ok(has(art({ image_path: '/media/house.jpg', title: 'Buyer wins' }, { meta }), 'IMAGE_IDENTITY', 'lawyer'));
  assert.ok(!has(art({ title: 'Buyer wins' }, { meta }), 'IMAGE_IDENTITY'));
  assert.ok(!has(art({ image_path: '/media/court.jpg', title: 'Bank wins' }, { meta: { case_name: 'Example Sdn Bhd v Maybank Berhad' } }), 'IMAGE_IDENTITY'));
});

/* ---------------------------------------------------------------- keys, caps, runner */

test('cond_key: stable when paragraphs are reordered (A10)', () => {
  const a = cand('First, a minor was present.\n\nSecond, the child was unhurt.\n\nThird, an interim injunction.');
  const b = cand('Third, an interim injunction.\n\nSecond, the child was unhurt.\n\nFirst, a minor was present.');
  const keys = (r) => r.findings.map((f) => `${f.rule_id}:${f.cond_key}`).sort();
  assert.deepEqual(keys(a), keys(b));
});

test('one finding per distinct match, capped at 10 with "and N more"', () => {
  const emails = Array.from({ length: 12 }, (_, i) => `person${i}@example.com`).join(' ');
  const r = cand(emails);
  const f = find(r, 'PII_DRAFT');
  assert.equal(f.length, 10);
  assert.ok(f[9].message.endsWith('and 2 more'));
  assert.equal(find(cand('the child and the child and The Child'), 'CHILD_MENTION').length, 1);
});

test('a throwing rule gives a GATE_ERROR block finding (A18)', () => {
  const boom = { id: 'BOOM', editions: ['*'], stages: ['candidate'], severity: 'block', flag_type: 'other', check() { throw new Error('cannot read case_name'); } };
  const r = runGate({ edition: 'MY', stage: 'candidate', meta: {}, text: PAD, now: NOW, rules: [...RULES, boom] });
  const e = find(r, 'GATE_ERROR');
  assert.equal(e.length, 1);
  assert.equal(e[0].severity, 'block');
  assert.equal(e[0].flag_type, 'other');
  assert.equal(e[0].message, 'Rule BOOM could not run: cannot read case_name');
  assert.equal(r.worst, 'block');
  assert.ok(has(runGate({ edition: 'MY', stage: 'nonsense', text: PAD }), 'GATE_ERROR'));
});

test('runner: worst, stage scoping, unknown editions and missing input', () => {
  const r = cand('The words were defamatory.');
  assert.equal(r.worst, 'warn');
  assert.equal(runGate({ edition: 'MY', stage: 'candidate', meta: {}, text: PAD, candidate: { id: 1, text_status: 'full' }, source: { permission: 'auto_allowed', kind: 'rss' }, now: NOW }).worst, null);
  for (const f of cand('A suppression order. The words were defamatory.').findings) {
    for (const k of ['rule_id', 'flag_type', 'severity', 'sticky', 'message', 'evidence', 'cond_key', 'ai_instruction', 'basis']) assert.ok(k in f, k);
    assert.ok(f.evidence.length <= 200);
    assert.match(f.cond_key, /^[0-9a-f]{16}$/);
  }
  // Social drafts run only the six social rules (A29).
  const social = runGate({ edition: 'MY', stage: 'social', meta: { case_name: 'Tan Ah Kow v Example Sdn Bhd' }, surface: { caption: 'Tan Ah Kow, a minor, and a suppression order. The fraudster lost.' }, now: NOW });
  const socialIds = new Set(social.findings.map((f) => f.rule_id));
  assert.ok(socialIds.has('NAME_IN_DRAFT') && socialIds.has('SUPPRESSION') && socialIds.has('GUILT_WORDS'));
  assert.ok(!socialIds.has('CHILD_MENTION') && !socialIds.has('PRIVATE_PARTY'));
  // The library runs the meta rules and REGISTER (A29).
  const lib = runGate({ edition: 'MY', stage: 'library', meta: { case_name: 'PP v Tan Ah Kow', n: 'WA-22NCvC-123-01/2025' }, text: 'A suppression order headline.', restrictions: [restriction({ case_ref: 'WA-22NCVC-123-01/2025' })], now: NOW });
  assert.ok(has(lib, 'CRIMINAL') && has(lib, 'REGISTER'));
  assert.ok(!has(lib, 'SUPPRESSION') && !has(lib, 'PRIVATE_PARTY'));
  // An unknown edition runs every rule, including the Malaysian ones.
  assert.ok(has(runGate({ edition: '', stage: 'candidate', meta: {}, text: `A charge under the Sedition Act.${PAD}`, now: NOW }), 'SENSITIVE_3R'));
  assert.doesNotThrow(() => runGate());
  assert.doesNotThrow(() => runGate({ stage: 'article' }));
});

test('runner: a large judgment is gated quickly', () => {
  const big = `${'The company paid the invoice after the dispute about the goods was settled between the parties. '.repeat(4200)}`.slice(0, 400000);
  const t0 = Date.now();
  runGate({ edition: 'MY', stage: 'candidate', meta: { case_name: 'Tan Ah Kow v Example Sdn Bhd' }, text: big, now: NOW });
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
});

/* ---------------------------------------------------------------- hashes, surface, helpers */

test('rulesHash is stable and changes when a rule changes (A39)', () => {
  const h = rulesHash();
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(rulesHash(), h);
  assert.notEqual(rulesHash(RULES.map((r) => (r.id === 'CONTEMPT' ? { ...r, message: `${r.message} Again.` } : r))), h);
  assert.notEqual(rulesHash(RULES.map((r) => (r.id === 'CONTEMPT' ? { ...r, patterns: { text: [/contempt/gi] } } : r))), h);
  assert.notEqual(rulesHash(RULES.map((r) => (r.id === 'CONTEMPT' ? { ...r, severity: 'block' } : r))), h);
  assert.notEqual(rulesHash(RULES.filter((r) => r.id !== 'CONTEMPT')), h);
});

test('publicSurface covers every public field; surfaceHash is order-independent', () => {
  const s = publicSurface(
    { title: 'Headline', slug: 'buyer-wins-deposit', seo_title: 'Search', image_alt: 'A house', image_path: '/media/tan_ah_kow-house.jpg', case_ref: '[2026] MLJU 5' },
    [{ id: 4, title: 'Judgment, [2026] MLJU 5', url: 'https://example.test/files/Tan%20Ah%20Kow.pdf', note: 'Read in full' }],
    [{ id: 2, note: 'We corrected the date.' }],
  );
  const keys = s.fields.map((f) => f.key);
  for (const k of ['title', 'slug', 'seo_title', 'image_alt', 'image_path', 'case_ref', 'source:4:title', 'source:4:url', 'source:4:note', 'revision:2:note']) assert.ok(keys.includes(k), k);
  assert.equal(s.fields.find((f) => f.key === 'slug').text, 'buyer wins deposit');
  assert.ok(s.fields.find((f) => f.key === 'source:4:url').text.includes('Tan Ah Kow'));
  const h = surfaceHash(s);
  assert.equal(surfaceHash({ fields: [...s.fields].reverse() }), h);
  assert.notEqual(surfaceHash(publicSurface({ title: 'Headline 2' })), h);
});

test('extractFileNumbers, normaliseFileNumber and extractPracticeArea', () => {
  assert.deepEqual(extractFileNumbers('File number(s): NSD 1234 of 2025\nJudgment of: Smith J'), ['NSD 1234 of 2025']);
  assert.deepEqual(extractFileNumbers('File Number(s): 2025/00123456'), ['2025/00123456']);
  assert.deepEqual(extractFileNumbers('GUAMAN NO: WA-22NCvC-123-01/2025'), ['WA-22NCvC-123-01/2025']);
  assert.deepEqual(extractFileNumbers('S ECI 2025 01234'), ['S ECI 2025 01234']);
  assert.deepEqual(extractFileNumbers('File number: Nil'), []);
  assert.equal(normaliseFileNumber('NSD 1234 of 2025'), normaliseFileNumber('nsd1234/2025'));
  assert.equal(normaliseFileNumber('2025/00123456'), normaliseFileNumber('2025 / 123456'));
  assert.equal(normaliseFileNumber('[2026] NSWSC 1500'), normaliseFileNumber('[2026] nswsc 1500'));
  assert.notEqual(normaliseFileNumber('[2026] NSWSC 1500'), normaliseFileNumber('[2026] NSWSC 150'));
  assert.equal(extractPracticeArea('National Practice Area:\tCommercial and Corporations\nSub-area: x'), 'Commercial and Corporations');
  assert.equal(extractPracticeArea('No cover sheet.'), '');
});

test('courtLevel and stageFromCourt (A34, DECISIONS 7)', () => {
  assert.equal(courtLevel('AU', 'HCA'), 'final');
  assert.equal(courtLevel('AU', '[2026] FCAFC 12'), 'appeal_decided');
  assert.equal(courtLevel('AU', '[2026] FCA 1853'), 'decided_first');
  assert.equal(courtLevel('AU', 'NSWCA'), 'appeal_decided');
  assert.equal(courtLevel('AU', 'VSC'), 'decided_first');
  assert.equal(courtLevel('AU', 'NSWCATAP'), 'appeal_decided');
  assert.equal(courtLevel('AU', 'NSWCATCD'), 'decided_first');
  assert.equal(courtLevel('MY', '', 'Mahkamah Persekutuan Malaysia'), 'final');
  assert.equal(courtLevel('MY', '', 'Federal Court of Malaysia'), 'final');
  assert.equal(courtLevel('MY', '', 'Court of Appeal, Putrajaya'), 'appeal_decided');
  assert.equal(courtLevel('MY', '', 'High Court in Malaya at Kuala Lumpur'), 'decided_first');
  assert.equal(courtLevel('MY', '', 'Mahkamah Sesyen Shah Alam'), 'decided_first');
  assert.equal(courtLevel('MY', '', ''), null);
  assert.equal(courtLevel('AU', '', 'Federal Court of Australia'), 'decided_first');
  assert.equal(stageFromCourt('MY', '', 'High Court in Malaya', { appealPending: true }), 'appeal_pending');
  assert.equal(stageFromCourt('MY', '', 'Federal Court of Malaysia', { appealPending: true }), 'final');
  assert.equal(stageFromCourt('AU', 'XYZ', ''), 'unknown');
});

test('aiInstructions and hideCaseName (A23, A30)', () => {
  const r = cand('An indecent assault on a 15-year-old.', { case_name: 'Tan Ah Kow v Example Sdn Bhd' });
  const text = aiInstructions(r.findings, 'Do not mention the school.');
  const lines = text.split('\n');
  assert.ok(lines.every((l) => l.startsWith('- ')));
  assert.equal(lines[0], '- Never name or identify the complainant or any alleged victim, or give their relationship to anyone, age, school, workplace or home area.');
  assert.ok(lines.includes('- Do not name parents or relatives who are parties: naming them may identify a child.'));
  assert.equal(lines.at(-1), '- A lawyer added this instruction: Do not mention the school.');
  assert.equal(new Set(lines).size, lines.length);
  assert.equal(aiInstructions([]), '');
  assert.equal(hideCaseName(r.findings), true);
  assert.equal(hideCaseName([{ rule_id: 'cand:PSEUDONYM', flag_type: 'private_names' }]), true);
  assert.equal(hideCaseName([{ rule_id: 'FIRST_INSTANCE', flag_type: 'pending_appeal' }]), false);
});

/* ---------------------------------------------------------------- the command line (A29) */

const cli = (input) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', `${ROOT}scripts/gate.js`], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });

test('scripts/gate.js: exit 0 when clean, 2 on block, lawyer or redact, 1 on bad input', () => {
  const clean = cli({ edition: 'AU', meta: { case_name: 'Acme Pty Ltd v Beta Pty Ltd', citation: '[2026] FCA 12', decision_date: '2026-01-01' }, text: PAD, now: NOW.toISOString() });
  assert.equal(clean.status, 0, clean.stderr);
  const out = JSON.parse(clean.stdout);
  assert.equal(out.worst, null);
  assert.match(out.rules_hash, /^[0-9a-f]{64}$/);

  const held = cli({ edition: 'AU', meta: { case_name: 'R v Smith', citation: '[2026] NSWSC 1', decision_date: '2026-01-01' }, text: PAD, now: NOW.toISOString() });
  assert.equal(held.status, 2);
  assert.ok(JSON.parse(held.stdout).findings.some((f) => f.rule_id === 'CRIMINAL' && f.stage === 'candidate'));

  const draft = cli({ edition: 'AU', meta: { case_name: 'Smith v Acme Pty Ltd', citation: '[2026] FCA 12', decision_date: '2026-01-01' }, text: PAD, draft: { title: 'Smith wins against Acme', procedural_stage: 'decided_first' }, now: NOW.toISOString() });
  assert.equal(draft.status, 2);
  assert.ok(JSON.parse(draft.stdout).findings.some((f) => f.rule_id === 'NAME_IN_DRAFT' && f.stage === 'article'));

  const warnOnly = cli({ edition: 'AU', meta: { case_name: 'Acme Pty Ltd v Beta Pty Ltd', citation: '[2026] FCA 12', decision_date: '2026-01-01' }, text: `The words were defamatory.${PAD}`, now: NOW.toISOString() });
  assert.equal(warnOnly.status, 0);
  assert.equal(JSON.parse(warnOnly.stdout).worst, 'warn');

  assert.equal(cli('not json').status, 1);
  assert.equal(cli({ edition: 'XX', text: 'x' }).status, 1);
  assert.equal(cli({ edition: 'AU' }).status, 1);
  assert.equal(cli({ edition: 'AU', text: 5 }).status, 1);
  assert.equal(cli([1, 2]).status, 1);
});

/* ---------------------------------------------------------------- review findings F2 to F19 */

test('F2 SEXUAL: the usual Malay and Australian offence words trip at candidate and article stage', () => {
  const meta = { case_name: 'Lim Bee Hong v Tan Ah Kow', court: 'High Court', decision_date: '2026-11-20' };
  for (const s of [
    'Plaintif mendakwa defendan telah meliwat beliau pada tahun 2019.',
    'Mangsa telah diliwat oleh defendan.',
    'Tuntutan ganti rugi atas perbuatan liwat.',
    'The plaintiff alleged that the defendant had sodomised him in 2019.',
    'Allegations of sodomy were made in the defamation suit.',
    'Defendan didakwa melakukan persetubuhan dengan plaintif tanpa kerelaan.',
    'Defendan telah menyetubuhi mangsa.',
    'Plaintif menuntut ganti rugi kerana amang seksual oleh majikannya.',
    'Dia dituduh atas kesalahan seksual terhadap seorang pelajar.',
    'The respondent was found to have had sexual intercourse without consent with the applicant.',
    'The claim alleged sexual touching of the claimant by the director.',
    'The allegations concerned carnal intercourse against the order of nature.',
    'He was found to have engaged in sexual activity with a person under 16.',
  ]) {
    assert.ok(has(cand(s, meta), 'SEXUAL', 'block'), `candidate: ${s}`);
    assert.ok(has(art({ what_happened: s }, { meta }), 'SEXUAL', 'block'), `article: ${s}`);
  }
  // Sexual harassment is held for a lawyer, not blocked.
  for (const s of ['The employee alleged sexual harassment by her supervisor.', 'Aduan gangguan seksual telah dibuat terhadap pengurus itu.']) {
    const r = cand(s, meta);
    assert.ok(has(r, 'SEXUAL', 'lawyer'), s);
    assert.ok(!has(r, 'SEXUAL', 'block'), s);
  }
  // A sexual finding escalates PRIVATE_PARTY and hides the case name, as before.
  const r = cand('Plaintif mendakwa defendan telah meliwat beliau.', meta);
  assert.ok(has(r, 'PRIVATE_PARTY', 'redact'));
  assert.equal(hideCaseName(r.findings), true);
});

test('F2 near misses: consent, touching and intercourse in a civil or contract sense do not trip SEXUAL', () => {
  for (const s of [
    'The variation needed the written consent of the landlord.',
    'The tenant did not consent to the sale, and the orders were made by consent.',
    'Matters touching the construction of the agreement were argued at length.',
    'The ruling touched on the duty of care owed to the purchaser.',
    'There was no commercial intercourse between the two companies after 2019.',
    'The developer obtained the consent of the purchaser before touching up the plans.',
    'Pembeli bersetuju dengan syarat perjanjian itu.',
    'The Sodom and Gomorrah painting was sold at auction.',
    'Plaintif tidak memberi kerelaan untuk pindaan perjanjian.',
  ]) {
    assert.ok(!has(cand(s), 'SEXUAL'), `candidate: ${s}`);
    assert.ok(!has(art({ what_happened: s }), 'SEXUAL'), `article: ${s}`);
  }
});

test('F3 NAME_IN_DRAFT: a party with a lay title (President, Member, Commissioner, Hon) is not taken for a judge', () => {
  const meta = { case_name: 'Tan Ah Kow v Persatuan Penduduk Taman Melati', court: 'High Court', decision_date: '2026-09-01' };
  for (const t of [
    'Former association President Tan Ah Kow loses bid to stay on',
    'Residents association President Tan Ah Kow loses bid to stay on',
    'Council Member Tan Ah Kow loses bid to stay on',
    'Ex-Commissioner Tan Ah Kow loses bid to stay on',
    'Police Commissioner Tan Ah Kow loses bid to stay on',
    'The Hon Tan Ah Kow loses bid to stay on',
  ]) {
    for (const stage of ['article', 'social']) assert.ok(has(runGate({ edition: 'MY', stage, meta, surface: { title: t }, now: NOW }), 'NAME_IN_DRAFT', 'block'), `${stage}: ${t}`);
    assert.ok(has(runGate({ edition: 'MY', stage: 'article', meta, surface: { title: t }, now: NOW }), 'MY_REPORT_PRIVILEGE', 'lawyer'), t);
  }
  // HONORIFIC_NAME reads the same way.
  const hon = runGate({ edition: 'MY', stage: 'social', meta: {}, surface: { body: "Association President Dato' Tan gave evidence." }, now: NOW });
  assert.ok(has(hon, 'HONORIFIC_NAME', 'lawyer'));
});

test('F3 near misses: real judicial titles, tribunal members and the President of the Court of Appeal are still judges', () => {
  const meta = { case_name: 'Lee Ah Kow v Example Sdn Bhd' };
  for (const d of [
    'Justice Lee Swee Seng dismissed the claim.',
    'Lee J dismissed the claim.',
    'The President of the Court of Appeal, Lee Swee Seng, gave the judgment.',
    'The President of the Court of Appeal, Tan Sri Lee Swee Seng, gave the judgment.',
    'Court of Appeal President Lee Swee Seng gave the judgment.',
    'Industrial Court President Lee gave the award.',
    'Tribunal President Lee gave the decision.',
    'Presiding Member Lee dismissed the application.',
    'Senior Member Lee dismissed the application.',
    'Judicial Commissioner Lee dismissed the claim.',
    'Fair Work Commission Commissioner Lee dismissed the application.',
    'His Honour Lee dismissed the claim.',
    'Yang Arif Lee dismissed the claim.',
    'Magistrate Lee dismissed the claim.',
  ]) assert.ok(!has(art({ decision: d }, { meta }), 'NAME_IN_DRAFT'), d);
  for (const s of ['Tribunal President Dato\' Lee gave the decision.', 'Mr Justice Smith gave judgment.'])
    assert.ok(!has(art({ what_happened: s }), 'HONORIFIC_NAME'), s);
});

test('F4: a two-letter surname is a party term, matched with its capital (any case in the web address)', () => {
  // Decided more than 30 days before NOW, so the court-report privilege is at risk and MY_REPORT_PRIVILEGE reads the names too.
  const meta = { case_name: 'Ng Ah Bi v Example Sdn Bhd', court: 'High Court', decision_date: '2026-09-01' };
  assert.ok(extractPartyTerms('Ng Ah Bi v Example Sdn Bhd').includes('Ng'));
  assert.ok(extractPartyTerms('John Ma v Example Pty Ltd').includes('Ma'));
  assert.ok(extractPartyTerms('Mary Ng Mei Ling v Example Sdn Bhd').includes('Ng'));
  const r = runGate({ edition: 'MY', stage: 'article', meta, surface: { title: 'Ng wins back RM40,000 deposit from developer', hook: 'Ng sued the developer', slug: 'ng-wins-back-deposit' }, now: NOW });
  const fields = find(r, 'NAME_IN_DRAFT').map((f) => f.field);
  for (const k of ['title', 'hook', 'slug']) assert.ok(fields.includes(k), k);
  assert.ok(has(r, 'MY_REPORT_PRIVILEGE', 'lawyer'));
  for (const body of ['NG WINS BACK DEPOSIT FROM DEVELOPER', 'Mr Ng won his deposit back.'])
    assert.ok(has(runGate({ edition: 'MY', stage: 'social', meta, surface: { body }, now: NOW }), 'NAME_IN_DRAFT', 'block'), body);
});

test('F4 near misses: "No", "On", "Ho Chi Minh City", "IP", "Ma\'am" and another Ng are not taken as the party', () => {
  for (const [caseName, text] of [
    ['Ho Ah Bi v Example Sdn Bhd', 'No deposit was paid. On appeal, the buyer of a flat in Ho Chi Minh City lost.'],
    ['Ip Kam Wah v Example Sdn Bhd', 'The IP rights in the design were assigned to the developer.'],
    ['Ma Siew Lan v Example Sdn Bhd', "The clerk said: Ma'am, the deposit is paid."],
    ['Ng Ah Bi v Example Sdn Bhd', 'The developer called Ng Kok Wah, its engineer, who said the tiles were sound.'],
    ['Ng Ah Bi v Example Sdn Bhd', 'Ng J allowed the claim.'],
  ]) assert.ok(!has(art({ what_happened: text }, { meta: { case_name: caseName } }), 'NAME_IN_DRAFT'), `${caseName}: ${text}`);
  // Common two-letter words and the middle of a Chinese name are never terms on their own.
  assert.deepEqual(extractPartyTerms('Tan Ah Kow v Example Sdn Bhd', ''), ['Tan Ah Kow', 'Tan', 'Kow']);
  for (const w of ['No', 'On', 'Ah', 'An', 'Do'])
    assert.ok(!extractPartyTerms(`${w} Lee Ming v Example Sdn Bhd`, '').includes(w), w);
});

test('F5: a side that joins a person and a company keeps the person as a private party', () => {
  for (const cn of [
    'Tan Ah Kow & Tan Holdings Sdn Bhd v Malayan Banking Berhad',
    'Tan Ah Kow and Tan Holdings Sdn Bhd v Malayan Banking Berhad',
    'Tan Ah Kow dan Tan Holdings Sdn Bhd lwn Malayan Banking Berhad',
    'TAN AH KOW & TAN HOLDINGS SDN BHD lwn MALAYAN BANKING BERHAD',
    'Tan Holdings Sdn Bhd & Tan Ah Kow v Malayan Banking Berhad',
  ]) {
    const p = parseParties(cn);
    assert.deepEqual(p.persons, ['Tan Ah Kow'], cn);
    assert.ok(p.parties.some((x) => x.org && /^Tan Holdings Sdn Bhd$/i.test(x.original)), cn);
    const r = art({ title: 'Tan Ah Kow loses claim against bank' }, { meta: { case_name: cn } });
    assert.ok(has(r, 'PRIVATE_PARTY'), cn);
    assert.ok(has(r, 'NAME_IN_DRAFT', 'block'), cn);
    assert.equal(hideCaseName(r.findings), true, cn);
    // The company keeps its own name: "Tan" inside it is not the person.
    assert.ok(!has(art({ title: 'Tan Holdings Sdn Bhd loses claim against bank' }, { meta: { case_name: cn } }), 'NAME_IN_DRAFT'), cn);
  }
  assert.deepEqual(parseParties("Dato' Lim Kok Wing & Lim Kok Wing Holdings Sdn Bhd v Maybank Berhad").persons, ["Dato' Lim Kok Wing"]);
  assert.ok(extractPartyTerms("Dato' Lim Kok Wing & Lim Kok Wing Holdings Sdn Bhd v Maybank Berhad").includes('Lim Kok Wing'));
  assert.deepEqual(parseParties('Tan Ah Kow, Lim Bee Hong & Tan Holdings Sdn Bhd v Maybank Berhad').persons, ['Tan Ah Kow', 'Lim Bee Hong']);
});

test('F5 near misses: firm and company names joined by "&", "and" or "dan" stay organisations', () => {
  for (const cn of [
    'Tan & Tan Developments Bhd v Ernst & Young PLT',
    'Lim & Tan Securities Sdn Bhd v Maybank Berhad',
    'Johnson and Johnson Sdn Bhd v Example Bhd',
    'Zaid Ibrahim & Co v Example Sdn Bhd',
    'Abdul Raman Saad & Associates v Example Sdn Bhd',
    'Rahmat Lim & Partners v Example Sdn Bhd',
    'Lim Kok Wing & Sons Sdn Bhd v Example Bhd',
    'Kedai Emas Tan dan Anak-Anak Sdn Bhd lwn Example Sdn Bhd',
    'Syarikat Perniagaan Lim dan Anak-Anak Sdn Bhd lwn Example Sdn Bhd',
    'Malayan Banking Berhad and Hong Leong Bank Berhad v Example Sdn Bhd',
  ]) assert.deepEqual(parseParties(cn).persons, [], cn);
});

const lbh = (over = {}) => restriction({ id: 9, terms: ['Lim Bee Hong'], order_text: 'Name of the complainant not to be published.', ...over });
const regGo = (text, { stage = 'article', restrictions = [lbh()], key = 'what_happened' } = {}) =>
  runGate({ edition: 'MY', stage, meta: { case_name: 'Re an application', court: 'High Court', decision_date: '2026-11-20' }, surface: { [key]: text }, restrictions, now: NOW });

test('F6 REGISTER: part of a restricted name made of short words is caught in the public text, for a lawyer', () => {
  for (const t of [
    'Lim told the court she was not paid.',
    'Bee Hong told the court she was not paid.',
    'Ms Lim told the court.',
    "Lim's evidence was accepted.",
    'LIM TOLD THE COURT SHE WAS NOT PAID.',
    'Lim Wins Unpaid Wages Claim',
  ]) {
    for (const stage of ['article', 'social']) {
      const r = regGo(t, { stage });
      assert.ok(has(r, 'REGISTER', 'lawyer'), `${stage}: ${t}`);
      assert.ok(!has(r, 'REGISTER', 'block'), `${stage}: ${t}`);
    }
  }
  // The family name on its own, even when it has two letters.
  assert.ok(has(regGo('Ng told the court she was not paid.', { restrictions: [lbh({ terms: ['Ng Mei Ling'] })] }), 'REGISTER', 'lawyer'));
  // A term with only one long word: that word alone is caught too.
  assert.ok(has(regGo('Aminah told the court.', { restrictions: [lbh({ terms: ['Siti Aminah'] })] }), 'REGISTER', 'lawyer'));
  // Two words of the name together, in the web address too.
  assert.ok(has(regGo('bee-hong-wins-wages-claim', { key: 'slug' }), 'REGISTER', 'lawyer'));
  // The whole name still blocks.
  assert.ok(has(regGo('LIM BEE HONG told the court.'), 'REGISTER', 'block'));
  // One finding for "Bee Hong", not one per word as well.
  assert.equal(find(regGo('Bee Hong told the court.'), 'REGISTER').length, 1);
});

test('F6 near misses: other people, judges and places that share a short word do not trip REGISTER', () => {
  for (const t of [
    'Lim Kok Wing University lost the appeal.',
    'Lim J dismissed the claim.',
    'Justice Lim Chong Fong dismissed the claim.',
    'The goods were shipped through Hong Kong.',
    'Hong Leong Bank Berhad won the appeal.',
    'A bee farm and its hives were sold.',
    'The limb was injured at work.',
    'The lim of the claim was not argued.',
  ]) assert.ok(!has(regGo(t), 'REGISTER'), t);
  // Short words are looked for in what we publish, not in the judgment: a judgment that mentions another Lim is not held.
  assert.ok(!has(cand('Lim told the court that he was not paid for the tiles.', {}, { restrictions: [lbh()] }), 'REGISTER'));
  // The slug alone: a single short word is not enough there, where every word is lower case.
  assert.ok(!has(regGo('lim-kok-wing-university-loses-appeal', { key: 'slug' }), 'REGISTER'));
});

test('F8 HONORIFIC_NAME: titled names in capitals and names with an apostrophe', () => {
  for (const t of [
    'MR LIM gave evidence.',
    'MR LIM GAVE EVIDENCE.',
    "Mr O'Brien gave evidence.",
    "Ms O'Neill gave evidence.",
    "MR O'BRIEN GAVE EVIDENCE.",
    'MADAM TAN GAVE EVIDENCE.',
    "DATO' SRI AHMAD GAVE EVIDENCE.",
    'ENCIK AHMAD gave evidence.',
    'MR NG gave evidence.',
  ]) {
    assert.ok(has(runGate({ edition: 'MY', stage: 'social', meta: {}, surface: { body: t }, now: NOW }), 'HONORIFIC_NAME', 'lawyer'), `social: ${t}`);
    assert.ok(has(art({ what_happened: t }), 'HONORIFIC_NAME', 'lawyer'), `article: ${t}`);
  }
});

test('F8 near misses: judges, streets and pseudonyms in capitals are not caught', () => {
  for (const t of [
    'MR JUSTICE LIM GAVE JUDGMENT.',
    'TUAN HAKIM AHMAD PRESIDED.',
    "YANG ARIF DATO' LIM PRESIDED.",
    'THE OFFICE IS ON JALAN TUN RAZAK.',
    'MS AB GAVE EVIDENCE.',
    'Ms AB gave evidence.',
    'Mr X gave evidence.',
    'Mr Justice Smith gave judgment.',
  ]) assert.ok(!has(runGate({ edition: 'MY', stage: 'social', meta: {}, surface: { body: t }, now: NOW }), 'HONORIFIC_NAME'), t);
});

const WITNESSES = ['Ravindran Muthusamy', 'Kamarul Ariffin Yusof', 'Lim Siew Ling', 'Nurul Huda Kamaruddin', 'Gopal Subramaniam', 'Tan Mei Fong', 'Azlan Shah Rahim', 'Chong Wei Liang', 'Faridah Hanim Osman', 'Suresh Kumar Pillai', 'Wong Ah Seng'];

test('F17 REGISTER: a new restriction always gets its own finding, however many an earlier one has', () => {
  const judgment = `The witnesses were ${WITNESSES.join(', ')}. The director of the respondent, Haridas Narayanan, signed the variation.${PAD}`;
  const entryA = restriction({ id: 1, terms: WITNESSES.join('\n'), order_text: 'Witness identities may not be published.' });
  for (const idB of [2, 10, 'new']) {
    const entryB = restriction({ id: idB, terms: 'Haridas Narayanan', order_text: 'Nothing identifying the director may be published.' });
    const r = art({ what_happened: 'The director of the buyer, Haridas Narayanan, signed the variation.' }, { text: judgment, restrictions: [entryA, entryB] });
    const f = find(r, 'REGISTER');
    assert.ok(f.some((x) => x.message.includes('Nothing identifying the director')), `entry ${idB}`);
    assert.equal(f.filter((x) => x.message.includes('Witness identities')).length, 10, `entry ${idB}`);
    const c = runGate({ edition: 'MY', stage: 'candidate', meta: {}, text: judgment, candidate: { id: 5, text_status: 'full' }, source: { permission: 'auto_allowed', kind: 'rss' }, restrictions: [entryA, entryB], now: NOW });
    assert.ok(find(c, 'REGISTER').some((x) => x.message.includes('Nothing identifying the director')), `candidate, entry ${idB}`);
  }
});

test('F17 near miss: one restriction is still capped at 10 findings, the tenth saying how many more', () => {
  const judgment = `The witnesses were ${WITNESSES.join(', ')}.${PAD}`;
  const f = find(cand(judgment, {}, { restrictions: [restriction({ id: 1, terms: WITNESSES.join('\n') })] }), 'REGISTER');
  assert.equal(f.length, 10);
  assert.equal(f.filter((x) => /and 1 more$/.test(x.message)).length, 1);
});

test('F19 known bodies: an acronym that is also a name part never turns a person into an organisation', () => {
  for (const [cn, kb, person] of [
    ['Mara binti Yusof v Example Sdn Bhd', ['MARA'], 'Mara binti Yusof'],
    ['Siti Uda binti Hassan v Example Sdn Bhd', ['UDA'], 'Siti Uda binti Hassan'],
    ['Ali bin Ahmad v Example Sdn Bhd', ['ALI'], 'Ali bin Ahmad'],
    ['Ros Lim v Pendaftar Pertubuhan', ['ROS'], 'Ros Lim'],
    ['MARA BINTI YUSOF v EXAMPLE SDN BHD', ['MARA'], 'Mara binti Yusof'],
    ['ROS LIM v PENDAFTAR PERTUBUHAN', ['ROS'], 'Ros Lim'],
    ['Ros Lim v Pendaftar Pertubuhan', ['ros'], 'Ros Lim'],
  ]) assert.deepEqual(parseParties(cn, { known_bodies: kb }).persons, [person], `${cn} with ${kb}`);
  const r = art({ title: 'Ros Lim loses appeal over society election' }, { meta: { case_name: 'Ros Lim v Pendaftar Pertubuhan' }, known_bodies: ['ROS'] });
  assert.ok(has(r, 'NAME_IN_DRAFT', 'block'));
  assert.ok(has(r, 'PRIVATE_PARTY'));
});

test('F19 near misses: a known body is still an organisation as a whole party, or inside a body\'s name', () => {
  assert.deepEqual(parseParties('MARA v Tan Ah Kow', { known_bodies: ['MARA'] }).persons, ['Tan Ah Kow']);
  assert.deepEqual(parseParties('The MARA v Tan Ah Kow', { known_bodies: ['MARA'] }).persons, ['Tan Ah Kow']);
  assert.deepEqual(parseParties('Kolej MARA Banting v Tan Ah Kow', { known_bodies: ['MARA'] }).persons, ['Tan Ah Kow']);
  assert.deepEqual(parseParties('Hartanah Maju v Smith', { known_bodies: ['Hartanah Maju'] }).persons, ['Smith']);
  assert.deepEqual(parseParties('HARTANAH MAJU v SMITH', { known_bodies: ['Hartanah Maju'] }).persons, ['Smith']);
  assert.deepEqual(parseParties('Hartanah Maju Development v Smith', { known_bodies: ['Hartanah Maju'] }).persons, ['Smith']);
});
