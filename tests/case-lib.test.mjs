import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Lib = require('../assets/js/case-lib.js');
const qa = JSON.parse(readFileSync(new URL('./fixtures/qa-cases.json', import.meta.url), 'utf8'));

test('slug: lower case, letters and digits, single hyphens', () => {
  assert.equal(Lib.slug('WA-22NCvC-456-07.2025'), 'wa-22ncvc-456-07-2025');
  assert.equal(Lib.slug('J-04(IM)-122-03.2024'), 'j-04-im-122-03-2024');
  assert.equal(Lib.slug('B-02(NCvC)(A)-1344-08.2024'), 'b-02-ncvc-a-1344-08-2024');
  assert.equal(Lib.slug('WA-23NCvC-106-12.2025 (1)'), 'wa-23ncvc-106-12-2025-1');
  assert.equal(Lib.slug('  --x/Y 1--  '), 'x-y-1');
});

test('words: punctuation, slashes and apostrophes separate words', () => {
  assert.deepEqual(Lib.words('WA-22NCvC-456-07.2025'), ['wa', '22ncvc', '456', '07', '2025']);
  assert.deepEqual(Lib.words("Dato' Dr Ghazali bin Ismail & Anor"), ['dato', 'dr', 'ghazali', 'bin', 'ismail', 'anor']);
  assert.deepEqual(Lib.words('Datô'), ['dato']);
});

const cases = [
  { suit: 'WA-22NCvC-456-07.2025', title: "Dato' Dr Ghazali bin Ismail v Syarikat Pembenaan Sdn Bhd", court: 'High Court of Malaya at Kuala Lumpur', coram: 'Noradura binti Hamzah, Judicial Commissioner', category: 'Tort & Negligence', summary: 'Flooding from temporary culverts.', keyPoint: 'A contractor can be liable.', plain: '', outcome: '' },
  { suit: 'J-04(IM)-122-03.2024', title: 'Acme Sdn Bhd v Beta Holdings Bhd', court: 'High Court of Malaya at Johor Bahru', coram: 'Raja Segaran a/l S. Krishnan, Judicial Commissioner', category: 'Company Law', summary: 'Winding up petition dismissed.', keyPoint: 'Disputed debt.', plain: '', outcome: '' },
];
const index = Lib.buildIndex(cases);

test('search: every typed word matches the START of a word', () => {
  const hit = (q) => Lib.search(index, q).map((c) => c.suit);
  assert.deepEqual(hit('ghaz'), ['WA-22NCvC-456-07.2025']);        // start of a party name
  assert.deepEqual(hit('azali'), []);                              // the middle of a word does not match
  assert.deepEqual(hit('dato dr ghazali'), ['WA-22NCvC-456-07.2025']);
  assert.deepEqual(hit('flood'), ['WA-22NCvC-456-07.2025']);
  assert.deepEqual(hit('high court johor'), ['J-04(IM)-122-03.2024']);
  assert.deepEqual(hit('noradura'), ['WA-22NCvC-456-07.2025']);     // the judge
  assert.deepEqual(hit('company law'), ['J-04(IM)-122-03.2024']);   // the category
  assert.equal(hit('').length, 2);
  assert.equal(hit('   ').length, 2);
});

test('search: a full case number, typed any way, finds its case', () => {
  const hit = (q) => Lib.search(index, q).map((c) => c.suit);
  assert.deepEqual(hit('WA-22NCvC-456-07.2025'), ['WA-22NCvC-456-07.2025']);
  assert.deepEqual(hit('wa 22ncvc 456 07 2025'), ['WA-22NCvC-456-07.2025']);
  assert.deepEqual(hit('J-04(IM)-122-03.2024'), ['J-04(IM)-122-03.2024']);
  assert.deepEqual(hit('22ncv'), ['WA-22NCvC-456-07.2025']);
  assert.deepEqual(hit('456'), ['WA-22NCvC-456-07.2025']);
});

test('search: reads the record, not the text of a link on the page', () => {
  // "eJudgment", "Read" and "Full" are link text on every card. None is in a record.
  for (const q of ['ejudgment', 'read the full note', 'view']) assert.deepEqual(Lib.search(index, q), []);
});

