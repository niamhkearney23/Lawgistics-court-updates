#!/usr/bin/env python3
"""
Daily Court Updates, step one of two.

Reads the judgment PDFs in a folder, skips anything already published, asks a
model to write the summary fields, and leaves the result in tools/drafts as
DRAFTS. Nothing here touches the live site: publishing is a separate command
you run after you have read what it wrote.

That split is deliberate. These summaries go out under her name about real
named parties, so a person has to sign each one off. The reviewedBy field
stays empty until someone fills it, and nothing in this file ever sets it.

Each draft also carries a "question" (what the decision answers, under 12
words, ending in "?") and an "answer" (one sentence that answers it by itself:
who, what was decided and why). Those feed the case pages and their FAQ markup.

Safety, in order, before and after the model (tools/safety.py):
  - criminal matters are skipped (SKIP_CATEGORIES);
  - anything that looks like it involves a child, or is under a suppression,
    anonymity or in-camera order, is skipped BEFORE the model sees it;
  - the model is told to skip those too, and to name only the parties;
  - afterwards every field is checked for identity numbers, the question and
    answer are checked against their rules (a failing pair is emptied and the
    reason kept), and a person named who is not a party is flagged for review.

    python3 tools/daily-updates.py "<folder of PDFs>"
    python3 tools/daily-updates.py "<folder>" --dry-run      # extract and screen only, no API calls
    python3 tools/daily-updates.py "<folder>" --stub-model   # TEST ONLY: fake drafts, no API calls

Then review, then:  python3 tools/publish-updates.py
"""
import os
import re
import sys
import json
import time
import datetime
import urllib.request
import importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, 'assets', 'data', 'court-updates.js')
DRAFTS = os.path.join(HERE, 'drafts')
KEY_FILE = os.path.expanduser('~/.lawgistics-secrets/.anthropic-key')
# The model is the owner's choice. LAWGISTICS_MODEL overrides it for one run.
MODEL = os.environ.get('LAWGISTICS_MODEL') or 'claude-sonnet-5'

sys.path.insert(0, HERE)
import safety  # noqa: E402  (tools/safety.py: the checks shared with the build)

# A 280,000 character judgment will not fit in one request and does not need
# to: the facts and the reasoning that matter are at the front and the back.
# Anything trimmed is recorded on the draft so the reviewer knows.
HEAD_CHARS = 45000
TAIL_CHARS = 15000

# Court Updates is written for businesses. Criminal matters are out of scope,
# and summarising a named defendant's conviction on a business site is a
# different proposition from summarising a contract dispute. Skipped before
# the model is called, so they cost nothing.
SKIP_CATEGORIES = ('Criminal',)

PROMPT = """You are preparing a plain-English note about a Malaysian judgment for a \
Malaysian business audience. It will be checked by a qualified lawyer before \
anyone sees it.

Rules, in order of importance:
1. Use ONLY what this judgment says. If something is not in the text, leave the \
field empty. Never supply a citation, a statute or a judge's name from memory.
2. Write in your own words. Do not copy sentences out of the judgment.
3. Plain English. No Latin, no "the learned judge", no "it is submitted".
4. If the text is garbled or is a scan with no readable words, return every \
field empty rather than guessing.
5. Do not include any NRIC, identity card, passport or other identity number.
6. Name only the parties in the case title ("X v Y"). Refer to everyone else by \
their role (the judge, the plaintiff's director, a witness, the buyer's lawyer), \
never by name. Do not name the judge in any field except "coram".
7. If the judgment is a criminal matter, involves a child (anyone under 18) in \
any way, or is under any suppression, anonymity, in-camera or non-publication \
order, return every field empty and set "exclude" to "criminal", "child" or \
"suppression".

Return ONLY a JSON object, no other text, with exactly these keys:
  "title"    the case name in the form "X v Y", from the parties in the header
  "court"    the court that decided THIS judgment, from its own heading. Ignore
             any other court merely mentioned or cited in the text.
  "coram"    the judge or judges and their rank, exactly as the judgment gives it
  "outcome"  one or two sentences: what the court actually decided
  "summary"  a paragraph of 120-200 words: what happened and why it was decided that way
  "keyPoint" one sentence: the point a business should take from it
  "plain"    2-3 sentences explaining it to someone with no legal training
  "question" what the decision answers, in fewer than 12 words, written as a
             question that ends in "?" (for example "Can a contractor be liable
             for flooding it caused?")
  "answer"   ONE sentence that answers the question by itself, so a reader who
             sees only the question and this sentence understands the decision:
             who, what was decided, and why. Never a bare outcome such as
             "Appeal dismissed."
  "exclude"  "" normally; "criminal", "child" or "suppression" under rule 7

The judgment follows.

--- JUDGMENT (%s) ---
%s
--- END ---"""

