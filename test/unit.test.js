import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
const { checkTransition, parseRecord, requiredAutoFlags, checkWorkshopConfirm, reliesOnSecondary, isWorkflowRule, editionProblem, WORKFLOW_RULES } = await import('../src/workflow.js');
const { visitState, classifySource } = await import('../src/analytics.js');
const { renderText, fitSentences, plainText } = await import('../src/markdown.js');
const { generateTemplateDrafts, draftWarnings, parseSlides, UNTRANSLATED_MARK, slideKind } = await import('../src/social.js');
const { html } = await import('../src/html.js');
const { normaliseIndex, areaUrl, firstDate } = await import('../src/library.js');

const article = (over = {}) => ({
  kind: 'court_update', status: 'draft', title: 'A headline', dek: 'A summary.', what_happened: 'Something happened. Then more.',
  decision: 'The court decided this. It gave reasons.', why_it_matters: 'It matters because of this.', limits: 'It does not decide that.',
  record: 'Finding: The court found X.', author: 'A Reporter', topic: 'work', court: 'High Court', procedural_stage: 'decided_first',
  decision_date: '2026-01-05', next_step_text: '', image_path: '', ...over,
});
const src = (over = {}) => ({ title: 'Judgment', url: 'https://example.test/j', source_type: 'judgment', checked: 1, note: '', ...over });

test('html template escapes interpolated values', () => {
  assert.equal(html`<p>${'<script>"x"</script>'}</p>`.toString(), '<p>&lt;script&gt;&quot;x&quot;&lt;/script&gt;</p>');
});

test('article text renderer escapes HTML and only links http(s) or site paths', () => {
  const out = renderText('Hello <b>x</b> [ok](https://a.test) [bad](javascript:alert(1))\n\n- one\n- two');
  assert.ok(out.includes('&lt;b&gt;'));
  assert.ok(out.includes('<a href="https://a.test" rel="noopener">ok</a>'));
  assert.ok(!out.includes('href="javascript'));
  assert.ok(out.includes('<ul><li>one</li><li>two</li></ul>'));
});

test('fitSentences keeps whole sentences and does not split citations', () => {
  const text = 'In Tan v. Lim Sdn. Bhd. the court ruled for the buyer. A second sentence follows here. A third one.';
  assert.equal(fitSentences(text, 70), 'In Tan v. Lim Sdn. Bhd. the court ruled for the buyer.');
  assert.equal(plainText('**Bold** and [link](https://a.test)'), 'Bold and link');
});

test('record lines must be labelled', () => {
  const ok = parseRecord('Allegation: A said B.\nFinding: The court held C.\nNot yet known: D.');
  assert.deepEqual(ok.items.map((i) => i.type), ['allegation', 'finding', 'unknown']);
  assert.equal(parseRecord('The court held C.').problems.length, 1);
});

test('a draft cannot be source checked without sources that have been read', () => {
  assert.ok(checkTransition(article(), [], [], 'source_checked').problems.some((p) => /at least one source/.test(p)));
  assert.ok(checkTransition(article(), [src({ checked: 0 })], [], 'source_checked').problems.some((p) => /not been marked as read/.test(p)));
  assert.equal(checkTransition(article(), [src()], [], 'source_checked').ok, true);
});

test('required sections, author and case details are enforced', () => {
  const res = checkTransition(article({ limits: '', author: '', court: '', decision_date: '' }), [src()], [], 'source_checked');
  for (const re of [/Limits/, /Reporter or author/, /Court is empty/, /Decision date is required/]) assert.ok(res.problems.some((p) => re.test(p)), String(re));
});

test('an undecided case cannot carry findings or orders', () => {
  const res = checkTransition(article({ procedural_stage: 'ongoing', decision_date: '' }), [src()], [], 'source_checked');
  assert.ok(res.problems.some((p) => /nothing has been decided/.test(p)));
  const fine = checkTransition(article({ procedural_stage: 'ongoing', decision_date: '', record: 'Allegation: X is accused of Y.' }), [src()], [], 'source_checked');
  assert.equal(fine.ok, true);
});

