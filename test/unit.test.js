import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
// Nothing in this file needs a database. The data folder is pointed at a place where none can be opened (a path
// under this file), so a stray read fails here and never opens, or creates, the developer's own database.
process.env.DATA_DIR = `${fileURLToPath(import.meta.url)}/no-database`;
const { checkTransition, parseRecord, requiredAutoFlags, checkWorkshopConfirm, reliesOnSecondary } = await import('../src/workflow.js');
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
  // A page at an address of its own names the publication as the source when a reader comes from there.
  assert.equal(classifySource({ refHost: 'www.site.test', ownHost: 'help.site.test', sisterHost: 'site.test' }), 'lawgistics');
  assert.equal(classifySource({ refHost: 'help.site.test', ownHost: 'help.site.test', sisterHost: 'site.test' }), 'direct');
  assert.equal(classifySource({ refHost: 'www.google.com', ownHost: 'help.site.test', sisterHost: 'site.test' }), 'search');
  assert.equal(classifySource({ utmSource: 'legal-aid-kl', refHost: 'site.test', ownHost: 'help.site.test', sisterHost: 'site.test' }), 'legal-aid-kl', 'a listed partner comes first');
  assert.equal(classifySource({ refHost: '', ownHost: 'help.site.test', sisterHost: 'site.test' }), 'direct');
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

/* ---------- scam first aid ---------- */

const { signoffState, checkSignoff, carriesContact, proxyCheck, hostCheck, RECHECK_DAYS } = await import('../src/workflow.js');
const scam = await import('../src/scamhelp.js');
const { clientIp, createLimiter, LIMIT_WINDOW_MAX, LIMIT_SWEEP } = await import('../src/http.js');
const { config } = await import('../src/config.js');

test('a sign-off covers one exact text: it lapses when the text changes or it is withdrawn', () => {
  const now = new Date('2026-12-05T04:00:00Z');
  const signoff = (over = {}) => ({ content_hash: 'abc123', created_at: '2026-12-01T04:00:00.000Z', withdrawn_at: null, ...over });
  assert.deepEqual(signoffState(null, 'abc123', now), { live: false, state: 'none' });
  assert.deepEqual(signoffState(signoff(), 'abc123', now), { live: true, state: 'live' });
  assert.deepEqual(signoffState(signoff(), 'abc124', now), { live: false, state: 'changed' });
  assert.deepEqual(signoffState(signoff({ withdrawn_at: '2026-12-02T00:00:00.000Z' }), 'abc123', now), { live: false, state: 'withdrawn' });
  // A withdrawn sign-off stays withdrawn even if the text it covered comes back.
  assert.equal(signoffState(signoff({ withdrawn_at: '2026-12-02T00:00:00.000Z' }), 'abc123', now).live, false);
  // Past the recheck date the page stays up, with its real check date, and the workspace is told.
  const old = new Date(now.getTime() - (RECHECK_DAYS + 1) * 86400000).toISOString();
  assert.deepEqual(signoffState(signoff({ created_at: old }), 'abc123', now), { live: true, state: 'recheck_due' });
  const justInside = new Date(now.getTime() - (RECHECK_DAYS - 1) * 86400000).toISOString();
  assert.equal(signoffState(signoff({ created_at: justInside }), 'abc123', now).state, 'live');
});

test('a sign-off needs a named lawyer, what they are, both confirmations and the current text', () => {
  const ok = { signedBy: 'Aisha Rahman', signedRole: 'Advocate and Solicitor', hash: 'abc123', points: true, confirm: true };
  assert.deepEqual(checkSignoff(ok, 'abc123'), { ok: true, problems: [] });
  const cases = [
    [{ signedBy: '  ' }, /Name the lawyer/],
    [{ signedRole: '' }, /what the lawyer is/],
    [{ points: false }, /every point listed/],
    [{ confirm: false }, /approval statement/],
    [{ hash: 'abc124' }, /text has changed/],
    [{ hash: undefined }, /text has changed/],
  ];
  for (const [over, pattern] of cases) {
    const res = checkSignoff({ ...ok, ...over }, 'abc123');
    assert.equal(res.ok, false);
    assert.equal(res.problems.length, 1);
    assert.match(res.problems[0], pattern);
  }
  // Bahasa Malaysia also needs the name of whoever checked it against the English.
  assert.match(checkSignoff(ok, 'abc123', { needsLanguageCheck: true }).problems[0], /checked the Bahasa Malaysia/);
  assert.equal(checkSignoff({ ...ok, languageCheckedBy: 'Nurul Huda' }, 'abc123', { needsLanguageCheck: true }).ok, true);
  assert.equal(checkSignoff({}, 'abc123', { needsLanguageCheck: true }).problems.length, 6);
});