# The keys a model answer may fill in on a draft.
# How many times this process has asked the model (or the stub) for a draft. The
# scheduled job caps a run by this, so already-published and out-of-scope
# judgments, which never reach the model, do not use up its allowance.
MODEL_CALLS = 0

DRAFT_KEYS = ('title', 'court', 'coram', 'outcome', 'summary', 'keyPoint', 'plain', 'question', 'answer')


def load_extractor():
    spec = importlib.util.spec_from_file_location(
        'ej', os.path.join(HERE, 'extract-judgments.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def published_suits():
    """Suit numbers already live, so a rerun never duplicates or overwrites."""
    if not os.path.exists(DATA):
        return set()
    with open(DATA, encoding='utf-8') as f:
        s = f.read()
    i = s.index('var CU_DATA = ')
    obj, _ = json.JSONDecoder().raw_decode(s, i + len('var CU_DATA = '))
    return set(c.get('suit', '') for c in obj.get('cases', []))


def api_key():
    # A scheduled job has the key in its environment; a person's Mac has it in a file.
    k = os.environ.get('ANTHROPIC_API_KEY', '').strip()
    if k:
        return k
    if not os.path.exists(KEY_FILE):
        sys.exit('No API key: set ANTHROPIC_API_KEY or put one at %s' % KEY_FILE)
    with open(KEY_FILE) as f:
        return f.read().strip()


def stub_model(text, rec):
    """TEST ONLY (--stub-model). A fixed, harmless answer so the whole pipeline
    can be exercised without the API. It invents nothing about the judgment: it
    only restates the header the extractor already read."""
    title = rec.get('title') or rec['suit']
    return {
        'title': rec.get('title', ''), 'court': rec.get('court', ''), 'coram': rec.get('coram', ''),
        'outcome': 'Stub outcome for %s.' % rec['suit'],
        'summary': 'Stub summary for %s. This is a test draft with no real content.' % rec['suit'],
        'keyPoint': 'Stub key point.', 'plain': 'Stub plain-English note.',
        'question': 'What did the court decide in %s?' % ' '.join(title.split()[:3]),
        'answer': 'The court gave judgment in case %s after hearing the parties, deciding the dispute on the evidence and the law that applied to it.' % rec['suit'],
        'exclude': '',
    }


def summarise(text, suit, key):
    body = text
    trimmed = False
    if len(body) > HEAD_CHARS + TAIL_CHARS:
        body = body[:HEAD_CHARS] + '\n\n[... middle of judgment omitted ...]\n\n' + body[-TAIL_CHARS:]
        trimmed = True

    req = urllib.request.Request(
        'https://api.anthropic.com/v1/messages',
        data=json.dumps({
            'model': MODEL,
            'max_tokens': 3000,
            'messages': [{'role': 'user', 'content': PROMPT % (suit, body)}],
        }).encode('utf-8'),
        headers={'content-type': 'application/json',
                 'x-api-key': key,
                 'anthropic-version': '2023-06-01'})

    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                out = json.loads(r.read())
            # The reply can lead with a thinking block, so pick the text
            # block by type rather than assuming it is first.
            blocks = [b for b in out.get('content', []) if b.get('type') == 'text']
            if not blocks:
                raise ValueError('no text block in reply')
            # A reply cut off at the token limit is truncated JSON. Say so,
            # rather than surfacing a confusing 'Unterminated string'.
            if out.get('stop_reason') == 'max_tokens':
                raise ValueError('reply hit the token limit before finishing')
            raw = blocks[0]['text'].strip()
            raw = re.sub(r'^```(?:json)?|```$', '', raw, flags=re.M).strip()
            parsed = json.loads(raw)
            if not isinstance(parsed, dict):
                raise ValueError('the reply was JSON but not an object with the fields asked for')
            return parsed, trimmed
        except Exception as e:
            if attempt == 2:
                return {'_error': str(e)}, trimmed
            time.sleep(4 * (attempt + 1))


def full_text(path):
    import fitz  # PyMuPDF, imported here so --help and the tests do not need it
    doc = fitz.open(path)
    try:
        return '\n'.join(page.get_text() for page in doc)
    finally:
        doc.close()


def redact_identity(rec):
    """A model answer is never trusted with an identity number: the whole field
    is emptied and the reviewer is told which one and why."""
    removed = []
    for k in DRAFT_KEYS:
        if safety.identity_hits(rec.get(k)):
            rec[k] = ''
            removed.append(k)
    if removed:
        rec.setdefault('problems', []).append(
            'An identity number appeared in %s, so those fields were emptied.' % ', '.join(removed))
    return removed


def process(path, ej, live, done, key, dry=False, stub=False):
    """
    One judgment, start to finish. Returns (status, record, why):
      'unreadable'  the PDF could not be read at all
      'skipped'     out of scope: criminal, a child, a suppression order, or the
                    model said so. The record is returned for the ledger ONLY:
                    it is never queued as a draft
      'live'        already published
      'reused'      already drafted and waiting for review
      'ocr'         a scan with no text layer: queued, flagged for OCR
      'error'       the model call failed: queued so a re-run repairs it
      'draft'       a draft, ready for a lawyer
    Nothing here writes a file and nothing here sets reviewedBy.
    """
    try:
        rec = ej.extract(path)
    except Exception as e:
        return 'unreadable', None, str(e)

    if rec['category'] in SKIP_CATEGORIES:
        return 'skipped', rec, 'criminal'
    here = safety.slug(rec['suit'])
    if here and here in safety.slugs(live):
        return 'live', rec, ''

    # Already drafted successfully? Do not send it again. Re-running used to
    # spend the API on every judgment and then discard the result, because the
    # merge only adds suits it has not seen.
    prior = next((v for k, v in done.items() if here and safety.slug(k) == here), None)
    if prior and prior.get('summary') and not prior.get('apiError'):
        return 'reused', rec, ''

    text = full_text(path)

    # The screen runs before any model sees the judgment, so a skipped matter
    # costs nothing and its text goes nowhere.
    found = safety.screen(text, rec.get('title', ''))
    if found:
        return 'skipped', rec, safety.describe(found)

    # A scan with no text layer cannot be summarised. Flag it for OCR rather
    # than sending an empty prompt and paying for a guess.
    if rec['chars'] < 500:
        rec['needsOcr'] = True
        return 'ocr', rec, ''

    if dry:
        return 'draft', rec, 'dry run'

    global MODEL_CALLS
    MODEL_CALLS += 1
    if stub:
        got, trimmed = stub_model(text, rec), False
    else:
        got, trimmed = summarise(text, rec['suit'], key)
    if '_error' in got:
        rec['apiError'] = got['_error']
        return 'error', rec, got['_error']

    excluded = str(got.get('exclude') or '').strip().lower()
    if excluded:
        return 'skipped', rec, 'the model reported: ' + excluded

    for k in DRAFT_KEYS:
        v = got.get(k)
        if isinstance(v, str):
            if v.strip():
                rec[k] = v
        elif v not in (None, '', [], {}):
            # A list or number where text was asked for: leave the field empty
            # and say so, rather than store something the site cannot show.
            rec.setdefault('problems', []).append('The model gave something other than text for %s, so it was left empty.' % k)
    rec['draftedBy'] = 'stub (test only)' if stub else MODEL
    rec['draftedOn'] = datetime.date.today().isoformat()
    if trimmed:
        rec['trimmed'] = True

    redact_identity(rec)
    safety.scrub_qa(rec)          # a question/answer that breaks its rules is emptied, the reason kept
    verdict = safety.check_draft(rec)
    if verdict['screen']:
        # The draft's own text reads like a child or suppression matter that the
        # judgment screen missed. Out of scope: do not queue it.
        return 'skipped', rec, 'draft text: ' + safety.describe(verdict['screen'])
    if verdict['warnings']:
        rec['warnings'] = verdict['warnings']
    return 'draft', rec, ''


def run(paths, ej, live, done, key, dry=False, stub=False, log=print, max_calls=None):
    """
    Process several judgments. Returns a dict of lists keyed by status, each
    entry (record, reason), plus 'unvisited': the paths not reached because
    max_calls model calls had already been made. A judgment that never reaches
    the model (published, already drafted, out of scope, a scan) does not count.
    """
    out = dict((k, []) for k in ('draft', 'ocr', 'error', 'skipped', 'live', 'reused', 'unreadable'))
    out['unvisited'] = []
    start = MODEL_CALLS
    for i, path in enumerate(paths):
        if max_calls is not None and MODEL_CALLS - start >= max_calls:
            out['unvisited'] = list(paths[i:])
            break
        status, rec, why = process(path, ej, live, done, key, dry=dry, stub=stub)
        name = os.path.basename(path)
        if status == 'unreadable':
            log('  SKIPPED %s: %s' % (name, why))
            rec = {'file': name, 'suit': os.path.splitext(name)[0]}
        elif status == 'skipped':
            log('  %-28s skipped: %s' % (rec['suit'], why))
        elif status == 'ocr':
            log('  %-28s no text layer, needs OCR' % rec['suit'])
        elif status == 'error':
            log('  %-28s API failed: %s' % (rec['suit'], why))
        elif status == 'draft':
            log('  %-28s %s' % (rec['suit'], ('%6d chars (dry run)' % rec['chars']) if dry else (rec.get('title') or '(no title)')[:52]))
            if not dry:
                done[rec['suit']] = rec     # a second file for the same case is not sent again
        out[status].append((rec, why))
    return out


class StateError(Exception):
    """A working file is damaged. Nothing is written until a person has looked."""


def load_json(path, default, expect=None):
    """Read a working file. A file that does not exist gives `default`. A file
    that exists but is not valid JSON, or is not the shape the caller needs
    (`expect`, e.g. list or dict), raises StateError: carrying on from `default`
    would overwrite the real queue or ledger with an empty one."""
    if not os.path.exists(path):
        return default
    name = os.path.relpath(path, ROOT) if path.startswith(ROOT) else path
    try:
        with open(path, encoding='utf-8') as f:
            obj = json.load(f)
    except (OSError, ValueError) as e:
        raise StateError('%s cannot be read as JSON (%s). Nothing was changed. Fix or restore the file first.' % (name, e))
    if expect is not None and not isinstance(obj, expect):
        raise StateError('%s is not the expected kind of JSON (wanted a %s, found a %s). Nothing was changed.'
                         % (name, expect.__name__, type(obj).__name__))
    return obj


def dump_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, indent=1, ensure_ascii=False)


def record_skips(skipped, log_path=None):
    """The skipped ledger: which judgments were left out and why, so a person
    can still handle them by hand. It holds the case number and the reason
    category, never any text from the judgment."""
    log_path = log_path or os.path.join(DRAFTS, 'skipped.json')
    ledger = load_json(log_path, [], list)
    seen = set((e.get('suit'), e.get('reason')) for e in ledger)
    today = datetime.date.today().isoformat()
    for rec, why in skipped:
        key = (rec['suit'], why)
        if key not in seen:
            ledger.append({'suit': rec['suit'], 'file': rec.get('file', ''), 'reason': why, 'on': today})
            seen.add(key)
    dump_json(log_path, ledger)
    return ledger


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dry = '--dry-run' in sys.argv
    stub = '--stub-model' in sys.argv
    if not args:
        sys.exit(__doc__)
    folder = args[0]

    ej = load_extractor()
    live = published_suits()
    key = None if (dry or stub) else api_key()

    # Drafts already in the queue, so a re-run repairs the failures and leaves
    # the rest alone.
    dest = os.path.join(DRAFTS, 'pending.json')
    try:
        existing = load_json(dest, [], list)
    except StateError as e:
        sys.exit('  ' + str(e))
    done = dict((d['suit'], d) for d in existing)

    pdfs = sorted(f for f in os.listdir(folder) if f.lower().endswith('.pdf'))
    res = run([os.path.join(folder, f) for f in pdfs], ej, live, done, key, dry=dry, stub=stub)
    drafts = [r for r, _ in res['draft'] + res['ocr'] + res['error']]

    # A dry run is a preview and must not touch the queue. Writing summary-less
    # records here would poison it: the real run dedupes on suit number and
    # would skip every judgment the preview had already listed.
    if dry:
        print()
        print('  %d judgment(s) readable, %d already published, %d would be skipped. Nothing written.'
              % (len(drafts), len(res['live']), len(res['skipped'])))
        return

    # Keyed by the case-page address, so the same case written two ways ("/" and
    # "." in the number) is one queue entry that a re-run repairs, not two.
    by_key = dict((safety.slug(d['suit']) or d['suit'], d) for d in existing)
    by_key.update(dict((safety.slug(d['suit']) or d['suit'], d) for d in drafts))   # re-runs repair
    existing = list(by_key.values())
    dump_json(dest, existing)
    if res['skipped']:
        record_skips(res['skipped'])

    print()
    print('  %d new draft(s), %d already drafted (not re-sent), %d already published, '
          '%d skipped (%s), %d awaiting review in %s'
          % (len(drafts), len(res['reused']), len(res['live']), len(res['skipped']),
             'criminal, child, suppression; see tools/drafts/skipped.json', len(existing), os.path.relpath(dest, ROOT)))
    print('  Nothing is live yet. Review, then run tools/publish-updates.py')


if __name__ == '__main__':
    main()