test('stages cannot be skipped', () => {
  assert.equal(checkTransition(article(), [src()], [], 'reviewed').ok, false);
  assert.equal(checkTransition(article(), [src()], [], 'published', { approve: true }).ok, false);
  assert.equal(checkTransition(article({ status: 'source_checked' }), [src()], [], 'published', { approve: true }).ok, false);
});

test('review needs a note and every check resolved', () => {
  const a = article({ status: 'source_checked' });
  assert.ok(checkTransition(a, [src()], [], 'reviewed', {}).problems.some((p) => /review note/.test(p)));
  assert.ok(checkTransition(a, [src()], [{ flag_type: 'anonymisation', resolved: 0 }], 'reviewed', { note: 'ok' }).problems.some((p) => /Unresolved check/.test(p)));
  assert.equal(checkTransition(a, [src()], [{ flag_type: 'anonymisation', resolved: 1 }], 'reviewed', { note: 'Checked names.' }).ok, true);
});

test('publication and scheduling need explicit human approval', () => {
  const a = article({ status: 'reviewed' });
  assert.ok(checkTransition(a, [src()], [], 'published', {}).problems.some((p) => /explicit approval/.test(p)));
  assert.equal(checkTransition(a, [src()], [], 'published', { approve: true }).ok, true);
  const now = new Date('2026-06-01T00:00:00Z');
  assert.ok(checkTransition(a, [src()], [], 'scheduled', { approve: true, scheduledFor: '2026-05-01T00:00:00Z', now }).problems.some((p) => /future/.test(p)));
  assert.equal(checkTransition(a, [src()], [], 'scheduled', { approve: true, scheduledFor: '2026-06-02T00:00:00Z', now }).ok, true);
  assert.equal(checkTransition(article({ status: 'scheduled', approved_by: null }), [src()], [], 'published', {}).ok, false);
});

test('sending back or unpublishing needs a reason', () => {
  assert.equal(checkTransition(article({ status: 'published' }), [], [], 'reviewed', {}).ok, false);
  assert.equal(checkTransition(article({ status: 'published' }), [], [], 'reviewed', { note: 'Appeal allowed; needs rewriting.' }).ok, true);
});

test('automatic flags: open proceedings, uncertain status, secondary-only sourcing', () => {
  const types = (a, s) => requiredAutoFlags(a, s).map((f) => f.flag_type);
  assert.deepEqual(types(article({ procedural_stage: 'appeal_pending' }), [src()]), ['ongoing_proceedings']);
  assert.deepEqual(types(article({ procedural_stage: 'unknown' }), [src()]), ['uncertain_status']);
  assert.deepEqual(types(article(), [src({ source_type: 'secondary_news' })]), ['secondary_only']);
  assert.deepEqual(types(article(), [src()]), []);
  assert.equal(reliesOnSecondary(article(), [src({ source_type: 'secondary_news' })]), true);
  assert.equal(reliesOnSecondary(article(), [src({ checked: 0 })]), true, 'an unread judgment does not count');
  assert.equal(reliesOnSecondary(article(), [src()]), false);
});

test('automatic workflow flags carry a rule id and a key that follows the condition (A3)', () => {
  const [open] = requiredAutoFlags(article({ procedural_stage: 'appeal_pending' }), [src()]);
  assert.equal(open.rule_id, WORKFLOW_RULES.ongoing_proceedings);
  assert.equal(open.severity, 'warn');
  assert.equal(open.sticky, false);
  assert.match(open.cond_key, /^[0-9a-f]{16}$/);
  assert.ok(isWorkflowRule(open.rule_id));
  assert.equal(isWorkflowRule('FAMILY'), false);
  // The same condition gives the same key; a different open stage asks again.
  assert.equal(requiredAutoFlags(article({ procedural_stage: 'appeal_pending' }), [src()])[0].cond_key, open.cond_key);
  assert.notEqual(requiredAutoFlags(article({ procedural_stage: 'ongoing', decision_date: '' }), [src()])[0].cond_key, open.cond_key);
  // An empty stage and 'unknown' are the same condition.
  assert.equal(requiredAutoFlags(article({ procedural_stage: '' }), [src()])[0].cond_key, requiredAutoFlags(article({ procedural_stage: 'unknown' }), [src()])[0].cond_key);
});

