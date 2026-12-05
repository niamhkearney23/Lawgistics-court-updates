"""
End-to-end tests of tools/scheduled-drafts.py, the job the GitHub Action runs.

A real git repository is built in a temp folder with a bare repository as its
"origin", a stand-in `gh` that records what it is asked, and synthetic judgment
PDFs in an inbox. The job runs for real (with --stub-model, so no API call).
What is proved:

  - it pushes a drafts/ branch and "opens" one pull request;
  - the base branch, here and on the remote, is exactly as it was;
  - the branch changes only files in tools/drafts/, and the live data file is
    byte for byte the same;
  - no draft carries a reviewer, and no PDF is ever committed;
  - criminal, child and suppression judgments are left out and logged without text;
  - while a drafts pull request is open the job does nothing, and once it is
    merged the same PDFs are not drafted again;
  - if the job were ever to change something it may not, it stops, leaves no
    branch behind and the base branch untouched.

Run: python3 -m unittest discover -s tests -p "test_*.py"
"""
import hashlib
import importlib.util
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
import warnings

warnings.filterwarnings('ignore', category=FutureWarning)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import pdf_fixtures  # noqa: E402

FAKE_GH = '''#!/usr/bin/env python3
import json, os, sys
log = os.environ['FAKE_GH_LOG']
with open(log, 'a') as f:
    f.write(json.dumps(sys.argv[1:]) + '\\n')
args = sys.argv[1:]
if 'POST' in args and os.environ.get('FAKE_GH_FAIL'):
    sys.stderr.write('Resource not accessible by integration')
    sys.exit(1)
if 'POST' in args:
    print('https://github.com/owner/site/pull/42')
else:
    print(os.environ.get('FAKE_GH_OPEN', '[]'))
'''


def sh(*cmd, cwd=None, env=None, check=True):
    r = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True)
    if check and r.returncode != 0:
        raise AssertionError('%s failed:\n%s\n%s' % (cmd, r.stdout, r.stderr))
    return r


