#!/usr/bin/env python3
"""
Question and answer drafts for the cases that are already live.

Every published case gets a page, and a page is clearer with the question the
decision answers and one sentence that answers it. The cases published before
those two fields existed have neither. This tool queues them as DRAFTS for a
lawyer to check. It never edits the live data file and never sets reviewedBy.

    python3 tools/backfill-qa.py --status              # how many cases lack a question and answer
    python3 tools/backfill-qa.py --import FILE         # queue drafts from a JSON list (see below)

FILE is a JSON list of {"suit", "question", "answer", "support": [quotes], "skip_reason"}.
Each pair is accepted only if:
  - the case is live and has no question and answer yet;
  - the question and answer pass the rules (under 12 words and "?"; one sentence
    that is not a bare outcome), and carry no identity number;
  - every quote in "support" appears word for word in the case's own published
    fields, and there is at least one, so the answer rests on text the site
    already shows;
  - the case's own text does not match the child / suppression screen.
Anything else is listed and left out. A case that fails the screen is written
to tools/drafts/skipped.json (the case number and the reason, no text).

HONEST PROVENANCE. These pairs are written from each case's PUBLISHED summary,
not from the judgment. Each draft says so (qaSource) and carries the quotes it
rests on (qaBasis), so the reviewer can see the basis and must check the pair
against the judgment itself before approving. Approving one with
publish-updates.py adds question, answer and qaReviewedBy to the live case and
leaves the case's own reviewedBy alone.
"""
import os
import re
import sys
import json
import datetime
import importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import safety  # noqa: E402


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, filename))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


pu = load('publish_updates', 'publish-updates.py')
du = load('daily_updates', 'daily-updates.py')

SOURCE = ("the case's published summary on this site (not re-read from the judgment): "
          "check it against the judgment before approving")
FIELDS = ('title', 'outcome', 'summary', 'keyPoint', 'plain')


def norm(s):
    s = str(s or '').replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    return re.sub(r'\s+', ' ', s).strip().lower()


def case_text(c):
    return ' '.join(str(c.get(k) or '') for k in FIELDS)


def case_screen_text(c):
    return ' '.join(str(c.get(k) or '') for k in ('outcome', 'summary', 'keyPoint', 'plain', 'issues', 'keywords', 'statutes'))


def unsupported(item, case):
    """Quotes in 'support' that are not in the case's own text; [] means all found."""
    quotes = [q for q in (item.get('support') or []) if str(q).strip()]
    if not quotes:
        return ['no supporting quote']
    hay = norm(case_text(case))
    return [q for q in quotes if norm(q) not in hay]


def to_draft(item, case, today):
    return {
        'kind': 'qa-backfill', 'suit': case['suit'], 'title': case.get('title', ''), 'court': case.get('court', ''),
        'dateRaw': case.get('dateRaw', ''), 'category': case.get('category', ''),
        'question': item['question'].strip(), 'answer': item['answer'].strip(),
        'qaBasis': [str(q).strip() for q in item['support'] if str(q).strip()],
        'qaSource': SOURCE, 'draftedBy': 'AI, from the published fields', 'draftedOn': today,
        'reviewedBy': '',
    }


def import_items(items, live, queue, today=None):
    """Returns (new drafts, left out [(suit, why)], skipped for the ledger [(rec, why)])."""
    today = today or datetime.date.today().isoformat()
    by_suit = dict((safety.slug(c['suit']), c) for c in live['cases'])
    queued = set((safety.slug(d['suit']), d.get('kind') or 'case') for d in queue)
    drafts, left_out, screened = [], [], []
    seen = set()
    for item in items:
        suit = item.get('suit', '')
        address = safety.slug(suit)
        case = by_suit.get(address)
        if address in seen:
            left_out.append((suit, 'listed twice'))
            continue
        seen.add(address)
        if case is None:
            left_out.append((suit, 'no case with this number is live'))
            continue
        if case.get('question') or case.get('answer'):
            left_out.append((suit, 'the live case already has a question and answer'))
            continue
        if (address, 'qa-backfill') in queued:
            left_out.append((suit, 'already queued'))
            continue
        found = safety.screen(case_screen_text(case), case.get('title', ''))
        if found:
            screened.append((case, safety.describe(found)))
            left_out.append((suit, 'the published entry matches the skip screen (%s)' % safety.describe(found)))
            continue
        q, a = (item.get('question') or '').strip(), (item.get('answer') or '').strip()
        if not q and not a:
            left_out.append((suit, item.get('skip_reason') or 'no question and answer were written'))
            continue
        problems = safety.validate_qa(q, a)
        for pid, hit in safety.identity_hits(q + ' ' + a):
            problems.append('identity number (%s)' % pid)
        missing = unsupported(item, case)
        if missing:
            problems.append('quote not found in the case: %s' % '; '.join('"%s"' % m[:60] for m in missing))
        draft = to_draft(dict(item, question=q, answer=a, support=item.get('support') or []), case, today)
        verdict = safety.check_draft(draft)
        problems += verdict['errors']
        if verdict['screen']:
            problems.append('the pair matches the skip screen: ' + safety.describe(verdict['screen']))
        if problems:
            left_out.append((suit, '; '.join(dict.fromkeys(problems))))
            continue
        if verdict['warnings']:
            draft['warnings'] = verdict['warnings']
        drafts.append(draft)
    return drafts, left_out, screened


def status():
    live = pu.read_live()
    queue = pu.load_pending() if os.path.exists(pu.PENDING) else []
    lacking = [c for c in live['cases'] if not (c.get('question') and c.get('answer'))]
    waiting = [d for d in queue if (d.get('kind') or 'case') == 'qa-backfill']
    approved = [d for d in waiting if d.get('reviewedBy')]
    print('  %d live cases; %d have a question and answer; %d do not' % (len(live['cases']), len(live['cases']) - len(lacking), len(lacking)))
    print('  %d backfill drafts waiting for review (%d approved, not yet published)' % (len(waiting), len(approved)))


def main():
    argv = sys.argv[1:]
    if '--status' in argv:
        return status()
    if '--import' not in argv or argv.index('--import') + 1 >= len(argv):
        sys.exit(__doc__)
    with open(argv[argv.index('--import') + 1], encoding='utf-8') as f:
        items = json.load(f)
    live = pu.read_live()
    queue = pu.load_pending() if os.path.exists(pu.PENDING) else []
    drafts, left_out, screened = import_items(items, live, queue)

    order = dict((c['suit'], i) for i, c in enumerate(live['cases']))
    drafts.sort(key=lambda d: order.get(d['suit'], 0))
    pu.save_pending(queue + drafts)
    if screened:
        du.record_skips([(c, 'live entry: ' + why) for c, why in screened])

    print('  %d drafts queued (none approved)' % len(drafts))
    if left_out:
        print('  %d left out:' % len(left_out))
        for suit, why in left_out:
            print('    %-28s %s' % (suit, why))
    print('  Next: python3 tools/publish-updates.py --review')


if __name__ == '__main__':
    main()