test('only this site\'s edition can be scheduled or published (A16, A39)', () => {
  const a = article({ status: 'reviewed', edition: 'AU' });
  const res = checkTransition(a, [src()], [], 'published', { approve: true, siteEdition: 'MY' });
  assert.equal(res.ok, false);
  assert.ok(res.problems.some((p) => /AU edition/.test(p) && /MY stories only/.test(p)));
  assert.equal(checkTransition(a, [src()], [], 'published', { approve: true, siteEdition: 'AU' }).ok, true);
  const now = new Date('2026-06-01T00:00:00Z');
  assert.equal(checkTransition(a, [src()], [], 'scheduled', { approve: true, scheduledFor: '2026-06-02T00:00:00Z', now, siteEdition: 'MY' }).ok, false);
  // Drafting and review are allowed for another edition.
  assert.equal(checkTransition(article({ status: 'source_checked', edition: 'AU' }), [src()], [], 'reviewed', { note: 'ok', siteEdition: 'MY' }).ok, true);
  // A site edition that is not MY or AU publishes nothing, and neither does an article with no edition.
  assert.match(editionProblem({ edition: 'MY' }, 'my'), /not MY or AU/);
  assert.match(editionProblem({ edition: '' }, 'MY'), /unknown edition/);
  assert.equal(editionProblem({ edition: 'MY' }, 'MY'), '');
});

test('a workshop cannot be confirmed until every commercial detail is real', () => {
  const now = new Date('2026-06-01T00:00:00Z');
  const concept = { title: 'Session', presenter: '', scope: '', starts_at: '', duration_minutes: null, price_cents: null, delivery: '', delivery_details: '', capacity: null, payment_url: '', payment_instructions: '' };
  const res = checkWorkshopConfirm(concept, now);
  assert.equal(res.ok, false);
  assert.ok(res.problems.length >= 6);
  const full = { ...concept, presenter: 'A. Presenter', scope: 'Covers X, not Y.', starts_at: '2026-07-01T12:00:00Z', duration_minutes: 90, price_cents: 4900, delivery: 'Live online', delivery_details: 'Zoom', capacity: 40 };
  assert.ok(checkWorkshopConfirm(full, now).problems.some((p) => /payment link or payment instructions/.test(p)));
  assert.equal(checkWorkshopConfirm({ ...full, payment_instructions: 'Bank transfer to ...' }, now).ok, true);
  assert.equal(checkWorkshopConfirm({ ...full, payment_url: 'http://insecure.test' }, now).ok, false);
  assert.equal(checkWorkshopConfirm({ ...full, payment_instructions: 'x', starts_at: '2026-05-01T12:00:00Z' }, now).ok, false);
});

test('visit state uses dates only', () => {
  assert.deepEqual(visitState(undefined, '2026-03-02'), { newVisit: true, returning: false, next: '2026-03-02.2026-03-02' });
  assert.deepEqual(visitState('2026-03-02.2026-03-02', '2026-03-02'), { newVisit: false, returning: false, next: null });
  assert.deepEqual(visitState('2026-03-01.2026-03-01', '2026-03-02'), { newVisit: true, returning: true, next: '2026-03-01.2026-03-02' });
  assert.equal(visitState('<junk>', '2026-03-02').newVisit, true);
});

test('traffic sources are classified', () => {
  assert.equal(classifySource({ utmSource: 'Instagram', refHost: '' }), 'instagram');
  assert.equal(classifySource({ utmMedium: 'email', utmSource: 'x' }), 'newsletter');
  assert.equal(classifySource({ refHost: 'l.instagram.com' }), 'instagram');
  assert.equal(classifySource({ refHost: 'www.google.com.my' }), 'search');
  assert.equal(classifySource({ refHost: '' }), 'direct');
  assert.equal(classifySource({ refHost: 'site.test', ownHost: 'site.test' }), 'direct');
  assert.equal(classifySource({ utmSource: '<b>bad</b> value!!' }), 'bbadbvalue');
});