test('the names shown under a sign-off cannot carry a web address, an email address or a telephone number', () => {
  const ok = { signedBy: 'Aisha Rahman', signedRole: 'Advocate and Solicitor of the High Court of Malaya', hash: 'abc123', points: true, confirm: true };
  for (const fine of ['Aisha Rahman', 'Dr. Tan Mei Ling', 'Messrs. Tan & Co., Advocates and Solicitors', 'Peguam Bela dan Peguam Cara Mahkamah Tinggi Malaya', 'Called to the Bar in 2015', "Nur 'Ain binti Yusof", '']) {
    assert.equal(carriesContact(fine), false, fine);
  }
  for (const bad of ['Aisha Rahman, www.example.test', 'see https://example.test', 'aisha@example.test', 'Aisha Rahman 012-345 6789', 'Call +60 3 7627 2929', 'tanlaw.com.my']) {
    assert.equal(carriesContact(bad), true, bad);
  }
  for (const over of [{ signedBy: 'Aisha Rahman 0123456789' }, { signedRole: 'Advocate. See tanlaw.com.my' }, { languageCheckedBy: 'nurul@example.test' }]) {
    const res = checkSignoff({ ...ok, languageCheckedBy: 'Nurul Huda', ...over }, 'abc123', { needsLanguageCheck: true });
    assert.equal(res.ok, false);
    assert.match(res.problems.join(' '), /cannot hold a web address, an email address or a telephone number/);
  }
});

test('the scam help page carries the same steps, numbers and links in both languages', () => {
  const { en, ms } = scam.PAGES;
  const keys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).sort().map((k) => [k, keys(o[k])]) : Array.isArray(o) ? o.length : typeof o);
  assert.deepEqual(keys({ ...ms, sections: 0 }), keys({ ...en, sections: 0 }), 'the same fields, lists of the same length');
  assert.deepEqual(ms.sections.map((s) => s.id), en.sections.map((s) => s.id));
  assert.deepEqual(en.sections.map((s) => s.id), ['call', 'bank', 'police', 'evidence', 'second', 'help', 'you']);
  const shape = (text = '') => ({ blocks: text.split('\n\n').length, items: (text.match(/^- /gm) || []).length, links: [...text.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]) });
  en.sections.forEach((s, i) => {
    const t = ms.sections[i];
    assert.deepEqual(shape(t.body), shape(s.body), `${s.id}: same paragraphs, list items and links`);
    assert.deepEqual(shape(t.after), shape(s.after), `${s.id}: same closing paragraphs`);
    assert.equal(t.say?.lines.length, s.say?.lines.length, `${s.id}: same lines to say`);
    assert.deepEqual((t.say?.lines || []).map((l) => Boolean(l.then)), (s.say?.lines || []).map((l) => Boolean(l.then)));
    assert.deepEqual((t.places || []).map((p) => [p.phone, p.link?.url]), (s.places || []).map((p) => [p.phone, p.link?.url]), `${s.id}: same numbers and addresses`);
    assert.equal(Boolean(t.note), Boolean(s.note));
    assert.equal(t.sources.length, s.sources.length, `${s.id}: same number of sources`);
    assert.ok(s.sources.length > 0, `${s.id} cites a source`);
  });
  assert.deepEqual(ms.call.number, en.call.number);
  assert.equal(en.call.number.tel, '997');
  assert.equal(en.switchTo.lang, 'ms');
  assert.equal(ms.switchTo.lang, 'en');
  assert.notEqual(en.path, ms.path);
  assert.notEqual(en.shortPath, ms.shortPath);

  // Its about-and-privacy page says the same things in the same order in both languages.
  assert.deepEqual(en.site.sections.map((s) => s.id), ['who', 'checked', 'privacy']);
  assert.deepEqual(ms.site.sections.map((s) => s.id), en.site.sections.map((s) => s.id));
  assert.equal(ms.site.contact.id, en.site.contact.id);
  en.site.sections.forEach((s, i) => assert.deepEqual(shape(ms.site.sections[i].body), shape(s.body), `${s.id}: same paragraphs, list items and links`));
  assert.notEqual(en.site.path, ms.site.path);
});

