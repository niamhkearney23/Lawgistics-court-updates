#!/usr/bin/env python3
"""
Safety rules for the Court Updates drafting tools.

One module, used by daily-updates.py, backfill-qa.py, publish-updates.py and the
scheduled job, so every route to a draft passes the same checks. The patterns
live in tools/safety-patterns.json, which tools/build.mjs reads too, and the
question/answer rules are the Python twin of assets/js/case-lib.js (the two are
held together by tests/fixtures/qa-cases.json, which both test suites run).

What these checks are, and are not:
  - They are MECHANICAL. They catch an identity number, a judgment that looks
    like a child or suppression matter, an answer that is only an outcome, a
    question that is too long. They cannot tell whether a summary is TRUE.
    That is the reviewing lawyer's job, against the judgment.
  - The screen is deliberately broad. A false positive only costs a judgment
    that a person can still do by hand; a false negative would publish
    something the rules forbid.
"""
import json
import os
import re
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))

with open(os.path.join(HERE, 'safety-patterns.json'), encoding='utf-8') as _f:
    PATTERNS = json.load(_f)


def _compile(entry):
    return re.compile(entry['re'], re.I if 'i' in entry.get('flags', '') else 0)


IDENTITY = [(e['id'], _compile(e)) for e in PATTERNS['identity']]
SCREEN = dict((cat, [(e['id'], _compile(e)) for e in entries])
              for cat, entries in PATTERNS['screen'].items())


# ---------------------------------------------------------------- identity --

def slug(suit):
    """The case-page address of a case number. The SAME rule as slug() in
    assets/js/case-lib.js, so "WA-25-179-06.2023" and "WA-25-179-06/2023" are one
    case here exactly as they are one page there. Use it to decide whether a
    judgment is already live or already queued; never compare raw case numbers."""
    s = unicodedata.normalize('NFKD', str(suit or ''))
    s = re.sub('[\u0300-\u036f]', '', s).lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')


def slugs(suits):
    """The set of addresses for some case numbers (an empty address is dropped)."""
    return set(x for x in (slug(s) for s in suits) if x)


def identity_hits(text):
    """[(pattern id, matched text)] for anything that looks like an identity number."""
    hits = []
    for pid, rx in IDENTITY:
        for m in rx.finditer(str(text or '')):
            hits.append((pid, m.group(0)))
    return hits


def strings_in(value, path=''):
    """Every (path, string) in a record, including lists and nested objects."""
    if isinstance(value, str):
        yield path, value
    elif isinstance(value, list):
        for i, v in enumerate(value):
            for item in strings_in(v, '%s[%d]' % (path, i)):
                yield item
    elif isinstance(value, dict):
        for k, v in value.items():
            for item in strings_in(v, '%s.%s' % (path, k) if path else k):
                yield item


# ------------------------------------------------------------------ screen --

def screen(text, title=''):
    """
    Decide whether a judgment must be skipped before any model sees it.
    Returns {category: [pattern ids]} for the categories that matched; an empty
    dict means nothing matched. Only the pattern ids are returned, never the
    matched text, so a reason can be logged without copying the judgment.
    'initials-title' is applied to the case title only.
    """
    found = {}
    for cat, entries in SCREEN.items():
        for pid, rx in entries:
            target = title if pid == 'initials-title' else text
            if target and rx.search(target):
                found.setdefault(cat, []).append(pid)
    return found


def describe(found):
    return '; '.join('%s (%s)' % (cat, ', '.join(ids)) for cat, ids in sorted(found.items()))


# -------------------------------------------------------------------- names --

_HONORIFIC = (r"(?:Encik|Puan|Cik|Dato['\u2019]?|Datuk|Datin|Tan Sri|Puan Sri|Tun|Dr\.?|Prof\.?|Mr\.?|Mrs\.?|Ms\.?|"
              r"Haji|Hajjah|YA|Justice|Judge|Hakim)")
