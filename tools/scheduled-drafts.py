#!/usr/bin/env python3
"""
The scheduled drafting job: new judgments in, a pull request of DRAFTS out.

It is what .github/workflows/draft-updates.yml runs on a timer, and it can be
run by hand the same way. It never touches the live site:

  - it works on a NEW branch (drafts/<date>-<id>), never on the base branch;
  - the only files it may change are in tools/drafts/ (checked before it
    commits: anything else aborts the run);
  - assets/data/court-updates.js, the file the site is built from, is
    compared before and after and must be identical;
  - it never fills in reviewedBy, and a check refuses to commit if a draft it
    added carries one or if it changed anyone else's;
  - it pushes the new branch only (never the base branch, never with force)
    and opens a pull request for a lawyer to review. Merging the PR is what a
    person does after approving the drafts with tools/publish-updates.py.

Where the judgments come from: --inbox DIR, a folder of PDFs. In the workflow
that folder is a checkout of a PRIVATE repository where the owner drops the
PDFs. The PDFs are never copied into this repository. The eJudgment portal is
not read by this job: its terms do not say that automated access or AI use is
allowed (see README.md, "Where the judgments come from").

    python3 tools/scheduled-drafts.py --inbox DIR [--max 20] [--base main]
                                      [--push] [--open-pr] [--stub-model]

Without --push nothing leaves the machine: the branch and commit are local.
Without --open-pr no pull request is opened.
"""
import os
import re
import sys
import json
import shutil
import hashlib
import datetime
import subprocess
import importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import safety  # noqa: E402


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, filename))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


du = load('daily_updates', 'daily-updates.py')

DRAFTS_DIR = os.path.join(HERE, 'drafts')
PENDING = os.path.join(DRAFTS_DIR, 'pending.json')
SKIPPED = os.path.join(DRAFTS_DIR, 'skipped.json')
PROCESSED = os.path.join(DRAFTS_DIR, 'processed.json')
REVIEW = os.path.join(DRAFTS_DIR, 'REVIEW.md')
LIVE = os.path.join(ROOT, 'assets', 'data', 'court-updates.js')

# The only paths this job may change, relative to the repository root.
ALLOWED = ('tools/drafts/pending.json', 'tools/drafts/skipped.json',
           'tools/drafts/processed.json', 'tools/drafts/REVIEW.md')
BRANCH_PREFIX = 'drafts/'
MAX_PDF_BYTES = 60 * 1024 * 1024


class Refused(Exception):
    """The job stopped itself. Nothing was committed or pushed."""


# ------------------------------------------------------------------- helpers --

def git(*args, check=True, capture=True):
    r = subprocess.run(['git', '-C', ROOT] + list(args), capture_output=capture, text=True)
    if check and r.returncode != 0:
        raise Refused('git %s failed: %s' % (' '.join(args), (r.stderr or r.stdout).strip()))
    return (r.stdout or '').strip()


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def sha256_text(path):
    return sha256_of(path) if os.path.exists(path) else ''


def find_pdfs(inbox):
    """Regular .pdf files under the inbox, sorted. Symlinks are not followed."""
    found = []
    for dirpath, dirnames, files in os.walk(inbox, followlinks=False):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith('.'))
        for name in sorted(files):
            p = os.path.join(dirpath, name)
            if name.lower().endswith('.pdf') and os.path.isfile(p) and not os.path.islink(p):
                found.append(p)
    return found


def read_json(path, default, expect=None):
    """A file that does not exist is the default. A file that is damaged, or the
    wrong kind of JSON, stops the job (Refused) before any model call: carrying
    on from an empty default would overwrite the real queue or ledger."""
    try:
        return du.load_json(path, default, expect)
    except du.StateError as e:
        raise Refused(str(e))


def write_json(path, obj):
    du.dump_json(path, obj)


def run_gh(args, env=None):
    r = subprocess.run(['gh'] + args, capture_output=True, text=True, cwd=ROOT, env=env)
    if r.returncode != 0:
        raise Refused('gh %s failed: %s' % (' '.join(args[:3]), (r.stderr or r.stdout).strip()))
    return r.stdout