class Scheduled(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        t = self.tmp
        self.origin = os.path.join(t, 'origin.git')
        self.work = os.path.join(t, 'site')
        self.inbox = os.path.join(t, 'judgments')
        self.bin = os.path.join(t, 'bin')
        self.ghlog = os.path.join(t, 'gh.log')
        os.makedirs(self.bin)
        os.makedirs(self.work)

        # The site: only what the job reads, copied from this repository.
        shutil.copytree(os.path.join(ROOT, 'tools'), os.path.join(self.work, 'tools'),
                        ignore=shutil.ignore_patterns('__pycache__', 'drafts'))
        os.makedirs(os.path.join(self.work, 'assets', 'data'))
        shutil.copy(os.path.join(ROOT, 'assets', 'data', 'court-updates.js'), os.path.join(self.work, 'assets', 'data'))
        shutil.copy(os.path.join(ROOT, '.gitignore'), self.work)
        sh('git', 'init', '-q', '-b', 'main', self.work)
        for k, v in (('user.name', 'Test'), ('user.email', 'test@example.invalid')):
            sh('git', '-C', self.work, 'config', k, v)
        sh('git', '-C', self.work, 'add', '-A')
        sh('git', '-C', self.work, 'commit', '-q', '-m', 'site')
        sh('git', 'init', '-q', '--bare', '-b', 'main', self.origin)
        sh('git', '-C', self.work, 'remote', 'add', 'origin', self.origin)
        sh('git', '-C', self.work, 'push', '-q', 'origin', 'main')

        gh = os.path.join(self.bin, 'gh')
        with open(gh, 'w') as f:
            f.write(FAKE_GH)
        os.chmod(gh, os.stat(gh).st_mode | stat.S_IEXEC)

        os.makedirs(os.path.join(self.inbox, 'Court Case as at 24.11.26'))
        self.pdfs = pdf_fixtures.make_folder(os.path.join(self.inbox, 'Court Case as at 24.11.26'))
        self.live_hash = self.file_hash(os.path.join(self.work, 'assets', 'data', 'court-updates.js'))

    # ---------------------------------------------------------------- helpers --
    @staticmethod
    def file_hash(path):
        with open(path, 'rb') as f:
            return hashlib.sha256(f.read()).hexdigest()

    def env(self, **extra):
        e = dict(os.environ)
        e['PATH'] = self.bin + os.pathsep + e['PATH']
        e['FAKE_GH_LOG'] = self.ghlog
        e['GITHUB_REPOSITORY'] = 'owner/site'
        e.pop('ANTHROPIC_API_KEY', None)
        e.update(extra)
        return e

    def job(self, *extra, **env):
        script = os.path.join(self.work, 'tools', 'scheduled-drafts.py')
        return sh(sys.executable, '-W', 'ignore', script, '--inbox', self.inbox, '--stub-model', *extra,
                  cwd=self.work, env=self.env(**env), check=False)

    def head(self, ref, repo=None):
        return sh('git', '-C', repo or self.work, 'rev-parse', ref).stdout.strip()

    def branches(self):
        out = sh('git', '-C', self.origin, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').stdout
        return sorted(b for b in out.split() if b != 'main')

    def gh_calls(self):
        if not os.path.exists(self.ghlog):
            return []
        with open(self.ghlog) as f:
            return [json.loads(line) for line in f if line.strip()]

    def read(self, ref, path):
        return sh('git', '-C', self.origin, 'show', '%s:%s' % (ref, path)).stdout

    # ------------------------------------------------------------------ tests --
    def test_it_pushes_a_drafts_branch_and_opens_one_pull_request(self):
        base_before = self.head('main')
        r = self.job('--push', '--open-pr')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

        branches = self.branches()
        self.assertEqual(len(branches), 1)
        self.assertTrue(branches[0].startswith('drafts/'))

        posts = [c for c in self.gh_calls() if 'POST' in c]
        self.assertEqual(len(posts), 1)
        joined = ' '.join(posts[0])
        self.assertIn('head=%s' % branches[0], joined)
        self.assertIn('base=main', joined)
        self.assertIn('Nothing here is live', joined)
        self.assertIn('repos/owner/site/pulls', joined)

        # The base branch is exactly as it was, on both sides.
        self.assertEqual(self.head('main', self.origin), base_before)
        self.assertEqual(self.head('main'), base_before)
        self.assertEqual(sh('git', '-C', self.work, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.strip(), 'main')

    def test_the_branch_changes_only_the_drafts_files_and_never_the_live_data(self):
        self.assertEqual(self.job('--push').returncode, 0)
        branch = self.branches()[0]
        changed = sorted(sh('git', '-C', self.origin, 'diff', '--name-only', 'main', branch).stdout.split())
        self.assertEqual(changed, ['tools/drafts/REVIEW.md', 'tools/drafts/pending.json',
                                   'tools/drafts/processed.json', 'tools/drafts/skipped.json'])
        live = sh('git', '-C', self.origin, 'show', '%s:assets/data/court-updates.js' % branch).stdout.encode('utf-8')
        self.assertEqual(hashlib.sha256(live).hexdigest(), self.live_hash)

    def test_no_draft_has_a_reviewer_and_no_pdf_is_committed(self):
        self.assertEqual(self.job('--push').returncode, 0)
        branch = self.branches()[0]
        pending = json.loads(self.read(branch, 'tools/drafts/pending.json'))
        self.assertTrue(pending)
        for d in pending:
            self.assertEqual((d.get('reviewedBy') or '').strip(), '', d['suit'])
            self.assertEqual((d.get('qaReviewedBy') or '').strip(), '', d['suit'])
        tree = sh('git', '-C', self.origin, 'ls-tree', '-r', '--name-only', branch).stdout
        self.assertNotIn('.pdf', tree.lower())

    def test_out_of_scope_judgments_are_left_out_and_logged_without_text(self):
        self.assertEqual(self.job('--push').returncode, 0)
        branch = self.branches()[0]
        pending = json.loads(self.read(branch, 'tools/drafts/pending.json'))
        self.assertEqual(sorted(d['suit'] for d in pending), ['WA-22NCvC-100-01.2026', 'WA-22NCvC-300-03.2026'])
        skipped = json.loads(self.read(branch, 'tools/drafts/skipped.json'))
        self.assertEqual(sorted(e['suit'] for e in skipped),
                         ['B-05-12-03.2026', 'WA-22NCvC-200-02.2026', 'WA-24-55-04.2026'])
        everything = self.read(branch, 'tools/drafts/skipped.json') + self.read(branch, 'tools/drafts/REVIEW.md')
        for phrase in ('custody of the minor', 'shall not be published', 'Dangerous Drugs', 'ZULKARNAIN'):
            self.assertNotIn(phrase, everything)

    def test_the_review_file_says_nothing_is_live_and_names_no_reviewer(self):
        self.assertEqual(self.job('--push').returncode, 0)
        review = self.read(self.branches()[0], 'tools/drafts/REVIEW.md')
        self.assertIn('Nothing here is live', review)
        self.assertIn('WA-22NCvC-100-01.2026', review)
        self.assertIn('publish-updates.py --review', review)

    def test_a_pull_request_that_cannot_be_opened_leaves_no_branch_behind(self):
        r = self.job('--push', '--open-pr', FAKE_GH_FAIL='1')
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('Allow GitHub Actions to create and approve pull requests', r.stderr)
        self.assertEqual(self.branches(), [])                       # the pushed branch was taken down again
        self.assertEqual(sh('git', '-C', self.work, 'branch', '--list', 'drafts/*').stdout.strip(), '')
        self.assertEqual(sh('git', '-C', self.work, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.strip(), 'main')
        # So the same judgments can be drafted again once the setting is fixed.
        again = self.job('--push', '--open-pr')
        self.assertEqual(again.returncode, 0, again.stdout + again.stderr)
        self.assertEqual(len(self.branches()), 1)

    def test_a_damaged_queue_stops_the_job_before_any_model_call(self):
        os.makedirs(os.path.join(self.work, 'tools', 'drafts'))
        pending = os.path.join(self.work, 'tools', 'drafts', 'pending.json')
        with open(pending, 'w') as f:
            f.write('[{"suit": "A-1-01.2026",}]')
        sh('git', '-C', self.work, 'add', '-A')
        sh('git', '-C', self.work, 'commit', '-q', '-m', 'damaged queue')
        before = self.file_hash(pending)
        r = self.job('--push', '--open-pr')
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('pending.json', r.stderr)
        self.assertEqual(self.file_hash(pending), before)
        self.assertEqual(self.branches(), [])
        self.assertEqual([c for c in self.gh_calls() if 'POST' in c], [])

    def test_a_ledger_of_the_wrong_kind_stops_the_job(self):
        os.makedirs(os.path.join(self.work, 'tools', 'drafts'))
        with open(os.path.join(self.work, 'tools', 'drafts', 'processed.json'), 'w') as f:
            f.write('[]')
        sh('git', '-C', self.work, 'add', '-A')
        sh('git', '-C', self.work, 'commit', '-q', '-m', 'wrong ledger')
        r = self.job('--push')
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn('processed.json', r.stderr)
        self.assertEqual(self.branches(), [])

    def test_without_push_nothing_leaves_the_machine(self):
        r = self.job()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.branches(), [])
        self.assertEqual(self.gh_calls(), [])
        local = sh('git', '-C', self.work, 'branch', '--list', 'drafts/*').stdout
        self.assertIn('drafts/', local)
        self.assertEqual(sh('git', '-C', self.work, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.strip(), 'main')

    def test_open_pr_without_push_is_refused(self):
        r = self.job('--open-pr')
        self.assertEqual(r.returncode, 1)
        self.assertIn('--open-pr needs --push', r.stderr)

    def test_while_a_drafts_pull_request_is_open_it_does_nothing(self):
        r = self.job('--push', '--open-pr', FAKE_GH_OPEN='[7]')
        self.assertEqual(r.returncode, 0)
        self.assertIn('already open', r.stdout)
        self.assertEqual(self.branches(), [])
        self.assertFalse([c for c in self.gh_calls() if 'POST' in c])

    def test_once_merged_the_same_pdfs_are_not_drafted_again(self):
        self.assertEqual(self.job('--push', '--open-pr').returncode, 0)
        branch = self.branches()[0]
        sh('git', '-C', self.work, 'fetch', '-q', 'origin', branch)
        sh('git', '-C', self.work, 'merge', '-q', '--no-edit', 'FETCH_HEAD')
        sh('git', '-C', self.work, 'push', '-q', 'origin', 'main')
        merged = self.head('main')
        r = self.job('--push', '--open-pr')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('Nothing new', r.stdout)
        self.assertEqual(self.branches(), [branch])
        self.assertEqual(self.head('main', self.origin), merged)
        self.assertEqual(len([c for c in self.gh_calls() if 'POST' in c]), 1)

    def test_a_new_pdf_after_the_merge_is_drafted_alone(self):
        self.assertEqual(self.job('--push').returncode, 0)
        first = self.branches()[0]
        sh('git', '-C', self.work, 'fetch', '-q', 'origin', first)
        sh('git', '-C', self.work, 'merge', '-q', '--no-edit', 'FETCH_HEAD')
        pdf_fixtures.make_judgment(os.path.join(self.inbox, 'WA-22NCvC-400-04.2026.pdf'), 'WA-22NCvC-400-04.2026',
                                   plaintiff='GAMMA TRADING SDN BHD', defendant='DELTA LOGISTICS BERHAD')
        r = self.job('--push')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        second = [b for b in self.branches() if b != first][0]
        pending = json.loads(self.read(second, 'tools/drafts/pending.json'))
        self.assertEqual(sorted(d['suit'] for d in pending),
                         ['WA-22NCvC-100-01.2026', 'WA-22NCvC-300-03.2026', 'WA-22NCvC-400-04.2026'])

    def test_it_only_sends_as_many_judgments_to_the_model_as_it_is_allowed(self):
        for i in range(1, 4):
            pdf_fixtures.make_judgment(os.path.join(self.inbox, 'WA-22NCvC-5%d0-05.2026.pdf' % i), 'WA-22NCvC-5%d0-05.2026' % i,
                                       plaintiff='PARTY %d SDN BHD' % i, defendant='OTHER %d BERHAD' % i)
        r = self.job('--push', '--max', '2')
        self.assertEqual(r.returncode, 0, r.stdout + '\n' + r.stderr)
        pending = json.loads(self.read(self.branches()[0], 'tools/drafts/pending.json'))
        drafted = [d for d in pending if not d.get('needsOcr')]
        self.assertEqual(len(drafted), 2)
        review = self.read(self.branches()[0], 'tools/drafts/REVIEW.md')
        self.assertIn('waiting for the next run', review)

    def test_a_dirty_working_tree_is_refused(self):
        with open(os.path.join(self.work, 'stray.txt'), 'w') as f:
            f.write('x')
        r = self.job('--push')
        self.assertEqual(r.returncode, 1)
        self.assertIn('not clean', r.stderr)
        self.assertEqual(self.branches(), [])

    def test_running_off_the_base_branch_is_refused(self):
        sh('git', '-C', self.work, 'switch', '-q', '-c', 'feature')
        r = self.job('--push')
        self.assertEqual(r.returncode, 1)
        self.assertIn('not on the base branch', r.stderr)

    def test_an_empty_inbox_does_nothing(self):
        shutil.rmtree(self.inbox)
        os.makedirs(self.inbox)
        r = self.job('--push', '--open-pr')
        self.assertEqual(r.returncode, 0)
        self.assertIn('Nothing new', r.stdout)
        self.assertEqual(self.branches(), [])


class Guards(unittest.TestCase):
    """The checks that stop the job, run in-process against a copy of the repository."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.work = os.path.join(self.tmp, 'site')
        shutil.copytree(os.path.join(ROOT, 'tools'), os.path.join(self.work, 'tools'),
                        ignore=shutil.ignore_patterns('__pycache__', 'drafts'))
        os.makedirs(os.path.join(self.work, 'assets', 'data'))
        shutil.copy(os.path.join(ROOT, 'assets', 'data', 'court-updates.js'), os.path.join(self.work, 'assets', 'data'))
        shutil.copy(os.path.join(ROOT, '.gitignore'), self.work)
        sh('git', 'init', '-q', '-b', 'main', self.work)
        for k, v in (('user.name', 'Test'), ('user.email', 'test@example.invalid')):
            sh('git', '-C', self.work, 'config', k, v)
        sh('git', '-C', self.work, 'add', '-A')
        sh('git', '-C', self.work, 'commit', '-q', '-m', 'site')
        self.inbox = os.path.join(self.tmp, 'in')
        pdf_fixtures.make_folder(self.inbox)
        spec = importlib.util.spec_from_file_location('sched', os.path.join(self.work, 'tools', 'scheduled-drafts.py'))
        self.sched = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.sched)
        self.head = sh('git', '-C', self.work, 'rev-parse', 'HEAD').stdout.strip()

    def assert_untouched(self):
        self.assertEqual(sh('git', '-C', self.work, 'rev-parse', 'HEAD').stdout.strip(), self.head)
        self.assertEqual(sh('git', '-C', self.work, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.strip(), 'main')
        self.assertEqual(sh('git', '-C', self.work, 'status', '--porcelain').stdout.strip(), '')
        self.assertEqual(sh('git', '-C', self.work, 'branch', '--list', 'drafts/*').stdout.strip(), '')

    def run_job(self):
        return self.sched.main(['--inbox', self.inbox, '--stub-model'])

    def test_a_change_to_the_live_data_stops_the_job_and_leaves_no_branch(self):
        real_run = self.sched.du.run
        live = os.path.join(self.work, 'assets', 'data', 'court-updates.js')

        def tampering(*a, **kw):
            with open(live, 'a') as f:
                f.write('\n// tampered\n')
            return real_run(*a, **kw)
        self.sched.du.run = tampering
        with self.assertRaises(self.sched.Refused) as cm:
            self.run_job()
        self.assertIn('court-updates.js', str(cm.exception))
        self.assert_untouched()

    def test_a_change_outside_tools_drafts_stops_the_job(self):
        real_run = self.sched.du.run

        def stray(*a, **kw):
            with open(os.path.join(self.work, 'index.html'), 'w') as f:
                f.write('<html></html>')
            return real_run(*a, **kw)
        self.sched.du.run = stray
        with self.assertRaises(self.sched.Refused) as cm:
            self.run_job()
        self.assertIn('outside tools/drafts', str(cm.exception))
        self.assert_untouched()

    def test_a_draft_that_carries_a_reviewer_stops_the_job(self):
        real_run = self.sched.du.run

        def reviewed(*a, **kw):
            out = real_run(*a, **kw)
            for rec, _ in out['draft']:
                rec['reviewedBy'] = 'Someone'
            return out
        self.sched.du.run = reviewed
        with self.assertRaises(self.sched.Refused) as cm:
            self.run_job()
        self.assertIn('reviewedBy', str(cm.exception))
        self.assert_untouched()

    def test_it_never_changes_the_reviewer_on_a_draft_already_in_the_queue(self):
        before = [{'suit': 'OLD-1', 'summary': 'x', 'reviewedBy': 'Niamh'}]
        after = [{'suit': 'OLD-1', 'summary': 'x', 'reviewedBy': ''}]
        with self.assertRaises(self.sched.Refused):
            self.sched.check_reviewers(before, after, set())

    def commit_queue(self, entries):
        queue = os.path.join(self.work, 'tools', 'drafts')
        os.makedirs(queue, exist_ok=True)
        with open(os.path.join(queue, 'pending.json'), 'w') as f:
            json.dump(entries, f)
        sh('git', '-C', self.work, 'add', '-A')
        sh('git', '-C', self.work, 'commit', '-q', '-m', 'queue')
        self.head = sh('git', '-C', self.work, 'rev-parse', 'HEAD').stdout.strip()

    def pending_on_branch(self):
        sh('git', '-C', self.work, 'switch', '-q', 'main')
        branch = sh('git', '-C', self.work, 'branch', '--list', 'drafts/*').stdout.strip().lstrip('* ')
        return json.loads(sh('git', '-C', self.work, 'show', '%s:tools/drafts/pending.json' % branch).stdout)

    def test_a_failed_placeholder_is_replaced_by_the_real_draft_and_not_forgotten(self):
        # An earlier run could not reach the model and queued a placeholder. The
        # PDF is new to this run (not in processed.json), so it is drafted properly.
        self.commit_queue([{'suit': 'WA-22NCvC-100-01.2026', 'title': 'Alpha v Beta', 'apiError': 'timeout', 'reviewedBy': ''}])
        self.assertEqual(self.run_job(), 0)
        queue = self.pending_on_branch()
        mine = [d for d in queue if self.sched.safety.slug(d['suit']) == self.sched.safety.slug('WA-22NCvC-100-01.2026')]
        self.assertEqual(len(mine), 1)
        self.assertTrue(mine[0].get('summary'))
        self.assertNotIn('apiError', mine[0])
        self.assertEqual(mine[0].get('reviewedBy', ''), '')
        processed = json.loads(sh('git', '-C', self.work, 'show', '%s:tools/drafts/processed.json'
                                  % sh('git', '-C', self.work, 'branch', '--list', 'drafts/*').stdout.strip().lstrip('* ')).stdout)
        results = dict((v['suit'], v['result']) for v in processed.values())
        self.assertEqual(results['WA-22NCvC-100-01.2026'], 'drafted')

    def test_a_reviewed_entry_is_never_replaced_and_the_pdf_is_not_recorded_as_drafted(self):
        keep = {'suit': 'WA-22NCvC-100-01.2026', 'title': 'Alpha v Beta', 'apiError': 'old', 'reviewedBy': 'Niamh'}
        self.commit_queue([keep])
        self.assertEqual(self.run_job(), 0)
        queue = self.pending_on_branch()
        self.assertEqual([d for d in queue if d['suit'] == keep['suit']], [keep])
        branch = sh('git', '-C', self.work, 'branch', '--list', 'drafts/*').stdout.strip().lstrip('* ')
        processed = json.loads(sh('git', '-C', self.work, 'show', '%s:tools/drafts/processed.json' % branch).stdout)
        results = dict((v['suit'], v['result']) for v in processed.values())
        self.assertEqual(results['WA-22NCvC-100-01.2026'], 'already drafted')

    def test_when_every_model_call_fails_the_job_fails_loudly_and_opens_nothing(self):
        self.sched.du.stub_model = lambda text, rec: {'_error': 'boom'}
        import io, contextlib
        only = os.path.join(self.tmp, 'only-civil')
        os.makedirs(only)
        civil = pdf_fixtures.make_folder(os.path.join(self.tmp, 'all'))['civil']
        shutil.copy(civil, only)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = self.sched.main(['--inbox', only, '--stub-model'])
        self.assertEqual(code, 1)
        self.assertIn('::error::', out.getvalue())
        self.assert_untouched()

    def test_existing_drafts_in_the_queue_are_left_exactly_as_they_were(self):
        queue = os.path.join(self.work, 'tools', 'drafts')
        os.makedirs(queue)
        existing = [{'suit': 'OLD-1', 'title': 'Old v Older', 'summary': 'kept', 'reviewedBy': 'Niamh'}]
        with open(os.path.join(queue, 'pending.json'), 'w') as f:
            json.dump(existing, f)
        sh('git', '-C', self.work, 'add', '-A')
        sh('git', '-C', self.work, 'commit', '-q', '-m', 'queue')
        self.head = sh('git', '-C', self.work, 'rev-parse', 'HEAD').stdout.strip()
        self.assertEqual(self.run_job(), 0)
        sh('git', '-C', self.work, 'switch', '-q', 'main')
        branch = sh('git', '-C', self.work, 'branch', '--list', 'drafts/*').stdout.strip().lstrip('* ')
        pending = json.loads(sh('git', '-C', self.work, 'show', '%s:tools/drafts/pending.json' % branch).stdout)
        self.assertEqual(pending[0], existing[0])
        self.assertEqual(len(pending), 3)


if __name__ == '__main__':
    unittest.main()