test('highlight: marks the start of each matching word, and escapes everything else', () => {
  assert.equal(Lib.highlight('Ghazali bin Ismail', ['ghaz']), '<mark>Ghaz</mark>ali bin Ismail');
  assert.equal(Lib.highlight('A & B <i>', ['b']), 'A &amp; <mark>B</mark> &lt;i&gt;');
  assert.equal(Lib.highlight('plain', []), 'plain');
  assert.equal(Lib.highlight('x', ['y']), 'x');
});

test('singleJudge: one named judge only', () => {
  assert.deepEqual(Lib.singleJudge('Noradura binti Hamzah, Judicial Commissioner'), { name: 'Noradura binti Hamzah', rank: 'Judicial Commissioner' });
  assert.deepEqual(Lib.singleJudge('YA Raja Segaran A/L S. Krishnan, Judicial Commissioner'), { name: 'Raja Segaran A/L S. Krishnan', rank: 'Judicial Commissioner' });
  assert.equal(Lib.singleJudge('Azhahari Kamal bin Ramli, JCA; Ahmad Kamal bin Md. Shahid, JCA; Nadzarin bin Wok Nordin, JCA'), null);
  assert.equal(Lib.singleJudge('Raja Segaran a/l ..., Judicial Commissioner (name partly illegible in source document)'), null);
  assert.equal(Lib.singleJudge(''), null);
  assert.equal(Lib.singleJudge(undefined), null);
  assert.equal(Lib.singleJudge('Azizan Md. Arshad, Judge').name, 'Azizan Md. Arshad');
});

test('related: three other public cases, same category first, never itself, same every time', () => {
  const many = [];
  for (let i = 0; i < 8; i++) many.push({ suit: 'S-' + i, date: '2026-01-0' + (i + 1), category: i < 4 ? 'A' : 'B', court: 'High Court of Malaya', statutes: i === 3 ? ['Evidence Act 1950'] : [] });
  many[0].statutes = ['Evidence Act 1950'];
  const r = Lib.related(many, many[0]);
  assert.equal(r.length, 3);
  assert.ok(!r.includes(many[0]));
  assert.equal(r[0].suit, 'S-3'); // same category and a shared statute
  assert.deepEqual(Lib.related(many, many[0]).map((c) => c.suit), r.map((c) => c.suit));
  many[1].withheld = 'a lawyer decided';
  assert.ok(!Lib.related(many, many[0]).includes(many[1]));
});

test('question and answer rules (shared fixtures, also run by the Python tests)', () => {
  for (const f of qa) {
    const problems = Lib.validateQA(f.question, f.answer);
    if (f.ok) assert.deepEqual(problems, [], f.why);
    else {
      assert.ok(problems.length > 0, f.why + ': expected a problem');
      assert.ok(problems.join(' | ').toLowerCase().includes(f.contains.toLowerCase()), `${f.why}: expected "${f.contains}" in ${JSON.stringify(problems)}`);
    }
  }
});

test('words: typographic punctuation and invisible characters separate words', () => {
  assert.deepEqual(Lib.words('Dato’ Dr Ghazali'), ['dato', 'dr', 'ghazali']);
  assert.deepEqual(Lib.words('Ahmad—Ali'), ['ahmad', 'ali']);
  assert.deepEqual(Lib.words('2019–2020'), ['2019', '2020']);
  assert.deepEqual(Lib.words('“Acme” v Beta'), ['acme', 'v', 'beta']);
  assert.deepEqual(Lib.words('Ahmad​Ali'), ['ahmad', 'ali']);
});

test('search: a curly apostrophe in the data is found by a straight one, and the other way round', () => {
  const rows = [{ suit: 'X-1', title: 'Dato’ Dr Ghazali v Beta Sdn Bhd', court: '', coram: '', category: '', summary: '' }];
  const idx = Lib.buildIndex(rows);
  assert.equal(Lib.search(idx, "Dato' Dr Ghazali").length, 1);
  assert.equal(Lib.search(idx, 'dato’ dr').length, 1);
});