def repo_slug():
    slug = os.environ.get('GITHUB_REPOSITORY', '').strip()
    if slug:
        return slug
    url = git('remote', 'get-url', 'origin')
    m = re.search(r'github\.com[:/]([^/]+/[^/]+?)(?:\.git)?$', url)
    if not m:
        raise Refused('cannot tell which GitHub repository origin is: %s' % url)
    return m.group(1)


def open_draft_prs(slug):
    """Open pull requests from a drafts/ branch. One at a time: a second run
    before the first is reviewed would draft the same judgments again."""
    out = run_gh(['api', '-X', 'GET', 'repos/%s/pulls' % slug, '-f', 'state=open', '-f', 'per_page=100',
                  '--jq', '[.[] | select(.head.ref | startswith("%s")) | .number]' % BRANCH_PREFIX])
    return json.loads(out or '[]')


# ------------------------------------------------------------ the review file --

def md(s):
    return re.sub(r'\s+', ' ', str(s or '')).strip()


def review_markdown(new, ocr, skipped, failed, today, branch, remaining):
    L = []
    L.append('# Drafts for review, %s' % today)
    L.append('')
    L.append('**Nothing here is live.** Every draft below was written by an AI model and has no reviewer. '
             'Nothing is published until a lawyer reads it against the judgment and approves it, and '
             'approving is done by a person typing their own name: this job never does it.')
    L.append('')
    L.append('Branch `%s`. %d new draft(s), %d need OCR, %d left out, %d failed and will be retried.%s'
             % (branch, len(new), len(ocr), len(skipped), failed,
                ' %d more judgment(s) are waiting for the next run.' % remaining if remaining else ''))
    L.append('')
    L.append('## How to review')
    L.append('')
    L.append('1. Check the branch out and read each draft below against its judgment.')
    L.append('2. `python3 tools/publish-updates.py --review` goes through them one by one, or '
             '`python3 tools/publish-updates.py --approve <case number> ... --by "Your name"` approves the ones you name.')
    L.append('3. `python3 tools/publish-updates.py` writes the approved ones into `assets/data/court-updates.js`; '
             '`node tools/build.mjs --check` confirms the site builds.')
    L.append('4. Commit that to this branch and merge the pull request. Netlify then builds and publishes. '
             'To reject a draft, delete its entry from `tools/drafts/pending.json`; the judgment is remembered in '
             '`processed.json` and will not be drafted again.')
    L.append('')
    L.append('Check every one for: facts that are not in the judgment; a named person who is not a party; '
             'an identity number; a child, a suppression or anonymity order; a question or answer that says '
             'more than the judgment does.')
    for title, items in (('New cases', new),):
        L.append('')
        L.append('## %s (%d)' % (title, len(items)))
        for d in items:
            L.append('')
            L.append('### %s' % md(d['suit']))
            L.append('')
            L.append('%s. %s. %s.' % (md(d.get('title')) or '(no title read)', md(d.get('court')) or '(no court read)',
                                      md(d.get('dateRaw')) or '(no date read)'))
            for k, label in (('question', 'Question'), ('answer', 'Answer'), ('outcome', 'Outcome'),
                             ('keyPoint', 'Key point'), ('plain', 'In plain English'), ('summary', 'Summary')):
                L.append('')
                L.append('**%s:** %s' % (label, md(d.get(k)) or '(empty)'))
            for k, label in (('qaProblems', 'Question and answer left empty because'),
                             ('problems', 'Problem'), ('warnings', 'Check')):
                for p in d.get(k) or []:
                    L.append('')
                    L.append('- %s: %s' % (label, md(p)))
            if d.get('trimmed'):
                L.append('')
                L.append('- Check: the judgment was long and its middle was not sent to the model.')
    if ocr:
        L.append('')
        L.append('## Scans with no text layer (%d)' % len(ocr))
        L.append('')
        L.append('These need OCR before they can be drafted. They are in the queue, flagged, and are never published as they are.')
        for d in ocr:
            L.append('- %s' % md(d['suit']))
    if skipped:
        L.append('')
        L.append('## Left out (%d)' % len(skipped))
        L.append('')
        L.append('Criminal matters, matters that look as if they involve a child, and anything under a suppression, '
                 'anonymity or in-camera order are left out before any model sees them. Handle these by hand if '
                 'they are in scope.')
        L.append('')
        for rec, why in skipped:
            L.append('- %s: %s' % (md(rec['suit']), md(why)))
    L.append('')
    return '\n'.join(L)