test('the about-and-privacy page sits under its own page, and the page links to sections of it that exist', () => {
  for (const lang of scam.LANGS) {
    const page = scam.PAGES[lang];
    // Under the page's own address, so that it moves with the page and never lands among the publication's pages.
    assert.ok(page.site.path.startsWith(`${page.path}/`), page.site.path);
    const anchors = new Set([...page.site.sections.map((s) => s.id), page.site.contact.id]);
    assert.equal(anchors.size, page.site.sections.length + 1, 'each section has its own id');
    // Every link inside the text that stays on the site goes to the about-and-privacy page, at a section that is there.
    const internal = [...JSON.stringify(page).matchAll(/\]\((\/[^)]*)\)/g)].map((m) => m[1]);
    assert.deepEqual(internal.map((href) => href.split('#')[0]), internal.map(() => page.site.path), `${lang}: ${internal.join(' ')}`);
    for (const href of internal) assert.ok(anchors.has(href.split('#')[1]), `${lang}: ${href} points at a section`);
    assert.deepEqual(internal.map((href) => href.split('#')[1]).sort(), ['privacy', 'who']);
    // The about-and-privacy page does not link back into itself or anywhere else on the site.
    assert.doesNotMatch(JSON.stringify(page.site), /\]\(\//);
  }
});

test('the privacy text gives the time a reader\'s address can stay in memory, and the limiter keeps to it', () => {
  const minutes = (LIMIT_WINDOW_MAX + LIMIT_SWEEP) / 60000;
  assert.equal(minutes, 15);
  const privacy = (lang) => scam.PAGES[lang].site.sections.find((s) => s.id === 'privacy').body;
  assert.match(privacy('en'), /It stays in the server’s memory for at most 15 minutes after you last use the page, and is never written to our records\./);
  assert.match(privacy('ms'), /tidak lebih daripada 15 minit selepas kali terakhir anda menggunakan halaman itu/);

  const MIN = 60000;
  const limiter = createLimiter();
  const t0 = 1_000_000_000_000;
  // Four are let through in ten minutes, the fifth is not, and a refused request is not remembered.
  for (let i = 0; i < 4; i++) assert.equal(limiter.allow('scam-yes:203.0.113.9', 4, 10 * MIN, t0 + i * 1000), true);
  assert.equal(limiter.allow('scam-yes:203.0.113.9', 4, 10 * MIN, t0 + 5000), false);
  assert.equal(limiter.allow('scam-yes:198.51.100.7', 4, 10 * MIN, t0 + 5000), true, 'another reader is not held back');
  assert.equal(limiter.size(), 2);
  // Once the window has passed the reader is let through again.
  assert.equal(limiter.allow('scam-yes:203.0.113.9', 4, 10 * MIN, t0 + 10 * MIN + 4000), true);

  // A sweep drops every address whose requests have aged out. Nothing is left 15 minutes after a reader's last request.
  const quiet = createLimiter();
  quiet.allow('scam-call:203.0.113.9', 20, 10 * MIN, t0);
  quiet.sweep(t0 + 10 * MIN - 1);
  assert.equal(quiet.size(), 1, 'still inside its window');
  quiet.sweep(t0 + 10 * MIN);
  assert.equal(quiet.size(), 0);
  // The sweep runs every five minutes, so the last one that can find the address is under 15 minutes after the request.
  assert.ok(10 * MIN + LIMIT_SWEEP <= minutes * MIN);
  // A caller cannot ask for a longer memory than that: a longer window is cut to ten minutes.
  const long = createLimiter();
  long.allow('login:203.0.113.9', 6, 24 * 60 * MIN, t0);
  long.sweep(t0 + LIMIT_WINDOW_MAX);
  assert.equal(long.size(), 0);
  // A limit of nothing lets nothing through and remembers nothing.
  assert.equal(long.allow('x:203.0.113.9', 0, 10 * MIN, t0), false);
  assert.equal(long.size(), 0);
});