test('social drafts follow the editorial spine and never mislabel a hypothetical', () => {
  const a = article({ next_step_text: 'Subscribe for more.' });
  const en = generateTemplateDrafts(a, 'en', 'https://site.test/updates/x');
  const slides = parseSlides(en.carousel);
  assert.equal(slides.length, 6);
  assert.deepEqual(slides.map((s) => s.heading), ['HIGH COURT', 'WHAT HAPPENED', 'THE LEGAL POINT', 'WHY IT MATTERS', 'KEEP IN MIND', 'NEXT STEP']);
  for (const part of ['HOOK', 'WHAT HAPPENED', 'THE LEGAL POINT', 'WHY IT MATTERS', 'NEXT STEP']) assert.ok(en.reel.includes(part), part);
  assert.ok(en.caption.includes('not legal advice'));
  assert.ok(en.newsletter.endsWith('https://site.test/updates/x'));
  const ex = generateTemplateDrafts(article({ kind: 'explainer' }), 'en', 'https://site.test/x');
  assert.ok(ex.carousel.includes('hypothetical'));
  assert.ok(ex.caption.includes('hypothetical'));
});

test('an open case carries its stage into the drafts', () => {
  const en = generateTemplateDrafts(article({ procedural_stage: 'appeal_pending' }), 'en', 'https://site.test/x');
  assert.ok(en.carousel.includes('Decided, appeal pending'));
  assert.ok(en.reel.includes('Decided, appeal pending'));
});

test('Bahasa Malaysia template drafts are marked as untranslated', () => {
  const ms = generateTemplateDrafts(article(), 'ms', 'https://site.test/x');
  assert.ok(ms.carousel.includes(UNTRANSLATED_MARK));
  assert.ok(ms.carousel.includes('APA YANG BERLAKU'));
  assert.ok(draftWarnings('carousel', ms.carousel).some((w) => /untranslated/.test(w)));
  assert.equal(draftWarnings('carousel', 'HOOK\nShort.').length, 0);
});

test('library index entries are validated, confined to the library and ordered by date added', () => {
  const out = normaliseIndex([
    { t: 'Old', u: '/court-updates/a/', p: '2026-11-01' },
    { t: 'New', u: '/court-updates/b/', p: '2026-11-20', a: ['Land and property'] },
    { t: 'Elsewhere', u: 'https://evil.test/c', p: '2026-11-30' },
    { t: '', u: '/court-updates/d/' },
    'nonsense',
  ], 'https://lawgistics.my');
  assert.deepEqual(out.map((x) => x.title), ['New', 'Old']);
  assert.equal(out[0].url, 'https://lawgistics.my/court-updates/b/');
  assert.deepEqual(normaliseIndex({ not: 'a list' }), []);
  assert.match(areaUrl('Land and property'), /areas\/land-and-property\/$/);
});

test('the first full date is read from the library decision field', () => {
  assert.equal(firstDate('15 September 2026'), '2026-09-15');
  assert.equal(firstDate('7 May 2026 (orders); grounds of judgment dated 23 November 2026'), '2026-05-07');
  assert.equal(firstDate("20 November 2026 (printed as '220 November 2026', garbled)"), '2026-11-20');
  assert.equal(firstDate('Orders made 19 October 2026; grounds dated 16 November 2026'), '2026-10-19');
  assert.equal(firstDate('not stated'), '');
  assert.equal(firstDate(undefined), '');
});

test('carousel slides are recognised by their heading in either language', () => {
  assert.equal(slideKind('The legal point'), 'point');
  assert.equal(slideKind('Kedudukan umum'), 'point');
  assert.equal(slideKind('why it matters'), 'why');
  assert.equal(slideKind('Perlu diingat'), 'limits');
  assert.equal(slideKind('Something the editor wrote'), '');
});