# ----------------------------------------------------------------- the checks --

def check_scope(base_live_hash):
    """Refuse to commit unless the change is exactly what this job may make."""
    changed = set(git('diff', '--name-only').split('\n') + git('ls-files', '--others', '--exclude-standard').split('\n'))
    changed.discard('')
    stray = sorted(p for p in changed if p not in ALLOWED)
    if stray:
        raise Refused('would change files outside tools/drafts: %s' % ', '.join(stray))
    if sha256_text(LIVE) != base_live_hash:
        raise Refused('assets/data/court-updates.js changed; this job never touches the live data')
    return sorted(changed)


def is_placeholder(d):
    """A waiting entry that holds no draft yet (a scan flagged for OCR, or a failed
    model call) and that nobody has reviewed: the only kind of entry this job
    may replace."""
    return bool((d.get('needsOcr') or d.get('apiError'))
                and not (d.get('reviewedBy') or '').strip() and not (d.get('qaReviewedBy') or '').strip())


def check_reviewers(before, after, added_suits):
    """Nobody is named as a reviewer by this job, and no existing reviewer is changed."""
    key = lambda d: safety.slug(d['suit']) or d['suit']
    prior = dict((key(d), d) for d in before)
    added = set(safety.slug(x) or x for x in added_suits)
    for d in after:
        old = prior.get(key(d))
        mine = key(d) in added
        for k in ('reviewedBy', 'qaReviewedBy'):
            if mine and (d.get(k) or '').strip():
                raise Refused('a draft the job added carries %s: %s' % (k, d['suit']))
            if old is not None and not mine and (old.get(k) or '') != (d.get(k) or ''):
                raise Refused('%s changed on an existing draft: %s' % (k, d['suit']))


# ------------------------------------------------------------------- the job --

