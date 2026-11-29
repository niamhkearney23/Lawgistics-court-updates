import { fitSentences, plainText, sentences } from './markdown.js';
import { TOPIC_BY_SLUG, KINDS, STAGES, lookup } from './constants.js';

/**
 * Template-based social drafts.
 *
 * Every draft follows the same editorial spine:
 *   Hook -> What happened -> Legal point -> Why it matters -> Useful next step
 * and is adapted to the format. Text is selected from the reviewed article in whole sentences;
 * nothing is invented. Drafts are a starting point for an editor, never auto-published.
 */

export const SLIDE_BREAK = '\n---\n';

const L = lookup({
  en: {
    kicker: { court_update: 'Court update', explainer: 'Can they do that?' },
    hypothetical: 'A hypothetical explainer, not a report of a real case.',
    what: { court_update: 'What happened', explainer: 'The situation' },
    point: { court_update: 'The legal point', explainer: 'The general position' },
    why: 'Why it matters',
    limits: 'Keep in mind',
    next: 'Next step',
    disclaimer: 'General information, not legal advice. One decision on its own facts does not settle every case.',
    disclaimerExplainer: 'General information, not legal advice. Your contract and your facts can change the answer.',
    linkInBio: 'Full explainer and sources: link in bio.',
    defaultNext: 'Get selected Malaysian legal developments explained simply. Subscribe to our newsletter (link in bio).',
    readMore: 'Read the full update',
    stageLabel: 'Where the case stands',
    toCamera: 'to camera',
    onScreen: 'On screen',
    length: 'LENGTH: 35 to 45 seconds, about 110 spoken words. Cut lines rather than speeding up.',
    untranslated: '',
  },
  ms: {
    kicker: { court_update: 'Kemas kini mahkamah', explainer: 'Boleh ke mereka buat begitu?' },
    hypothetical: 'Penjelasan berdasarkan situasi andaian, bukan laporan kes sebenar.',
    what: { court_update: 'Apa yang berlaku', explainer: 'Situasinya' },
    point: { court_update: 'Isu undang-undang', explainer: 'Kedudukan umum' },
    why: 'Kenapa ia penting',
    limits: 'Perlu diingat',
    next: 'Langkah seterusnya',
    disclaimer: 'Maklumat am sahaja, bukan nasihat undang-undang. Satu keputusan berdasarkan faktanya sendiri tidak menentukan semua kes.',
    disclaimerExplainer: 'Maklumat am sahaja, bukan nasihat undang-undang. Kontrak dan fakta anda boleh mengubah jawapannya.',
    linkInBio: 'Penjelasan penuh dan sumber: pautan di bio.',
    defaultNext: 'Dapatkan perkembangan undang-undang Malaysia terpilih, dijelaskan dengan mudah. Langgan surat berita kami (pautan di bio).',
    readMore: 'Baca kemas kini penuh',
    stageLabel: 'Status kes',
    toCamera: 'terus ke kamera',
    onScreen: 'Teks di skrin',
    length: 'TEMPOH: 35 hingga 45 saat, kira-kira 110 patah perkataan. Buang ayat, jangan cakap lebih laju.',
    untranslated: '[TERJEMAH] ',
  },
});

const HASHTAGS = lookup({
  work: ['#PekerjaMalaysia', '#EmploymentLaw'],
  'renting-property': ['#HomebuyersMalaysia', '#PropertyLaw'],
  consumers: ['#ConsumerRights', '#HakPengguna'],
  scams: ['#ScamAlert', '#ScamMalaysia'],
  family: ['#FamilyLaw'],
  business: ['#SMEMalaysia', '#BusinessLaw'],
});

export const UNTRANSLATED_MARK = '[TERJEMAH]';

export function buildParts(article) {
  const isExplainer = article.kind === 'explainer';
  return {
    isExplainer,
    hook: plainText(article.hook),
    title: plainText(article.title),
    place: [article.court, article.court_place].filter(Boolean).join(' · '),
    dek: plainText(article.dek),
    what: fitSentences(article.what_happened, 270),
    point: fitSentences(article.decision, 270),
    why: fitSentences(article.why_it_matters, 270),
    limits: fitSentences(article.limits, 240),
    next: plainText(article.next_step_text),
    whyOne: sentences(article.why_it_matters)[0] || '',
    pointOne: sentences(article.decision)[0] || '',
    stage: !isExplainer && STAGES[article.procedural_stage] ? STAGES[article.procedural_stage] : null,
    topic: TOPIC_BY_SLUG[article.topic]?.name || '',
  };
}

