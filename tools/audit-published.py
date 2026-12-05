#!/usr/bin/env python3
"""
Read-only check of what is ALREADY published against the rules in this repository.

    python3 tools/audit-published.py            # print what a lawyer should look at
    python3 tools/audit-published.py --strict   # also exit 1 when anything is flagged (for a scheduled check)

For every live case it reports:
  - an identity number in any field (also a hard stop in the build);
  - text that matches the child or suppression screen (a person decides: the
    screen is deliberately broad);
  - a person named who is not in the case title, and a judge named in the text
    (the rule is: name only the parties; everyone else by role).
These are mechanical flags. They find patterns; they cannot tell whether a
summary is true, and a flag is not a finding that anything is wrong. This tool
never edits the data. To take a case down without deleting it, set `withheld`
on the record (see README); to correct a summary, edit it and have a lawyer
re-review it.
"""
import os
import sys
import importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import safety  # noqa: E402

spec = importlib.util.spec_from_file_location('publish_updates', os.path.join(HERE, 'publish-updates.py'))
pu = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pu)

TEXT_KEYS = ('outcome', 'summary', 'keyPoint', 'plain', 'question', 'answer', 'issues', 'keywords', 'statutes')


def audit(cases):
    """[(suit, [what to look at])] for the cases with anything to look at."""
    out = []
    for c in cases:
        notes = []
        for path, value in safety.strings_in(c):
            for pid, hit in safety.identity_hits(value):
                notes.append('identity number in %s (%s)' % (path, pid))
        text = ' '.join(str(c.get(k) or '') for k in TEXT_KEYS)
        found = safety.screen(text, c.get('title', ''))
        if found:
            notes.append('matches the skip screen: ' + safety.describe(found))
        if c.get('withheld'):
            notes = ['withheld (%s)' % c['withheld']] + notes
        notes += safety.possible_non_party_names(text, c.get('title', ''), c.get('coram', ''))
        if notes:
            out.append((c.get('suit', ''), list(dict.fromkeys(notes))))
    return out


def main():
    live = pu.read_live()
    flagged = audit(live['cases'])
    print('  %d published cases checked, %d to look at.' % (len(live['cases']), len(flagged)))
    for suit, notes in flagged:
        print('\n  %s' % suit)
        for n in notes:
            print('    - %s' % n)
    if flagged:
        print('\n  A flag is a place to look, not a finding. Nothing was changed.')
    if flagged and '--strict' in sys.argv:
        sys.exit(1)


if __name__ == '__main__':
    main()