def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)

    def opt(name, default=None):
        return argv[argv.index(name) + 1] if name in argv and argv.index(name) + 1 < len(argv) else default

    inbox = opt('--inbox')
    base = opt('--base', 'main')
    remote = opt('--remote', 'origin')
    cap = int(opt('--max', '20'))
    stub = '--stub-model' in argv
    push = '--push' in argv
    open_pr = '--open-pr' in argv
    allow_many = '--allow-multiple-prs' in argv
    if not inbox:
        sys.exit(__doc__)
    if not os.path.isdir(inbox):
        raise Refused('the inbox is not a folder: %s' % inbox)
    if open_pr and not push:
        raise Refused('--open-pr needs --push: the pull request needs the branch on the remote')

    today = datetime.date.today().isoformat()

    # Start from a clean tree on the base branch. The job writes a branch, so
    # whatever is on the working tree must not be swept into it.
    if git('status', '--porcelain'):
        raise Refused('the working tree is not clean; the job will not mix its changes with someone else\'s')
    if git('rev-parse', '--abbrev-ref', 'HEAD') != base:
        raise Refused('not on the base branch (%s); check it out first' % base)

    slug = repo_slug() if open_pr else None
    if open_pr and not allow_many:
        waiting = open_draft_prs(slug)
        if waiting:
            print('  A drafts pull request is already open (#%s). Review it first; nothing was drafted.'
                  % ', #'.join(str(n) for n in waiting))
            return 0

    # Every working file is read, and checked to be the right kind, before the
    # first model call is paid for.
    processed = read_json(PROCESSED, {}, dict)
    before = read_json(PENDING, [], list)
    read_json(SKIPPED, [], list)
    pdfs = find_pdfs(inbox)
    fresh, oversize = [], []
    for p in pdfs:
        if os.path.getsize(p) > MAX_PDF_BYTES:
            oversize.append(p)
            continue
        h = sha256_of(p)
        if h not in processed:
            fresh.append((h, p))
    print('  %d PDF(s) in the inbox, %d not seen before (at most %d will be sent to the model this run)'
          % (len(pdfs), len(fresh), cap))
    for p in oversize:
        print('  too large, not read: %s' % os.path.basename(p))
    if not fresh:
        print('  Nothing new. No branch, no pull request.')
        return 0
    batch = fresh

    base_live_hash = sha256_text(LIVE)
    ej = du.load_extractor()
    live = du.published_suits()
    done = dict((d['suit'], d) for d in before)
    key = None if stub else du.api_key()

    paths = [p for _, p in batch]
    by_path = dict((p, h) for h, p in batch)
    res = du.run(paths, ej, live, done, key, dry=False, stub=stub, max_calls=cap)
    remaining = len(res['unvisited'])

    # Which files reached a final state? An API failure is not final: it is left
    # for the next run rather than queued.
    final = {}
    for status in ('draft', 'ocr', 'skipped', 'live', 'reused', 'unreadable'):
        for rec, why in res[status]:
            final[(rec or {}).get('file', '')] = (status, rec, why)
    new = [r for r, _ in res['draft']]
    ocr = [r for r, _ in res['ocr']]
    skipped = [(r, w) for r, w in res['skipped']]
    failed = len(res['error'])

    if not (new or ocr or skipped):
        print('  Nothing to propose (%d already published or drafted, %d failed). No branch, no pull request.'
              % (len(res['live']) + len(res['reused']), failed))
        if failed:
            # A run that drafted nothing because the model calls failed must not
            # look like a quiet day: fail the job so somebody is told.
            print('::error::%d model call(s) failed and nothing could be drafted. Check ANTHROPIC_API_KEY, the account '
                  'balance and the model name; the judgments will be tried again on the next run.' % failed)
            return 1
        # Those that reached a final state are read again next time, which costs
        # no model call, because a pull request with nothing to review is noise.
        return 0

    branch = '%s%s-%s' % (BRANCH_PREFIX, today, hashlib.sha1(''.join(sorted(by_path.values())).encode()).hexdigest()[:7])
    if git('branch', '--list', branch):
        raise Refused('branch %s already exists locally' % branch)
    git('switch', '-c', branch)
    try:
        # pending.json: add the new drafts (and flagged scans); never change an existing one.
        # A waiting entry is keyed by the case-page address, so the same case
        # written two ways is one entry. The one thing that is replaced is an
        # unreviewed placeholder (a scan flagged for OCR, or a failed model call)
        # when the case now has a real draft.
        have = dict((safety.slug(d['suit']) or d['suit'], d) for d in before)
        after = list(before)
        added, queued = [], set()
        for d in new + ocr:
            k = safety.slug(d['suit']) or d['suit']
            old = have.get(k)
            if old is None:
                after.append(d)
            elif d.get('summary') and is_placeholder(old):
                after[[i for i, x in enumerate(after) if x is old][0]] = d
            else:
                continue                        # something is already waiting for this case: leave it alone
            have[k] = d
            added.append(d['suit'])
            queued.add(k)
        write_json(PENDING, after)

        if skipped:
            du.record_skips(skipped, SKIPPED)

        for p in paths:
            h = by_path[p]
            status, rec, why = final.get(os.path.basename(p), ('', None, ''))
            if not status:
                continue                       # an API failure: try again next run
            result = {'draft': 'drafted', 'ocr': 'needs OCR', 'skipped': 'left out',
                      'live': 'already live', 'reused': 'already drafted',
                      'unreadable': 'unreadable'}[status]
            if status in ('draft', 'ocr') and (safety.slug((rec or {}).get('suit')) or (rec or {}).get('suit')) not in queued:
                result = 'already drafted'      # an entry for this case was already waiting; this one was not queued
            processed[h] = {'file': os.path.basename(p), 'suit': (rec or {}).get('suit', ''), 'result': result, 'on': today}
        write_json(PROCESSED, dict(sorted(processed.items())))

        with open(REVIEW, 'w', encoding='utf-8') as f:
            f.write(review_markdown([d for d in after if d['suit'] in added and not d.get('needsOcr')],
                                    [d for d in after if d['suit'] in added and d.get('needsOcr')],
                                    skipped, failed, today, branch, remaining))

        changed = check_scope(base_live_hash)
        check_reviewers(before, after, set(added))
        # Nothing but the four files may be staged.
        git('add', '--', *[p for p in ALLOWED if os.path.exists(os.path.join(ROOT, p))])
        staged = [p for p in git('diff', '--cached', '--name-only').split('\n') if p]
        if any(p not in ALLOWED for p in staged):
            raise Refused('something outside tools/drafts is staged: %s' % staged)
        if not staged:
            raise Refused('nothing to commit')
        git('-c', 'user.name=Lawgistics drafting job', '-c', 'user.email=drafting-job@users.noreply.github.com',
            'commit', '-q', '-m',
            'Court Updates drafts for review, %s\n\n%d new draft(s), %d need OCR, %d left out. '
            'Drafts only: nothing is live and no reviewer is named.'
            % (today, len(added) - len(ocr), len(ocr), len(skipped)))
    except BaseException:
        # Leave the base branch as it was found.
        git('reset', '--hard', check=False)
        # The tree was clean when the job started, so anything untracked now was made by this run.
        git('clean', '-fdq', check=False)
        git('switch', base, check=False)
        git('branch', '-D', branch, check=False)
        raise

    print('  Committed %d file(s) on %s: %s' % (len(changed), branch, ', '.join(changed)))
    if not push:
        print('  Not pushed (no --push). The branch is local only.')
        git('switch', base)
        return 0

    if branch == base or not branch.startswith(BRANCH_PREFIX):
        raise Refused('refusing to push %s' % branch)
    git('push', remote, 'refs/heads/%s:refs/heads/%s' % (branch, branch))
    print('  Pushed %s.' % branch)
    if open_pr:
        title = 'Court Updates drafts for review, %s (%d new)' % (today, len(added) - len(ocr))
        body = ('%d new draft(s), %d scan(s) needing OCR, %d judgment(s) left out. '
                '**Nothing here is live and no reviewer is named.** The drafts, with the checks to make on each, '
                'are in `tools/drafts/REVIEW.md` on this branch. A lawyer approves with '
                '`python3 tools/publish-updates.py --review`, then merges; merging is what publishes.'
                % (len(added) - len(ocr), len(ocr), len(skipped)))
        try:
            out = run_gh(['api', '-X', 'POST', 'repos/%s/pulls' % slug, '-f', 'title=%s' % title,
                          '-f', 'head=%s' % branch, '-f', 'base=%s' % base, '-f', 'body=%s' % body, '--jq', '.html_url'])
        except BaseException as e:
            # The branch is on the remote with no pull request, and the same
            # judgments would be drafted again next run. Take the branch back
            # down so a re-run starts clean (git refuses a second push of the
            # same branch name), and say what usually causes this.
            removed = git('push', remote, '--delete', 'refs/heads/%s' % branch, check=False, capture=True)
            git('switch', base, check=False)
            git('branch', '-D', branch, check=False)
            raise Refused('the branch was pushed but the pull request could not be opened (%s). The pushed branch was deleted, '
                          'so nothing is left half done. If the message says the token cannot create pull requests, tick '
                          '"Allow GitHub Actions to create and approve pull requests" in Settings, Actions, General, '
                          'Workflow permissions, then run the job again.' % str(e).strip()[:300])
        print('  Opened pull request: %s' % out.strip())
    git('switch', base)
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (Refused, du.StateError) as e:
        print('  STOPPED: %s' % e, file=sys.stderr)
        sys.exit(1)