/** Returns { carousel, reel, caption, newsletter } as editable plain text. */
export function generateTemplateDrafts(article, lang, url) {
  const t = L[lang] || L.en;
  const p = buildParts(article);
  const u = t.untranslated; // marks article text that still needs translating
  const kicker = t.kicker[article.kind] + (p.topic && lang === 'en' ? ` · ${p.topic}` : '');
  const disclaimer = p.isExplainer ? t.disclaimerExplainer : t.disclaimer;
  const next = p.next ? u + p.next : t.defaultNext;

  const slides = [
    [(p.place && !p.isExplainer ? p.place : kicker).toUpperCase(), p.hook ? u + p.hook : '', u + p.title, p.isExplainer ? t.hypothetical : ''],
    [t.what[article.kind].toUpperCase(), u + p.what],
    [t.point[article.kind].toUpperCase(), u + p.point, p.stage && p.stage.open ? `${t.stageLabel}: ${u}${p.stage.label}. ${u}${p.stage.note}` : ''],
    [t.why.toUpperCase(), u + p.why],
    [t.limits.toUpperCase(), u + p.limits],
    [t.next.toUpperCase(), next, t.linkInBio],
  ];
  const carousel = slides.map((s) => s.filter(Boolean).join('\n')).join(SLIDE_BREAK);

  const reel = [
    t.length,
    '',
    `[0-3s] HOOK (${t.toCamera})`,
    `"${u}${p.hook ? p.hook + ' ' : ''}${p.title}"`,
    `${t.onScreen}: ${p.place && !p.isExplainer ? p.place : kicker}`,
    '',
    `[3-12s] ${t.what[article.kind].toUpperCase()}`,
    `"${u}${fitSentences(article.what_happened, 200)}"`,
    '',
    `[12-22s] ${t.point[article.kind].toUpperCase()}`,
    `"${u}${fitSentences(article.decision, 260)}"`,
    p.stage && p.stage.open ? `${t.onScreen}: ${t.stageLabel}: ${u}${p.stage.label}` : '',
    '',
    `[22-32s] ${t.why.toUpperCase()}`,
    `"${u}${fitSentences(article.why_it_matters, 200)}"`,
    '',
    `[32-40s] ${t.next.toUpperCase()}`,
    `"${disclaimer} ${t.linkInBio}"`,
    p.isExplainer ? `${t.onScreen}: ${t.hypothetical}` : '',
  ]
    .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
    .join('\n')
    .trim();

  const tags = ['#Lawgistics', '#MalaysiaLaw', p.isExplainer ? '#CanTheyDoThat' : '#CourtUpdate', ...(HASHTAGS[article.topic] || [])];
  const caption = [
    u + (p.hook ? p.hook + ' ' : '') + p.title,
    '',
    u + p.dek,
    p.whyOne ? u + p.whyOne : '',
    '',
    p.isExplainer ? t.hypothetical + ' ' + disclaimer : disclaimer,
    t.linkInBio,
    '',
    tags.join(' '),
  ]
    .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
    .join('\n')
    .trim();

  const newsletter = [`${u}${p.title}.`, u + p.dek, p.pointOne ? u + p.pointOne : '', p.whyOne ? u + p.whyOne : '', `${t.readMore}: ${url}`]
    .filter(Boolean)
    .join(' ');

  return { carousel, reel, caption, newsletter };
}

export function parseSlides(content) {
  return String(content || '')
    .split(/\n-{3,}\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [heading, ...rest] = s.split('\n');
      return { heading, lines: rest.filter(Boolean) };
    });
}

/** Which part of the story a carousel slide carries, from its heading in either language. '' if edited to something else. */
export function slideKind(heading) {
  const h = String(heading || '').trim().toLowerCase();
  for (const lang of Object.values(L)) {
    for (const kind of ['what', 'point', 'why', 'limits', 'next']) {
      const v = lang[kind];
      const names = typeof v === 'string' ? [v] : Object.values(v || {});
      if (names.some((n) => n.toLowerCase() === h)) return kind;
    }
  }
  return '';
}

/** Practical checks an editor sees next to each draft. */
export function draftWarnings(format, content) {
  const w = [];
  const text = String(content || '');
  if (text.includes(UNTRANSLATED_MARK)) w.push('Contains untranslated text marked [TERJEMAH].');
  if (format === 'carousel') {
    const slides = parseSlides(text);
    if (slides.length > 8) w.push('More than 8 slides. Readers drop off; cut to the essentials.');
    slides.forEach((s, i) => {
      const len = s.lines.join(' ').length;
      if (len > 280) w.push(`Slide ${i + 1} has ${len} characters. Keep slides under about 280 so the text stays readable on a phone.`);
    });
  }
  if (format === 'caption' && text.length > 2200) w.push('Longer than Instagram\'s 2,200 character caption limit.');
  if (format === 'reel') {
    const spoken = (text.match(/"[^"]+"/g) || []).join(' ').split(/\s+/).filter(Boolean).length;
    if (spoken > 140) w.push(`About ${spoken} spoken words. Aim for 110 or fewer for a 40 second Reel.`);
  }
  if (format === 'newsletter' && text.split(/\s+/).length > 130) w.push('Longer than 130 words. The newsletter paragraph should be a quick read that earns the click.');
  return w;
}

export { KINDS };