test('the limiter forgets a reader on its own timer, within 15 minutes of their last request', (t) => {
  // The promise is made to a reader who may never come back, so it cannot rest on anyone asking about their address
  // again. Here nothing is asked and nothing is swept by hand. Only the clock moves.
  const MIN = 60000;
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000_000_000 });
  const limiter = createLimiter();
  t.mock.timers.tick(1); // the worst moment to arrive: just after a sweep
  assert.equal(limiter.allow('scam-call:203.0.113.9', 20, 10 * MIN), true);
  assert.equal(limiter.allow('signup:203.0.113.9', 5, 24 * 60 * MIN), true, 'a caller that asks for a day is given ten minutes');
  assert.equal(limiter.size(), 2);
  // (The test clock jumps to the end of a step before it runs what fell due, so each sweep is stepped to on its own.)
  t.mock.timers.tick(5 * MIN - 1); // the sweep at five minutes
  t.mock.timers.tick(5 * MIN); // the sweep at ten: the requests are a millisecond short of ten minutes old
  assert.equal(limiter.size(), 2, 'the ten-minute sweep comes a millisecond too soon to drop it');
  t.mock.timers.tick(5 * MIN - 1);
  assert.equal(limiter.size(), 2, 'one millisecond short of the next sweep it is still held');
  t.mock.timers.tick(1);
  assert.equal(limiter.size(), 0, 'at the 15-minute sweep it is gone, with nobody asking');

  // A request that is refused is not remembered, so being refused does not keep a reader's address any longer.
  const busy = createLimiter();
  assert.equal(busy.allow('scam-yes:203.0.113.9', 1, 10 * MIN), true);
  t.mock.timers.tick(9 * MIN);
  assert.equal(busy.allow('scam-yes:203.0.113.9', 1, 10 * MIN), false);
  t.mock.timers.tick(1 * MIN);
  assert.equal(busy.size(), 0, 'gone ten minutes after the request that was let through');
});

test('the scam help page links only to web addresses and site paths, and its numbers are plain digits', () => {
  for (const lang of scam.LANGS) {
    const page = scam.PAGES[lang];
    const text = JSON.stringify(page);
    for (const s of scam.pageSources(lang)) assert.match(s.url, /^https:\/\/[a-z0-9.-]+\//, s.url);
    for (const m of text.matchAll(/\]\(([^)]+)\)/g)) assert.match(m[1], /^(https:\/\/|\/[a-z])/, m[1]);
    for (const s of page.sections) for (const p of s.places || []) {
      if (p.phone) assert.match(p.phone.tel, /^\+?\d{3,12}$/, p.name);
      if (p.link) assert.match(p.link.url, /^https:\/\//, p.name);
    }
    const urls = scam.pageSources(lang).map((s) => s.url);
    assert.equal(new Set(urls).size, urls.length, 'each source is listed once');
    // The page gives first steps. It does not sell, sign people up or call itself a lawyer.
    assert.doesNotMatch(text, /newsletter|subscribe|\bmelanggan\b|\blanggan(an)?\b|our lawyers|peguam kami|platform|consultation|AI lawyer|peguam AI/i);
    // A typed dash is easy to misread on a small screen; the house style is plain sentences.
    assert.doesNotMatch(text, /[–—]/);
  }
});

test('any change to what a reader sees changes the text version', () => {
  for (const lang of scam.LANGS) {
    assert.match(scam.contentHash(lang), /^[0-9a-f]{12}$/);
    assert.equal(scam.versionOf(lang, structuredClone(scam.PAGES)), scam.contentHash(lang), 'the same text gives the same version');
  }
  assert.notEqual(scam.contentHash('en'), scam.contentHash('ms'));
  const edits = [
    (p) => { p.sections[0].body = p.sections[0].body.replace('within 24 hours', 'within 48 hours'); },
    (p) => { p.call.number.tel = '998'; },
    (p) => { p.sections[5].places[0].phone = { tel: '999', text: '999' }; },
    (p) => { p.pledge += ' '; },
    (p) => { p.sections[0].sources.pop(); },
    (p) => { p.ui.feedback.yes = 'Yes!'; },
    // The line shown with stories about scams, and the line under the call button, are part of the text too.
    (p) => { p.teaser.line = p.teaser.line.replace('997', '999'); },
    (p) => { delete p.call.otherPhone; },
    // So is its about-and-privacy page, and the line shown when an address holds no page.
    (p) => { p.site.sections[2].body = p.site.sections[2].body.replace('15 minutes', '30 minutes'); },
    (p) => { p.site.sections[0].body = p.site.sections[0].body.replace('Nobody named on it has paid to be listed.', ''); },
    (p) => { p.site.title += '!'; },
    (p) => { p.site.contact.reply = ''; },
    (p) => { p.ui.notFound = 'Nothing here.'; },
  ];
  for (const edit of edits) {
    const copy = structuredClone(scam.PAGES);
    edit(copy.en);
    assert.notEqual(scam.versionOf('en', copy), scam.contentHash('en'));
  }
});