_NAMEISH = re.compile(r"\b" + _HONORIFIC + r"\s+(?:[A-Z][\w'\u2019-]+)(?:\s+(?:bin|binti|a/l|a/p|anak|@|[A-Z][\w'\u2019-]+)){0,4}")


def _words(s):
    return re.findall(r"[a-z0-9]+", str(s or '').lower())


def possible_non_party_names(text, title, coram=''):
    """
    The rule is: name only the parties in the case title; refer to everyone else
    by role. A program cannot know who is a person, so this flags the likely
    cases for the reviewer instead of deciding: a name introduced by an
    honorific (Encik, Dato', Dr, Justice ...) that is not in the title, and any
    judge named in the coram. Returns a list of short descriptions.
    """
    flagged = []
    title_words = set(_words(title))
    for m in _NAMEISH.finditer(str(text or '')):
        name = m.group(0)
        tail = [w for w in _words(name) if w not in ('bin', 'binti', 'a', 'l', 'p', 'anak')][1:]
        if tail and not all(w in title_words for w in tail):
            flagged.append('a name outside the title: "%s"' % name)
    for judge in re.split(r'\s*;\s*', str(coram or '')):
        name = re.sub(r',?\s*(Judicial Commissioner|Judge|Justice|JCA|FCJ|JC|CJM|CJ|PCA|Hakim)\s*\.?$', '', judge.strip(), flags=re.I)
        name = re.sub(r'^\s*(YA|Y\.A\.|Yang Arif)\s+', '', name, flags=re.I).strip()
        parts = _words(name)
        if len(parts) >= 2 and ' '.join(parts) in ' '.join(_words(text)):
            flagged.append('the judge is named: "%s"' % name)
    return flagged


# ------------------------------------------------- question and answer rules --

_ABBREV = re.compile(
    r"\b(?:Sdn|Dr|Dato|Datuk|Datin|Tan Sri|Tun|Mr|Mrs|Ms|No|Nos|vs|v|ss|s|Pt|Bro|Hj|Hjh|"
    r"Bin|Binti|Encik|Puan|Cik|Prof|Ex p|St|Jr|Sr|Fed|Ct|App|Cap|Art|Ord|Sec|Reg|Rule|para|paras|etc|e\.g|i\.e)\.", re.I)
# Company suffixes: their full stop can also END a sentence ("... against Beta Foods
# Sdn Bhd."), unless another suffix or a lower-case word follows ("Acme Co. Ltd.").
# The same rule as sentenceCount in assets/js/case-lib.js.
_SUFFIX = re.compile(r"\b(?:Bhd|Ltd|Co|Corp|Inc|Pte|Anor|Ors)\.", re.I)
_SUFFIX_WORDS = frozenset(('bhd', 'ltd', 'co', 'corp', 'inc', 'pte', 'sdn', 'anor', 'ors',
                           'berhad', 'limited', 'plc', 'v', 'vs'))
_BARE_OUTCOME = re.compile(
    r"^(?:the\s+)?(?:appeal|application|claim|action|suit|petition|motion|summons|case)s?"
    r"(?:\s+(?:was|were|is|are|has been|have been))?\s+"
    r"(?:dismissed|allowed|granted|refused|rejected|struck out|upheld|successful|unsuccessful|allowed in part|dismissed with costs)\.?$", re.I)


def word_count(s):
    return len(re.findall(r'\S+', str(s or '').strip()))


def _suffix_ends_sentence(rest):
    if not rest.strip():
        return True
    m = re.match(r'\s+([A-Z"\'(\u2018\u201c]\S*)', rest)
    if not m:
        return False
    return re.sub(r'[^A-Za-z]', '', m.group(1)).lower() not in _SUFFIX_WORDS


