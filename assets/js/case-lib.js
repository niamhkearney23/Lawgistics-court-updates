/* ==========================================================================
   Lawgistics, Malaysian Law News: shared case helpers.

   ONE file, used in two places so they can never disagree:
     - the browser (court-updates.html: search, links to each case page)
     - the build script (tools/build.mjs: the case pages, sitemap.xml, llms.txt)

   It is a plain script with no dependencies. In a browser it defines
   window.CaseLib; in Node it is require()d.

   Everything here works only from the fields of a case record
   (assets/data/court-updates.js). Nothing is added from outside the record.
   ========================================================================== */

(function (root, factory) {
  'use strict';
  var lib = factory();
  if (typeof module === 'object' && module.exports) module.exports = lib;
  else root.CaseLib = lib;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SITE = 'https://lawgistics.my';

  // eJudgment has no stable address for a single judgment that this site can
  // build from a case number: the portal is a search page, and a judgment is
  // opened from its results. So every case links to the portal's search page,
  // and says to search by case number, unless the record carries its own
  // judgmentUrl (set only when someone has copied a real link).
  var EJUDGMENT_SEARCH = 'https://ejudgment.kehakiman.gov.my/ejudgmentweb/searchpage.aspx?JurisdictionType=ALL';

  /* ------------------------------------------------------------------ text -- */

  // Lower-case and strip accents, so "Dato'" and "DATO'" and "Datô" all compare alike.
  function fold(s) {
    s = String(s == null ? '' : s);
    try { s = s.normalize('NFKD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* very old engines */ }
    return s.toLowerCase();
  }

  // The words of a string: runs of letters, digits and combining marks.
  // Everything else separates words: hyphens and dashes (ASCII or typographic),
  // full stops, slashes, apostrophes and quotation marks (straight or curly),
  // the ellipsis and zero-width spaces. So the case number "WA-22NCvC-456-07.2025"
  // is the five words wa, 22ncvc, 456, 07 and 2025, and "claimed\u2014criticism"
  // is two words.
  var WORD;
  try { WORD = new RegExp('[\\p{L}\\p{N}\\p{M}]+', 'gu'); } catch (e) { WORD = /[a-z0-9\u00c0-\u024f]+/g; } // very old engines: Latin letters only
  function words(s) { return fold(s).match(WORD) || []; }

  // "WA-22NCvC-456-07.2025" -> "wa-22ncvc-456-07-2025". The address of a case's
  // page. Lower case, letters and digits only, single hyphens.
  function slug(suit) {
    return fold(suit).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function casePath(c) { return '/case/' + slug(c.suit); }
  function caseUrl(c) { return SITE + casePath(c); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function longDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m || +m[2] < 1 || +m[2] > 12) return '';
    return +m[3] + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1];
  }

  /* ---------------------------------------------------------------- public -- */

  // A record can be withheld (a lawyer's decision, with a reason). A withheld
  // case has no page, is not in the sitemap or llms.txt, and is not listed.
  function isPublic(c) { return !!c && !c.withheld; }

  // The case's own link, only if it is one https address on kehakiman.gov.my with
  // no spaces and no sign-in details. Anything else is ignored here (the build
  // refuses such data, so this is the second line, not the first).
  function ownJudgmentUrl(c) {
    var raw = c && c.judgmentUrl ? String(c.judgmentUrl).trim() : '';
    if (!raw || /\s/.test(raw)) return '';
    var u;
    try { u = new URL(raw); } catch (e) { return ''; }
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    if (!/(^|\.)kehakiman\.gov\.my$/i.test(u.hostname)) return '';
    return raw;
  }
  function judgmentUrl(c) { return ownJudgmentUrl(c) || EJUDGMENT_SEARCH; }
  function hasOwnJudgmentUrl(c) { return !!ownJudgmentUrl(c); }

  /* ----------------------------------------------------------------- judge -- */

  // The judge, only when the record names exactly one. This fails CLOSED: a
  // bench of several (separated by ";" in the record, or written "A and B",
  // "A & B", "A dan B", over several lines, or with a plural rank), a name the
  // record says is partly illegible, and an office that is not a judge's (a
  // Registrar) all return null. Returns { name, rank }. The rank is read from
  // before the name ("JC Asmah ..."), after it ("Ahmad J", "Ahmad, Judge") or
  // after a comma, and any court or place text after it is dropped.
  var RANK_NAMES = 'Judicial Commissioner|Judge|Justice|JCA|FCJ|JC|CJM|CJ|PCA|J';
  var RANK_TITLES = { J: 'Judge', JC: 'Judicial Commissioner' };
  // True when the record names more than one judge, however it is written.
  function isBench(coram) {
    var s = String(coram == null ? '' : coram).replace(/[\s;]+$/, '').trim();
    return /;|[\r\n]/.test(s)                                             // "A; B", or one per line
      || /\s(?:and|dan|&)\s/i.test(s)                                     // "A and B", "A & B"; not a/l or a/p
      || /\b(?:JJ|JJCA|FCJJ|Judges|Justices)\b/i.test(s);                // a plural rank
  }
  function singleJudge(coram) {
    var s = String(coram == null ? '' : coram).replace(/[\s;]+$/, '').trim();
    if (!s) return null;
    if (isBench(s)) return null;
    if (/illegible|\.\.\.|\u2026|\?\?/i.test(s)) return null;
    var inBrackets = '';
    s = s.replace(/\s*\(([^)]*)\)/g, function (all, inner) { inBrackets += ' ' + inner; return ''; });   // "(High Court Judge)", "(Pesuruhjaya Kehakiman)"
    var parts = s.split(/\s*,\s*/);
    var name = parts[0], rank = '', m;
    if ((m = /^(JCA|FCJ|JC|CJM|CJ|PCA)\.?\s+(.+)$/.exec(name))) { rank = m[1]; name = m[2]; }
    else if ((m = new RegExp('^(.+?)\\s+(' + RANK_NAMES + ')\\.?$', 'i').exec(name))) { name = m[1]; rank = m[2]; }
    else if (parts[1]) {
      var r = /^(Judicial Commissioner|Judge|Justice|JCA|FCJ|JC|CJM|CJ|PCA|J|High Court Judge|Judge of\b.*)$/i.exec(parts[1]);
      if (!r) return null;                                                // "..., Senior Assistant Registrar": not a judge's office
      rank = parts[1].replace(/\bof\b.*/i, '').trim();
    }
    name = name.replace(/^\s*(?:Y\.?\s?A\.?A?\.?|Yang Arif)\s+/i, '').trim();
    if (!name || name.split(/\s+/).length < 2) return null;
    if (/,/.test(name)) return null;
    if (!rank && (m = /\b(Judicial Commissioner|Judge|Justice)\b/i.exec(inBrackets))) rank = m[1];
    var key = rank.toUpperCase();
    if (RANK_TITLES[key]) rank = RANK_TITLES[key];
    return { name: name, rank: rank };
  }

  /* ---------------------------------------------------------------- search -- */

  // The fields of a case that search reads: its own record, not the text of any
  // link or button on the page. Every typed word has to match the START of a
  // word in one of them.
  var SEARCH_FIELDS = ['title', 'suit', 'court', 'coram', 'category', 'outcome', 'summary', 'keyPoint', 'plain', 'question', 'answer'];

  function indexCase(c) {
    var out = [];
    for (var i = 0; i < SEARCH_FIELDS.length; i++) {
      var v = c[SEARCH_FIELDS[i]];
      if (v) out = out.concat(words(v));
    }
    return out;
  }

  function buildIndex(cases) {
    return cases.map(function (c) { return { c: c, words: indexCase(c) }; });
  }

  function parseQuery(q) { return words(q); }

  // Every query word must be the start of at least one word of the record.
  function matchesWords(queryWords, haystackWords) {
    for (var i = 0; i < queryWords.length; i++) {
      var q = queryWords[i], hit = false;
      for (var j = 0; j < haystackWords.length; j++) {
        if (haystackWords[j].lastIndexOf(q, 0) === 0) { hit = true; break; }
      }
      if (!hit) return false;
    }
    return true;
  }

  function search(index, q) {
    var qw = parseQuery(q);
    if (!qw.length) return index.map(function (e) { return e.c; });
    return index.filter(function (e) { return matchesWords(qw, e.words); }).map(function (e) { return e.c; });
  }

  // Text with the matched START of each matching word wrapped in <mark>.
  // Always returns escaped HTML.
  function highlight(text, queryWords) {
    var s = String(text == null ? '' : text);
    if (!queryWords || !queryWords.length) return esc(s);
    var out = '', last = 0, re = new RegExp(WORD.source, WORD.flags), m;
    while ((m = re.exec(s))) {
      var token = m[0], f = fold(token), take = 0;
      for (var i = 0; i < queryWords.length; i++) {
        if (f.lastIndexOf(queryWords[i], 0) === 0 && queryWords[i].length > take) take = queryWords[i].length;
      }
      if (take) {
        if (take > token.length || f.length !== token.length) take = token.length;
        out += esc(s.slice(last, m.index)) + '<mark>' + esc(token.slice(0, take)) + '</mark>' + esc(token.slice(take));
        last = m.index + token.length;
      }
    }
    return out + esc(s.slice(last));
  }

  /* --------------------------------------------------------------- related -- */

  function lowerSet(list) {
    var o = {};
    (list || []).forEach(function (x) { o[fold(x).replace(/\s+/g, ' ').trim()] = 1; });
    return o;
  }
  function overlap(a, b) {
    var n = 0, A = lowerSet(a), B = lowerSet(b);
    for (var k in A) if (B[k]) n++;
    return n;
  }
  function courtLevel(court) {
    var s = fold(court);
    if (/federal court/.test(s)) return 3;
    if (/court of appeal/.test(s)) return 2;
    if (/high court/.test(s)) return 1;
    return 0;
  }
  function dayNumber(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : 0;
  }

  // Three other cases a reader of this one is most likely to want. The score
  // uses only fields of the records: the same category counts most, then a
  // statute both name, then a keyword both name, then the same level of court.
  // Ties go to the closer decision date, then to the suit number, so the result
  // never changes between builds.
  function related(cases, c, n) {
    n = n || 3;
    var pool = cases.filter(function (o) { return o !== c && o.suit !== c.suit && isPublic(o); });
    var base = dayNumber(c.date);
    var scored = pool.map(function (o) {
      var score = 0;
      if (o.category && o.category === c.category) score += 8;
      score += 4 * Math.min(2, overlap(o.statutes, c.statutes));
      score += 1 * Math.min(3, overlap(o.keywords, c.keywords));
      if (courtLevel(o.court) && courtLevel(o.court) === courtLevel(c.court)) score += 1;
      return { o: o, score: score, gap: Math.abs(dayNumber(o.date) - base) };
    });
    scored.sort(function (a, b) {
      return (b.score - a.score) || (a.gap - b.gap) || (a.o.suit < b.o.suit ? -1 : a.o.suit > b.o.suit ? 1 : 0);
    });
    return scored.slice(0, n).map(function (x) { return x.o; });
  }

  /* ------------------------------------------------ question and answer -- */

  // The two fields every case page leads with. The rules are the brief's:
  //   question: what the decision answers, under 12 words, ending in "?".
  //   answer:   ONE sentence that answers it by itself, saying who, what was
  //             decided and why. Never a bare outcome such as "Appeal dismissed."
  // These checks are mechanical. They cannot tell whether an answer is TRUE:
  // that is the reviewing lawyer's job, against the judgment.
  // Abbreviations whose full stop never ends a sentence.
  var ABBREV = /\b(?:Sdn|Dr|Dato|Datuk|Datin|Tan Sri|Tun|Mr|Mrs|Ms|No|Nos|vs|v|ss|s|Pt|Bro|Hj|Hjh|Bin|Binti|Encik|Puan|Cik|Prof|Ex p|St|Jr|Sr|Fed|Ct|App|Cap|Art|Ord|Sec|Reg|Rule|para|paras|etc|e\.g|i\.e)\./gi;
  // Company suffixes: their full stop can also END a sentence ("...against Beta Foods Sdn Bhd."),
  // unless another suffix or a lower-case word follows ("Acme Co. Ltd.", "Anor. v Beta").
  var SUFFIX = /\b(?:Bhd|Ltd|Co|Corp|Inc|Pte|Anor|Ors)\./gi;
  var SUFFIX_WORDS = { bhd: 1, ltd: 1, co: 1, corp: 1, inc: 1, pte: 1, sdn: 1, anor: 1, ors: 1, berhad: 1, limited: 1, plc: 1, v: 1, vs: 1 };
  function suffixEndsSentence(rest) {
    if (/^\s*$/.test(rest)) return true;
    var m = /^\s+([A-Z"'(\u2018\u201c][^\s]*)/.exec(rest);
    if (!m) return false;
    return !SUFFIX_WORDS[m[1].replace(/[^A-Za-z]/g, '').toLowerCase()];
  }

  function wordCount(s) { return (String(s).trim().match(/\S+/g) || []).length; }

  // How many sentences, ignoring full stops that belong to an abbreviation, a
  // decimal number or a numbered section.
  function sentenceCount(text) {
    var s = String(text).replace(ABBREV, function (m) { return m.replace('.', '․'); })
      .replace(SUFFIX, function (m, offset, whole) { return suffixEndsSentence(whole.slice(offset + m.length)) ? m : m.replace('.', '․'); })
      .replace(/(\d)\.(\d)/g, '$1․$2')
      .replace(/\b([A-Z])\./g, '$1․');
    var ends = s.match(/[.!?]+(?=\s+[A-Z"'(‘“]|\s*$)/g);
    return ends ? ends.length : 0;
  }

  var BARE_OUTCOME = /^(?:the\s+)?(?:appeal|application|claim|action|suit|petition|motion|summons|case)s?(?:\s+(?:was|were|is|are|has been|have been))?\s+(?:dismissed|allowed|granted|refused|rejected|struck out|upheld|successful|unsuccessful|allowed in part|dismissed with costs)\.?$/i;

  function validateQuestion(q) {
    var s = String(q == null ? '' : q).trim();
    var problems = [];
    if (!s) return ['The question is empty.'];
    if (/[\r\n]/.test(s)) problems.push('The question must be one line.');
    if (!/\?$/.test(s)) problems.push('The question must end with "?".');
    if ((s.match(/\?/g) || []).length > 1) problems.push('The question must contain only one "?".');
    var n = wordCount(s);
    if (n >= 12) problems.push('The question must be under 12 words (it has ' + n + ').');
    if (n < 3) problems.push('The question is too short to be a question (' + n + ' words).');
    return problems;
  }

  function validateAnswer(a) {
    var s = String(a == null ? '' : a).trim();
    var problems = [];
    if (!s) return ['The answer is empty.'];
    if (/[\r\n]/.test(s)) problems.push('The answer must be one line.');
    if (BARE_OUTCOME.test(s)) problems.push('The answer is a bare outcome. It must say who, what was decided and why.');
    var n = wordCount(s);
    if (n < 14) problems.push('The answer is too short to say who, what was decided and why (' + n + ' words; at least 14).');
    if (n > 70) problems.push('The answer is too long for one sentence a reader can take in (' + n + ' words; at most 70).');
    if (!/[.]$/.test(s)) problems.push('The answer must end with a full stop.');
    var count = sentenceCount(s);
    if (count !== 1) problems.push('The answer must be exactly one sentence (found ' + count + ').');
    if (/https?:\/\//i.test(s)) problems.push('The answer must not contain a link.');
    return problems;
  }

  function validateQA(question, answer) {
    var p = [];
    var q = String(question == null ? '' : question).trim(), a = String(answer == null ? '' : answer).trim();
    if (!q && !a) return p;
    if (!q) p.push('There is an answer but no question.');
    else p = p.concat(validateQuestion(q));
    if (!a) p.push('There is a question but no answer.');
    else p = p.concat(validateAnswer(a));
    if (q && a && fold(q) === fold(a)) p.push('The answer repeats the question.');
    return p;
  }

  return {
    SITE: SITE,
    EJUDGMENT_SEARCH: EJUDGMENT_SEARCH,
    SEARCH_FIELDS: SEARCH_FIELDS,
    fold: fold,
    words: words,
    slug: slug,
    casePath: casePath,
    caseUrl: caseUrl,
    esc: esc,
    longDate: longDate,
    isPublic: isPublic,
    judgmentUrl: judgmentUrl,
    hasOwnJudgmentUrl: hasOwnJudgmentUrl,
    singleJudge: singleJudge,
    isBench: isBench,
    indexCase: indexCase,
    buildIndex: buildIndex,
    parseQuery: parseQuery,
    matchesWords: matchesWords,
    search: search,
    highlight: highlight,
    related: related,
    wordCount: wordCount,
    sentenceCount: sentenceCount,
    validateQuestion: validateQuestion,
    validateAnswer: validateAnswer,
    validateQA: validateQA
  };
});