test('the Bahasa Malaysia sign-off covers the English it was checked against, and every sign-off covers its share picture', () => {
  // Correct a word of the English. Both versions change, so both pages come down until each is signed off again:
  // the Bahasa Malaysia was approved as a match for an English text that no longer exists.
  const en = structuredClone(scam.PAGES);
  en.en.about.change = en.en.about.change.replace('follow them', 'do as they say');
  assert.notEqual(scam.versionOf('en', en), scam.contentHash('en'));
  assert.notEqual(scam.versionOf('ms', en), scam.contentHash('ms'));
  // Correct a word of the Bahasa Malaysia. The English page is untouched.
  const ms = structuredClone(scam.PAGES);
  ms.ms.about.change += ' ';
  assert.equal(scam.versionOf('en', ms), scam.contentHash('en'));
  assert.notEqual(scam.versionOf('ms', ms), scam.contentHash('ms'));

  // The picture is shown to the public under the same sign-off. Redrawn or missing, it is a new version of its own language only.
  const cards = { en: scam.shareCard('en'), ms: scam.shareCard('ms') };
  for (const lang of scam.LANGS) assert.equal(scam.versionOf(lang, scam.PAGES, cards), scam.contentHash(lang));
  const redrawn = { ...cards, en: Buffer.concat([cards.en, Buffer.from([0])]) };
  assert.notEqual(scam.versionOf('en', scam.PAGES, redrawn), scam.contentHash('en'));
  assert.equal(scam.versionOf('ms', scam.PAGES, redrawn), scam.contentHash('ms'));
  assert.notEqual(scam.versionOf('ms', scam.PAGES, { ...cards, ms: null }), scam.contentHash('ms'));
});

test('points for the lawyer are filed under a real section, and a page that cannot be checked is not public', () => {
  // "all" is the whole page, "ms" the Bahasa Malaysia text, "site" the about-and-privacy page.
  const ids = new Set(['all', 'ms', 'site', ...scam.PAGES.en.sections.map((s) => s.id)]);
  for (const [key, notes] of Object.entries(scam.REVIEW_NOTES)) {
    assert.ok(ids.has(key), `"${key}" is a section of the page`);
    assert.ok(Array.isArray(notes) && notes.length && notes.every((n) => typeof n === 'string' && n.trim()), key);
  }
  // No database can be opened in this file, so the sign-off cannot be read. The answer must be "not public", never an error.
  assert.throws(() => scam.status('en'));
  assert.deepEqual(scam.liveLangs(), []);
  // The same goes for the list of partner names: if it cannot be read, no link's tag is trusted.
  assert.deepEqual(scam.partners(), []);
});

test('a partner name is lower-case words and hyphens, so it can never be a number or an address', () => {
  assert.deepEqual(scam.parsePartners('Legal-Aid-KL\nbar-council, whatsapp  bar-council'), { names: ['legal-aid-kl', 'bar-council', 'whatsapp'], rejected: [], tooMany: false });
  const res = scam.parsePartners('901231-14-5678 klinik2 a ahmad@mail.test http://x.test ok-name');
  assert.deepEqual(res.names, ['ok-name']);
  assert.deepEqual(res.rejected, ['901231-14-5678', 'klinik2', 'a', 'ahmad@mail.test', 'http://x.test']);
  assert.deepEqual(scam.parsePartners(''), { names: [], rejected: [], tooMany: false });
  const many = scam.parsePartners(Array.from({ length: scam.MAX_PARTNERS + 1 }, (_, i) => `partner-${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`).join('\n'));
  assert.equal(many.tooMany, true);
  assert.equal(many.names.length, scam.MAX_PARTNERS);
});

test('the reader\'s address for rate limits is the one our own proxy wrote, never one the reader sent', () => {
  const req = (xff) => ({ headers: xff === undefined ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: '10.0.0.1' } });
  const was = config.trustProxy;
  try {
    config.trustProxy = 0;
    assert.equal(clientIp(req('1.2.3.4')), '10.0.0.1', 'with no proxy of ours, the header is whatever the sender typed');
    config.trustProxy = 1;
    assert.equal(clientIp(req('203.0.113.9')), '203.0.113.9');
    // A made-up first entry changes nothing: the proxy still adds the real address at the end.
    assert.equal(clientIp(req('1.1.1.1, 203.0.113.9')), '203.0.113.9');
    assert.equal(clientIp(req('9.9.9.9, 8.8.8.8 ,203.0.113.9')), '203.0.113.9');
    assert.equal(clientIp(req(undefined)), '10.0.0.1');
    config.trustProxy = 2;
    assert.equal(clientIp(req('1.1.1.1, 203.0.113.9, 172.16.0.5')), '203.0.113.9', 'a CDN in front of the host\'s proxy');
    assert.equal(clientIp(req('203.0.113.9')), '10.0.0.1', 'fewer entries than proxies: fall back to the connection');
  } finally {
    config.trustProxy = was;
  }
});

