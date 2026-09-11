#!/usr/bin/env python3
"""
Daily Court Updates, step one of two.

Reads the judgment PDFs in a folder, skips anything already published, asks a
model to write the summary fields, and leaves the result in tools/drafts as
DRAFTS. Nothing here touches the live site: publishing is a separate command
you run after you have read what it wrote.

That split is deliberate. These summaries go out under her name about real
named parties, so a person has to sign each one off. The reviewedBy field
stays empty until someone fills it.

    python3 tools/daily-updates.py "<folder of PDFs>"
    python3 tools/daily-updates.py "<folder>" --dry-run   # extract only, no API calls

Then review, then:  python3 tools/publish-updates.py
"""
import os
import re
import sys
import json
import time
import urllib.request
import importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, 'assets', 'data', 'court-updates.js')
DRAFTS = os.path.join(HERE, 'drafts')
KEY_FILE = os.path.expanduser('~/.lawgistics-secrets/.anthropic-key')
MODEL = 'claude-sonnet-5'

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
5. Do not include any NRIC or identity card number.

Return ONLY a JSON object, no other text, with exactly these keys:
  "title"    the case name in the form "X v Y", from the parties in the header
  "court"    the court that decided THIS judgment, from its own heading. Ignore
             any other court merely mentioned or cited in the text.
  "coram"    the judge or judges and their rank, exactly as the judgment gives it
  "outcome"  one or two sentences: what the court actually decided
  "summary"  a paragraph of 120-200 words: what happened and why it was decided that way
  "keyPoint" one sentence: the point a business should take from it
  "plain"    2-3 sentences explaining it to someone with no legal training

The judgment follows.

--- JUDGMENT (%s) ---
%s
--- END ---"""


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
    s = open(DATA, encoding='utf-8').read()
    i = s.index('var CU_DATA = ')
    obj, _ = json.JSONDecoder().raw_decode(s, i + len('var CU_DATA = '))
    return set(c.get('suit', '') for c in obj.get('cases', []))


def api_key():
    if not os.path.exists(KEY_FILE):
        sys.exit('No API key at %s' % KEY_FILE)
    return open(KEY_FILE).read().strip()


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
            return json.loads(raw), trimmed
        except Exception as e:
            if attempt == 2:
                return {'_error': str(e)}, trimmed
            time.sleep(4 * (attempt + 1))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dry = '--dry-run' in sys.argv
    if not args:
        sys.exit(__doc__)
    folder = args[0]

    ej = load_extractor()
    live = published_suits()
    key = None if dry else api_key()

    # Drafts already in the queue, so a re-run repairs the failures and leaves
    # the rest alone.
    done = {}
    dest0 = os.path.join(DRAFTS, 'pending.json')
    if os.path.exists(dest0):
        try:
            done = dict((d['suit'], d) for d in json.load(open(dest0, encoding='utf-8')))
        except Exception:
            done = {}
    reused = 0
    out_of_scope = 0
    skipped = 0

    pdfs = sorted(f for f in os.listdir(folder) if f.lower().endswith('.pdf'))
    drafts = []

    for f in pdfs:
        path = os.path.join(folder, f)
        try:
            rec = ej.extract(path)
        except Exception as e:
            print('  SKIPPED %s: %s' % (f, e), file=sys.stderr)
            continue

        if rec['category'] in SKIP_CATEGORIES:
            out_of_scope += 1
            continue

        if rec['suit'] in live:
            skipped += 1
            continue

        # Already drafted successfully? Do not send it again. Re-running used
        # to spend the API on every judgment and then discard the result,
        # because the merge below only adds suits it has not seen.
        prior = done.get(rec['suit'])
        if prior and prior.get('summary') and not prior.get('apiError'):
            reused += 1
            continue

        # A scan with no text layer cannot be summarised. Flag it for OCR
        # rather than sending an empty prompt and paying for a guess.
        if rec['chars'] < 500:
            rec['needsOcr'] = True
            drafts.append(rec)
            print('  %-28s no text layer, needs OCR' % rec['suit'])
            continue

        if dry:
            drafts.append(rec)
            print('  %-28s %6d chars (dry run)' % (rec['suit'], rec['chars']))
            continue

        full = '\n'.join(p.get_text() for p in __import__('fitz').open(path))
        got, trimmed = summarise(full, rec['suit'], key)
        if '_error' in got:
            print('  %-28s API failed: %s' % (rec['suit'], got['_error']), file=sys.stderr)
            rec['apiError'] = got['_error']
        else:
            for k in ('title', 'court', 'coram', 'outcome', 'summary', 'keyPoint', 'plain'):
                if got.get(k):
                    rec[k] = got[k]
            if trimmed:
                rec['trimmed'] = True
            print('  %-28s %s' % (rec['suit'], (rec['title'] or '(no title)')[:52]))
        drafts.append(rec)

    # A dry run is a preview and must not touch the queue. Writing summary-less
    # records here would poison it: the real run dedupes on suit number and
    # would skip every judgment the preview had already listed.
    if dry:
        print()
        print('  %d judgment(s) readable, %d already published. Nothing written.'
              % (len(drafts), skipped))
        return

    os.makedirs(DRAFTS, exist_ok=True)
    dest = os.path.join(DRAFTS, 'pending.json')
    existing = []
    if os.path.exists(dest):
        existing = json.load(open(dest, encoding='utf-8'))
    by_suit = dict((d['suit'], d) for d in existing)
    by_suit.update(dict((d['suit'], d) for d in drafts))   # re-runs repair
    existing = list(by_suit.values())
    json.dump(existing, open(dest, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

    print()
    print('  %d new draft(s), %d already drafted (not re-sent), %d already published, '
          '%d out of scope (%s), %d awaiting review in %s'
          % (len(drafts), reused, skipped, out_of_scope, ', '.join(SKIP_CATEGORIES),
             len(existing), os.path.relpath(dest, ROOT)))
    print('  Nothing is live yet. Review, then run tools/publish-updates.py')


if __name__ == '__main__':
    main()