test('singleJudge: the forms the data really uses', () => {
  const one = (s) => Lib.singleJudge(s);
  assert.deepEqual(one('Alice Loke Yee Ching, Judge, High Court Kuala Lumpur'), { name: 'Alice Loke Yee Ching', rank: 'Judge' });
  assert.deepEqual(one('Manira binti Mohd Nor, Judicial Commissioner (Pesuruhjaya Kehakiman)'), { name: 'Manira binti Mohd Nor', rank: 'Judicial Commissioner' });
  assert.deepEqual(one('Moses Susayan J'), { name: 'Moses Susayan', rank: 'Judge' });
  assert.deepEqual(one('Moses Susayan, J'), { name: 'Moses Susayan', rank: 'Judge' });
  assert.deepEqual(one('JC Noradura binti Hamzah'), { name: 'Noradura binti Hamzah', rank: 'Judicial Commissioner' });
  assert.deepEqual(one('Noradura binti Hamzah (High Court Judge)'), { name: 'Noradura binti Hamzah', rank: 'Judge' });
  assert.deepEqual(one('Ahmad bin Ali'), { name: 'Ahmad bin Ali', rank: '' });   // a lone name, no rank claimed
});

test('singleJudge: a bench, a registrar or anything unclear gives no judge', () => {
  const none = (s) => Lib.singleJudge(s);
  assert.equal(none('Ahmad bin Ali J and Ong Chee Kwan J'), null);
  assert.equal(none('Ahmad bin Ali & Ong Chee Kwan, JJCA'), null);
  assert.equal(none('Ahmad bin Ali, JCA and Ong Chee Kwan, JCA'), null);
  assert.equal(none('Ahmad bin Ali J\nOng Chee Kwan J'), null);
  assert.equal(none('Aida binti Ismail, Senior Assistant Registrar'), null);
  assert.equal(none('Aida binti Ismail, Deputy Registrar'), null);
});

test('isBench: more than one judge sat', () => {
  assert.equal(Lib.isBench('Ahmad bin Ali J and Ong Chee Kwan J'), true);
  assert.equal(Lib.isBench('A, JCA; B, JCA; C, JCA'), true);
  assert.equal(Lib.isBench('Noradura binti Hamzah, Judicial Commissioner'), false);
  assert.equal(Lib.isBench(''), false);
});

test('judgmentUrl: trimmed, and only a clean https link on kehakiman.gov.my counts as the case\'s own', () => {
  const base = { suit: 'X-1', title: 'A v B' };
  assert.equal(Lib.hasOwnJudgmentUrl(Object.assign({ judgmentUrl: '  https://ejudgment.kehakiman.gov.my/x?id=1  ' }, base)), true);
  assert.equal(Lib.judgmentUrl(Object.assign({ judgmentUrl: '  https://ejudgment.kehakiman.gov.my/x?id=1  ' }, base)), 'https://ejudgment.kehakiman.gov.my/x?id=1');
  assert.equal(Lib.hasOwnJudgmentUrl(Object.assign({ judgmentUrl: 'http://ejudgment.kehakiman.gov.my/x' }, base)), false);
  assert.equal(Lib.hasOwnJudgmentUrl(Object.assign({ judgmentUrl: 'https://evil.example/x' }, base)), false);
  assert.equal(Lib.hasOwnJudgmentUrl(base), false);
});

test('answer: a company suffix ends a sentence only when the next word starts a new one', () => {
  assert.deepEqual(Lib.validateAnswer('The court held that the buyer must pay the balance of the price because the contract made it due on completion against Beta Foods Sdn Bhd.'), []);
  const two = Lib.validateAnswer('The court held that the buyer must pay the balance because the contract made it due on completion with Beta Foods Sdn Bhd. Costs were also awarded to the seller and the appeal was dismissed.');
  assert.ok(two.join(' ').toLowerCase().includes('one sentence'), JSON.stringify(two));
  assert.equal(Lib.validateAnswer('The court held that Acme Co. Ltd. could keep the deposit because the buyer failed to pay the balance on the date the agreement set.').length, 0);
});