test('the dashboard says when the proxy setting does not match the request it is looking at', () => {
  assert.equal(proxyCheck(0, 0).ok, true);
  assert.equal(proxyCheck(1, 1).ok, true);
  assert.equal(proxyCheck(2, 2).ok, true);
  const unset = proxyCheck(1, 0);
  assert.equal(unset.ok, false);
  assert.equal(Boolean(unset.optional), false);
  assert.match(unset.how, /TRUST_PROXY is not set, so every reader looks like one address\. Set TRUST_PROXY=1/);
  const tooHigh = proxyCheck(1, 2);
  assert.equal(tooHigh.ok, false);
  assert.equal(Boolean(tooHigh.optional), false);
  assert.match(tooHigh.how, /TRUST_PROXY is 2, but this request came through one proxy/);
  // Set with no proxy in front, the app would believe whatever address a reader's software sends.
  const noProxy = proxyCheck(0, 1);
  assert.equal(noProxy.ok, false);
  assert.equal(Boolean(noProxy.optional), false);
  assert.match(noProxy.how, /TRUST_PROXY is 1, but this request did not come through a proxy that adds X-Forwarded-For\. While it is set, a reader's own software could send a made-up address and dodge the rate limits\. Unset TRUST_PROXY/);
  // More entries than proxies may only mean the editor's own network added one, so this is shown as advice.
  const more = proxyCheck(2, 1);
  assert.equal(more.ok, false);
  assert.equal(more.optional, true);
  assert.match(more.how, /set TRUST_PROXY=2/);
});

test('the dashboard says when the server cannot tell the scam first aid address from the publication\'s', () => {
  // The two addresses are told apart by the Host header. The workspace is opened at the publication's address, so the
  // Host of that request should be the publication's. If a proxy rewrites it, the scam first aid address cannot work.
  const fine = hostCheck('site.test', 'site.test', 'help.site.test');
  assert.equal(fine.ok, true);
  assert.match(fine.label, /Scam first aid has its own address \(help\.site\.test\)/);
  assert.equal(hostCheck('SITE.test', 'site.test', 'help.site.test').ok, true);
  for (const seen of ['10.0.0.5:3000', 'app.internal', '', undefined]) {
    const res = hostCheck(seen, 'site.test', 'help.site.test');
    assert.equal(res.ok, false, String(seen));
    assert.equal(Boolean(res.optional), false);
    assert.match(res.how, /help\.site\.test will show the publication instead of the scam first aid page\. Set the proxy to pass the Host header through unchanged/);
  }
});

test('a share card is used only if it was drawn with the page\'s current headline, number and name', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  for (const lang of scam.LANGS) {
    const png = scam.shareCard(lang);
    assert.ok(Buffer.isBuffer(png), `The ${lang} share card is missing or shows older words. Run: node scripts/scam-share-cards.mjs`);
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    // The address carries the text version, so a re-signed page never reuses an address a chat app has stored a picture for.
    assert.equal(scam.cardPath(lang), `${scam.PAGES[lang].path}/share-${scam.contentHash(lang)}.png`);
  }
  // A card drawn with other words is refused, and so is a folder with no cards in it.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-'));
  try {
    assert.equal(scam.readCard(dir, 'en'), null);
    fs.copyFileSync(path.join(scam.CARD_DIR, 'en.png'), path.join(dir, 'en.png'));
    fs.writeFileSync(path.join(dir, 'text.json'), JSON.stringify({ en: { ...scam.cardText('en'), number: '999' } }));
    assert.equal(scam.readCard(dir, 'en'), null);
    fs.writeFileSync(path.join(dir, 'text.json'), JSON.stringify({ en: scam.cardText('en') }));
    assert.ok(Buffer.isBuffer(scam.readCard(dir, 'en')));
    assert.equal(scam.readCard(dir, 'ms'), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