def sentence_count(text):
    s = _ABBREV.sub(lambda m: m.group(0).replace('.', '\u2024'), str(text))
    s = _SUFFIX.sub(lambda m: m.group(0) if _suffix_ends_sentence(m.string[m.end():]) else m.group(0).replace('.', '\u2024'), s)
    s = re.sub(r'(\d)\.(\d)', '\\1\u2024\\2', s)
    s = re.sub(r'\b([A-Z])\.', '\\1\u2024', s)
    return len(re.findall(r'[.!?]+(?=\s+[A-Z"\'(\u2018\u201c]|\s*$)', s))


def validate_question(q):
    s = str(q or '').strip()
    if not s:
        return ['The question is empty.']
    problems = []
    if re.search(r'[\r\n]', s):
        problems.append('The question must be one line.')
    if not s.endswith('?'):
        problems.append('The question must end with "?".')
    if s.count('?') > 1:
        problems.append('The question must contain only one "?".')
    n = word_count(s)
    if n >= 12:
        problems.append('The question must be under 12 words (it has %d).' % n)
    if n < 3:
        problems.append('The question is too short to be a question (%d words).' % n)
    return problems


def validate_answer(a):
    s = str(a or '').strip()
    if not s:
        return ['The answer is empty.']
    problems = []
    if re.search(r'[\r\n]', s):
        problems.append('The answer must be one line.')
    if _BARE_OUTCOME.match(s):
        problems.append('The answer is a bare outcome. It must say who, what was decided and why.')
    n = word_count(s)
    if n < 14:
        problems.append('The answer is too short to say who, what was decided and why (%d words; at least 14).' % n)
    if n > 70:
        problems.append('The answer is too long for one sentence a reader can take in (%d words; at most 70).' % n)
    if not s.endswith('.'):
        problems.append('The answer must end with a full stop.')
    count = sentence_count(s)
    if count != 1:
        problems.append('The answer must be exactly one sentence (found %d).' % count)
    if re.search(r'https?://', s, re.I):
        problems.append('The answer must not contain a link.')
    return problems


def validate_qa(question, answer):
    q, a = str(question or '').strip(), str(answer or '').strip()
    if not q and not a:
        return []
    problems = []
    problems += validate_question(q) if q else ['There is an answer but no question.']
    problems += validate_answer(a) if a else ['There is a question but no answer.']
    if q and a and q.lower() == a.lower():
        problems.append('The answer repeats the question.')
    return problems


# ------------------------------------------------------------- whole drafts --

TEXT_FIELDS = ('title', 'court', 'coram', 'outcome', 'summary', 'keyPoint', 'plain', 'question', 'answer')


def check_draft(rec):
    """
    Every mechanical check on one draft record. Returns {'errors': [...],
    'warnings': [...], 'screen': {...}}.
      errors   stop the draft being published (identity numbers, a broken
               question or answer);
      warnings go to the reviewer (a person named who is not a party; the draft
               mentions a child or a suppression order);
      screen   the generated text matched the child / suppression patterns.
    """
    errors, warnings = [], []
    for path, text in strings_in(dict((k, rec.get(k)) for k in TEXT_FIELDS)):
        for pid, hit in identity_hits(text):
            errors.append('%s contains what looks like an identity number (%s: "%s")' % (path, pid, hit))
    for p in validate_qa(rec.get('question'), rec.get('answer')):
        errors.append(p)

    generated = ' '.join(str(rec.get(k) or '') for k in ('outcome', 'summary', 'keyPoint', 'plain', 'question', 'answer'))
    for w in possible_non_party_names(generated, rec.get('title', ''), rec.get('coram', '')):
        warnings.append(w)
    found = screen(generated, rec.get('title', ''))
    if found:
        warnings.append('the draft text matches the skip screen: ' + describe(found))
    return {'errors': errors, 'warnings': warnings, 'screen': found}


def scrub_qa(rec):
    """Empty the question and answer, keeping the problems for the reviewer."""
    problems = validate_qa(rec.get('question'), rec.get('answer'))
    if problems:
        rec['qaProblems'] = problems
        rec['question'] = ''
        rec['answer'] = ''
    return problems
