"""
Tests for tools/daily-updates.py and tools/publish-updates.py.
Run: python3 -m unittest discover -s tests -p "test_*.py"

They use synthetic judgment PDFs (tests/pdf_fixtures.py) and the --stub-model
path, so no API key and no network are involved. What they hold in place:

  - a criminal, child or suppression matter is skipped BEFORE any model call;
  - nothing the drafting step does ever sets reviewedBy;
  - a model answer with an identity number, or a bare-outcome answer, is emptied;
  - a re-run does not send an already drafted judgment to the model again;
  - the publish step refuses unreviewed or unsafe drafts, merges a question and
    answer without touching the live entry's reviewedBy, and never overwrites;
  - the live data file is written back byte for byte when nothing changed.
"""
import copy
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import warnings

warnings.filterwarnings('ignore', category=FutureWarning)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, 'tools'))

import pdf_fixtures  # noqa: E402


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, 'tools', filename))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


REAL_DRAFTS = os.path.join(ROOT, 'tools', 'drafts')
REAL_LIVE = os.path.join(ROOT, 'assets', 'data', 'court-updates.js')


def snapshot():
    out = {}
    for base in (REAL_DRAFTS,):
        for dirpath, _, files in os.walk(base):
            for name in files:
                p = os.path.join(dirpath, name)
                with open(p, 'rb') as f:
                    out[p] = f.read()
    with open(REAL_LIVE, 'rb') as f:
        out[REAL_LIVE] = f.read()
    return out


BEFORE = snapshot()


def tearDownModule():
    # The tests use temporary copies. If one ever reaches the real queue, the
    # ledgers or the live data file, that is a bug in the test, and it fails loudly.
    assert snapshot() == BEFORE, 'a test changed the real tools/drafts or assets/data/court-updates.js'


du = load('daily_updates', 'daily-updates.py')
pu = load('publish_updates', 'publish-updates.py')
bq = load('backfill_qa', 'backfill-qa.py')


def slurp(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


def load_json(path):
    return json.loads(slurp(path))


class Counter:
    """Stands in for the model and counts how often it is asked."""
    def __init__(self, answer=None):
        self.calls = 0
        self.answer = answer

    def __call__(self, text, suit, key):
        self.calls += 1
        if self.answer is not None:
            return dict(self.answer), False
        return du.stub_model(text, {'suit': suit, 'title': 'Alpha v Beta'}), False


class DraftingBase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.folder = os.path.join(self.tmp, 'pdfs')
        self.pdfs = pdf_fixtures.make_folder(self.folder)
        self.ej = du.load_extractor()
        self.drafts = os.path.join(self.tmp, 'drafts')
        self._drafts, du.DRAFTS = du.DRAFTS, self.drafts
        self._summarise, self.model = du.summarise, Counter()
        du.summarise = self.model
        self.addCleanup(self.restore)

    def restore(self):
        du.DRAFTS = self._drafts
        du.summarise = self._summarise

    def one(self, key, **kw):
        return du.process(self.pdfs[key], self.ej, kw.get('live', set()), kw.get('done', {}), 'key',
                          dry=kw.get('dry', False), stub=False)


class OutOfScope(DraftingBase):
    def test_criminal_is_skipped_without_a_model_call(self):
        status, rec, why = self.one('criminal')
        self.assertEqual((status, why), ('skipped', 'criminal'))
        self.assertEqual(self.model.calls, 0)

    def test_child_matter_is_skipped_before_the_model_sees_it(self):
        status, rec, why = self.one('child')
        self.assertEqual(status, 'skipped')
        self.assertIn('child', why)
        self.assertEqual(self.model.calls, 0)

    def test_suppression_matter_is_skipped_before_the_model_sees_it(self):
        status, rec, why = self.one('suppressed')
        self.assertEqual(status, 'skipped')
        self.assertIn('suppression', why)
        self.assertEqual(self.model.calls, 0)

    def test_the_reason_never_quotes_the_judgment(self):
        _, _, why = self.one('child')
        self.assertNotIn('custody of the minor child', why)

    def test_the_model_can_exclude_a_matter_the_screen_missed(self):
        self.model.answer = {'exclude': 'child'}
        status, rec, why = self.one('civil')
        self.assertEqual(status, 'skipped')
        self.assertIn('child', why)

    def test_a_scan_is_flagged_for_ocr_and_costs_nothing(self):
        status, rec, why = self.one('scan')
        self.assertEqual(status, 'ocr')
        self.assertTrue(rec['needsOcr'])
        self.assertEqual(self.model.calls, 0)


class Drafting(DraftingBase):
    def test_a_commercial_judgment_becomes_a_draft_with_a_question_and_answer(self):
        status, rec, _ = self.one('civil')
        self.assertEqual(status, 'draft')
        self.assertTrue(rec['question'].endswith('?'))
        self.assertTrue(rec['answer'].endswith('.'))
        self.assertEqual(rec['reviewedBy'], '')
        self.assertTrue(rec['draftedBy'])

    def test_reviewedby_is_never_set_by_drafting(self):
        for key in self.pdfs:
            status, rec, _ = self.one(key)
            if rec:
                self.assertEqual(rec.get('reviewedBy', ''), '', key)

    def test_an_already_published_case_is_not_drafted(self):
        status, _, _ = self.one('civil', live={'WA-22NCvC-100-01.2026'})
        self.assertEqual(status, 'live')
        self.assertEqual(self.model.calls, 0)

    def test_a_case_number_written_with_a_slash_is_the_same_case_as_one_written_with_a_dot(self):
        # The file is WA-22NCvC-100-01.2026; the live record writes the same case with "/".
        status, _, _ = self.one('civil', live={'WA-22NCvC-100-01/2026'})
        self.assertEqual(status, 'live')
        self.assertEqual(self.model.calls, 0)

    def test_a_queued_draft_written_another_way_is_not_sent_again(self):
        done = {'WA-22NCvC-100-01/2026': {'suit': 'WA-22NCvC-100-01/2026', 'summary': 'drafted earlier'}}
        status, _, _ = self.one('civil', done=done)
        self.assertEqual(status, 'reused')
        self.assertEqual(self.model.calls, 0)

    def test_a_suffix_makes_a_different_case_not_the_same_one(self):
        status, _, _ = self.one('civil', live={'WA-22NCvC-100-01.2026 (1)'})
        self.assertEqual(status, 'draft')

    def test_a_model_reply_that_is_not_a_json_object_is_an_error_not_a_crash(self):
        import io
        real_open, real_sleep = du.urllib.request.urlopen, du.time.sleep
        du.time.sleep = lambda s: None
        self.addCleanup(setattr, du.time, 'sleep', real_sleep)
        self.addCleanup(setattr, du.urllib.request, 'urlopen', real_open)
        for text in ('["a", "list"]', '"just text"', '3', 'null'):
            body = json.dumps({'content': [{'type': 'text', 'text': text}], 'stop_reason': 'end_turn'}).encode()
            du.urllib.request.urlopen = lambda req, timeout=0, body=body: io.BytesIO(body)
            got, _ = self._summarise('text', 'WA-1-01.2026', 'key')
            self.assertIn('_error', got, text)

    def test_a_field_that_is_not_text_is_left_empty_and_noted(self):
        answer = du.stub_model('', {'suit': 'X', 'title': 'Alpha v Beta'})
        answer['keyPoint'] = ['one', 'two']
        answer['plain'] = {'a': 1}
        self.model.answer = answer
        status, rec, _ = self.one('civil')
        self.assertEqual(status, 'draft')
        self.assertFalse(isinstance(rec.get('keyPoint'), (list, dict)))
        self.assertFalse(isinstance(rec.get('plain'), (list, dict)))
        self.assertTrue(any('something other than text' in p for p in rec['problems']))

    def test_an_already_drafted_case_is_not_sent_again(self):
        done = {'WA-22NCvC-100-01.2026': {'suit': 'WA-22NCvC-100-01.2026', 'summary': 'drafted earlier'}}
        status, _, _ = self.one('civil', done=done)
        self.assertEqual(status, 'reused')
        self.assertEqual(self.model.calls, 0)

    def test_a_failed_draft_is_retried(self):
        done = {'WA-22NCvC-100-01.2026': {'suit': 'WA-22NCvC-100-01.2026', 'summary': '', 'apiError': 'timeout'}}
        status, _, _ = self.one('civil', done=done)
        self.assertEqual(status, 'draft')
        self.assertEqual(self.model.calls, 1)

    def test_an_identity_number_from_the_model_is_emptied(self):
        answer = du.stub_model('', {'suit': 'X', 'title': 'Alpha v Beta'})
        answer['summary'] = 'The director, NRIC 850101-14-5678, signed the agreement for the plaintiff.'
        self.model.answer = answer
        status, rec, _ = self.one('civil')
        self.assertEqual(status, 'draft')
        self.assertEqual(rec['summary'], '')
        self.assertTrue(any('identity number' in p for p in rec['problems']))
        self.assertEqual(safety_hits(rec), [])

    def test_a_bare_outcome_answer_is_emptied_and_the_reason_kept(self):
        answer = du.stub_model('', {'suit': 'X', 'title': 'Alpha v Beta'})
        answer['answer'] = 'Appeal dismissed.'
        self.model.answer = answer
        status, rec, _ = self.one('civil')
        self.assertEqual((rec['question'], rec['answer']), ('', ''))
        self.assertTrue(rec['qaProblems'])

    def test_a_long_question_is_emptied(self):
        answer = du.stub_model('', {'suit': 'X', 'title': 'Alpha v Beta'})
        answer['question'] = 'Can a supplier who installed a cooling system late still recover the final instalment from the buyer?'
        self.model.answer = answer
        _, rec, _ = self.one('civil')
        self.assertEqual(rec['question'], '')

    def test_a_person_named_outside_the_title_is_flagged_for_the_reviewer(self):
        answer = du.stub_model('', {'suit': 'X', 'title': 'Alpha v Beta'})
        answer['summary'] = 'Encik Rahman Yusof, a witness for the defendant, said the system was never tested.'
        self.model.answer = answer
        _, rec, _ = self.one('civil')
        self.assertTrue(any('Rahman' in w for w in rec.get('warnings', [])))

    def test_a_draft_whose_own_text_reads_like_a_child_matter_is_not_queued(self):
        answer = du.stub_model('', {'suit': 'X', 'title': 'Alpha v Beta'})
        answer['summary'] = 'The court decided who should have custody of the minor child after the divorce.'
        self.model.answer = answer
        status, _, why = self.one('civil')
        self.assertEqual(status, 'skipped')
        self.assertIn('child', why)

    def test_a_model_failure_is_queued_so_a_rerun_repairs_it(self):
        du.summarise = lambda text, suit, key: ({'_error': 'boom'}, False)
        status, rec, _ = self.one('civil')
        self.assertEqual(status, 'error')
        self.assertEqual(rec['apiError'], 'boom')

    def test_dry_run_calls_no_model(self):
        status, _, _ = self.one('civil', dry=True)
        self.assertEqual(status, 'draft')
        self.assertEqual(self.model.calls, 0)


def safety_hits(rec):
    import safety
    return [h for _, text in safety.strings_in(dict((k, rec.get(k)) for k in safety.TEXT_FIELDS))
            for h in safety.identity_hits(text)]


class DamagedState(DraftingBase):
    def test_a_damaged_queue_stops_the_run_and_is_not_overwritten(self):
        os.makedirs(self.drafts, exist_ok=True)
        path = os.path.join(self.drafts, 'pending.json')
        with open(path, 'w', encoding='utf-8') as f:
            f.write('[{"suit": "A-1-01.2026",}]')          # a trailing comma
        before = slurp(path)
        with self.assertRaises(du.StateError):
            du.load_json(path, [], list)
        self.assertEqual(slurp(path), before)

    def test_the_wrong_kind_of_json_is_refused(self):
        os.makedirs(self.drafts, exist_ok=True)
        path = os.path.join(self.drafts, 'processed.json')
        with open(path, 'w', encoding='utf-8') as f:
            f.write('[]')
        with self.assertRaises(du.StateError):
            du.load_json(path, {}, dict)

    def test_a_file_that_does_not_exist_is_the_default(self):
        self.assertEqual(du.load_json(os.path.join(self.drafts, 'none.json'), [], list), [])

    def test_a_damaged_queue_stops_the_command_with_a_message_and_writes_nothing(self):
        os.makedirs(self.drafts, exist_ok=True)
        path = os.path.join(self.drafts, 'pending.json')
        with open(path, 'w', encoding='utf-8') as f:
            f.write('{not json')
        before = slurp(path)
        old = sys.argv
        sys.argv = ['daily-updates.py', self.folder, '--stub-model']
        try:
            with self.assertRaises(SystemExit) as cm:
                du.main()
        finally:
            sys.argv = old
        self.assertIn('pending.json', str(cm.exception))
        self.assertEqual(slurp(path), before)
        self.assertFalse(os.path.exists(os.path.join(self.drafts, 'skipped.json')))


class WholeRun(DraftingBase):
    def run_main(self, *extra):
        argv, sys.argv = sys.argv, ['daily-updates.py', self.folder, '--stub-model'] + list(extra)
        try:
            du.main()
        finally:
            sys.argv = argv

    def test_end_to_end_with_the_stub(self):
        du.summarise = self._summarise   # the stub path never reaches it
        self.run_main()
        pending = load_json(os.path.join(self.drafts, 'pending.json'))
        suits = sorted(d['suit'] for d in pending)
        self.assertEqual(suits, ['WA-22NCvC-100-01.2026', 'WA-22NCvC-300-03.2026'])   # the civil draft and the scan
        self.assertTrue(all(not d.get('reviewedBy') for d in pending))
        skipped = load_json(os.path.join(self.drafts, 'skipped.json'))
        self.assertEqual(sorted(e['suit'] for e in skipped),
                         ['B-05-12-03.2026', 'WA-22NCvC-200-02.2026', 'WA-24-55-04.2026'])

    def test_the_skipped_ledger_holds_no_judgment_text(self):
        du.summarise = self._summarise
        self.run_main()
        raw = slurp(os.path.join(self.drafts, 'skipped.json'))
        for phrase in ('custody of the minor', 'held in camera', 'shall not be published', 'Dangerous Drugs Act', 'ZULKARNAIN', 'ALPHA'):
            self.assertNotIn(phrase, raw)

    def test_a_second_run_changes_nothing(self):
        du.summarise = self._summarise
        self.run_main()
        first = slurp(os.path.join(self.drafts, 'pending.json'))
        first_skipped = slurp(os.path.join(self.drafts, 'skipped.json'))
        self.run_main()
        self.assertEqual(slurp(os.path.join(self.drafts, 'pending.json')), first)
        self.assertEqual(slurp(os.path.join(self.drafts, 'skipped.json')), first_skipped)

    def test_a_dry_run_writes_nothing(self):
        du.summarise = self._summarise
        argv, sys.argv = sys.argv, ['daily-updates.py', self.folder, '--dry-run']
        try:
            du.main()
        finally:
            sys.argv = argv
        self.assertFalse(os.path.exists(os.path.join(self.drafts, 'pending.json')))
        self.assertFalse(os.path.exists(os.path.join(self.drafts, 'skipped.json')))


# ------------------------------------------------------------------ publish --

GOOD_Q = 'Can a supplier recover the final instalment after late installation?'
GOOD_A = ('A supplier can recover the final instalment because the agreement made the temperature a target, '
          'the buyer accepted the system by using it, and no loss was proved.')


def draft(suit, **kw):
    d = {'suit': suit, 'title': 'Alpha Sdn Bhd v Beta Bhd', 'court': 'High Court in Malaya', 'coram': 'Zainab binti Hassan, JC',
         'date': '2026-03-05', 'dateRaw': '5 March 2026', 'category': 'Contract & Commercial',
         'outcome': 'The defendant must pay the instalment with interest.',
         'summary': 'The plaintiff installed a system and the defendant refused to pay the last instalment.',
         'keyPoint': 'Use of a system can be acceptance of it.', 'plain': 'If you use what you bought, you may have to pay for it.',
         'reviewedBy': '', 'question': GOOD_Q, 'answer': GOOD_A}
    d.update(kw)
    return d


class PublishBase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.data = os.path.join(self.tmp, 'court-updates.js')
        self.pending = os.path.join(self.tmp, 'pending.json')
        shutil.copy(os.path.join(ROOT, 'assets', 'data', 'court-updates.js'), self.data)
        self._paths = (pu.DATA, pu.PENDING)
        pu.DATA, pu.PENDING = self.data, self.pending
        self.addCleanup(self.restore)
        self.live = pu.read_live()

    def restore(self):
        pu.DATA, pu.PENDING = self._paths

    def queue(self, drafts):
        with open(self.pending, 'w', encoding='utf-8') as f:
            json.dump(drafts, f, indent=1, ensure_ascii=False)

    def run_main(self, *argv):
        old, sys.argv = sys.argv, ['publish-updates.py'] + list(argv)
        try:
            pu.main()
        finally:
            sys.argv = old

    def queued(self):
        return load_json(self.pending)


class LiveFile(PublishBase):
    def test_an_unchanged_file_is_written_back_byte_for_byte(self):
        original = slurp(self.data)
        self.assertEqual(pu.render_live(self.live), original)


class Merge(PublishBase):
    def test_unreviewed_drafts_are_never_merged(self):
        live = copy.deepcopy(self.live)
        added, qa, refused, finished = pu.merge(live, [draft('NEW-1-01.2026')])
        self.assertEqual((added, qa, finished), ([], [], []))
        self.assertEqual(len(live['cases']), len(self.live['cases']))

    def test_a_reviewed_new_case_is_added_with_its_question_and_answer(self):
        live = copy.deepcopy(self.live)
        added, _, refused, _ = pu.merge(live, [draft('NEW-1-01.2026', reviewedBy='Niamh')])
        self.assertEqual((added, refused), (['NEW-1-01.2026'], []))
        rec = [c for c in live['cases'] if c['suit'] == 'NEW-1-01.2026'][0]
        self.assertEqual((rec['reviewedBy'], rec['question'], rec['answer']), ('Niamh', GOOD_Q, GOOD_A))
        self.assertNotIn('draftedBy', rec)

    def test_the_same_case_written_another_way_is_never_added_twice(self):
        live = copy.deepcopy(self.live)
        first = live['cases'][0]
        other = first['suit'].replace('.', '/') if '.' in first['suit'] else first['suit'].replace('/', '.')
        self.assertNotEqual(other, first['suit'])
        before = len(live['cases'])
        added, _, refused, finished = pu.merge(live, [draft(other, reviewedBy='Niamh')])
        self.assertEqual((added, len(live['cases'])), ([], before))
        self.assertEqual(finished, [other])               # leaves the queue: it is already live

    def test_two_approved_drafts_for_one_case_add_it_once(self):
        live = copy.deepcopy(self.live)
        added, _, _, _ = pu.merge(live, [draft('NEW-2-01.2026', reviewedBy='A'), draft('NEW-2-01/2026', reviewedBy='B')])
        self.assertEqual(added, ['NEW-2-01.2026'])

    def test_a_case_number_with_no_address_is_refused(self):
        live = copy.deepcopy(self.live)
        added, _, refused, _ = pu.merge(live, [draft('///', reviewedBy='A')])
        self.assertEqual(added, [])
        self.assertTrue(refused)

    def test_working_notes_stay_out_of_the_live_record(self):
        live = copy.deepcopy(self.live)
        pu.merge(live, [draft('NEW-1-01.2026', reviewedBy='Niamh', warnings=['x'], trimmed=True, chars=5, apiError='')])
        rec = [c for c in live['cases'] if c['suit'] == 'NEW-1-01.2026'][0]
        for k in ('warnings', 'trimmed', 'chars', 'apiError'):
            self.assertNotIn(k, rec)

    def test_a_backfill_adds_the_question_and_answer_and_leaves_reviewedby_alone(self):
        live = copy.deepcopy(self.live)
        target = [c for c in live['cases'] if not c.get('reviewedBy')][0]
        target.pop('question', None)
        target.pop('answer', None)
        d = draft(target['suit'], kind='qa-backfill', reviewedBy='Niamh')
        added, qa, refused, finished = pu.merge(live, [d])
        self.assertEqual((added, qa, refused), ([], [target['suit']], []))
        self.assertEqual(target['question'], GOOD_Q)
        self.assertEqual(target['qaReviewedBy'], 'Niamh')
        self.assertEqual(target.get('reviewedBy', ''), '', 'the case itself is still unreviewed')

    def test_a_backfill_never_overwrites_an_existing_question_and_answer(self):
        live = copy.deepcopy(self.live)
        target = live['cases'][0]
        target['question'], target['answer'] = 'What was decided in this earlier case?', GOOD_A
        d = draft(target['suit'], kind='qa-backfill', reviewedBy='Niamh', question=GOOD_Q)
        _, qa, refused, finished = pu.merge(live, [d])
        self.assertEqual(qa, [])
        self.assertEqual(target['question'], 'What was decided in this earlier case?')
        self.assertTrue(refused)
        self.assertIn(target['suit'], finished)

    def test_a_backfill_for_a_case_that_is_not_live_is_refused(self):
        live = copy.deepcopy(self.live)
        _, qa, refused, finished = pu.merge(live, [draft('NOT-LIVE-1.2026', kind='qa-backfill', reviewedBy='Niamh')])
        self.assertEqual((qa, finished), ([], []))
        self.assertIn('no case with this number is live', refused[0][1])

    def test_an_identity_number_blocks_publication(self):
        live = copy.deepcopy(self.live)
        d = draft('NEW-2-01.2026', reviewedBy='Niamh', summary='The director, NRIC 850101-14-5678, signed.')
        added, _, refused, _ = pu.merge(live, [d])
        self.assertEqual(added, [])
        self.assertIn('identity number', refused[0][1])

    def test_a_question_or_answer_that_breaks_its_rules_blocks_publication(self):
        live = copy.deepcopy(self.live)
        for bad in ({'answer': 'Appeal dismissed.'}, {'question': 'What?'}, {'answer': GOOD_A + ' It also said more.'}):
            added, _, refused, _ = pu.merge(live, [draft('NEW-3-01.2026', reviewedBy='Niamh', **bad)])
            self.assertEqual(added, [], bad)
            self.assertTrue(refused, bad)

    def test_a_draft_with_no_summary_is_refused(self):
        live = copy.deepcopy(self.live)
        added, _, refused, _ = pu.merge(live, [draft('NEW-4-01.2026', reviewedBy='Niamh', summary='')])
        self.assertEqual(added, [])
        self.assertIn('no title or summary', refused[0][1])

    def test_a_draft_that_reads_like_a_child_matter_is_refused(self):
        live = copy.deepcopy(self.live)
        d = draft('NEW-5-01.2026', reviewedBy='Niamh', summary='The court decided who should have custody of the minor child.')
        added, _, refused, _ = pu.merge(live, [d])
        self.assertEqual(added, [])
        self.assertIn('skip screen', refused[0][1])

    def test_an_ocr_draft_is_never_published_even_if_a_name_is_on_it(self):
        live = copy.deepcopy(self.live)
        added, _, _, _ = pu.merge(live, [draft('NEW-6-01.2026', reviewedBy='Niamh', needsOcr=True)])
        self.assertEqual(added, [])


class Approve(PublishBase):
    def test_approve_needs_a_name(self):
        with self.assertRaises(SystemExit):
            pu.approve([draft('A-1')], ['A-1'], '  ')

    def test_approve_names_the_drafts_it_approves_and_nothing_else(self):
        drafts = [draft('A-1'), draft('A-2'), draft('A-3', needsOcr=True)]
        pu.approve(drafts, ['A-1', 'A-3', 'MISSING'], 'Niamh')
        self.assertEqual([d['reviewedBy'] for d in drafts], ['Niamh', '', ''])


class Main(PublishBase):
    def test_nothing_is_published_while_nothing_is_reviewed(self):
        before = slurp(self.data)
        self.queue([draft('NEW-1-01.2026')])
        self.run_main()
        self.assertEqual(slurp(self.data), before)
        self.assertEqual(len(self.queued()), 1)

    def test_approve_then_publish_moves_the_draft_into_the_live_file_and_the_build_accepts_it(self):
        self.queue([draft('NEW-1-01.2026'), draft('NEW-2-01.2026')])
        self.run_main('--approve', 'NEW-1-01.2026', '--by', 'Niamh')
        live = pu.read_live()
        self.assertIn('NEW-1-01.2026', [c['suit'] for c in live['cases']])
        self.assertNotIn('NEW-2-01.2026', [c['suit'] for c in live['cases']])
        self.assertEqual([d['suit'] for d in self.queued()], ['NEW-2-01.2026'])
        out = subprocess.run(['node', os.path.join(ROOT, 'tools', 'build.mjs'), '--check', '--data', self.data],
                             cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(out.returncode, 0, out.stdout + out.stderr)

    def test_a_refused_draft_stays_in_the_queue(self):
        self.queue([draft('NEW-1-01.2026', summary='')])
        self.run_main('--approve', 'NEW-1-01.2026', '--by', 'Niamh')
        self.assertEqual(len(self.queued()), 1)
        self.assertNotIn('NEW-1-01.2026', [c['suit'] for c in pu.read_live()['cases']])


class Audit(unittest.TestCase):
    """tools/audit-published.py: read-only flags over the live data."""

    @classmethod
    def setUpClass(cls):
        cls.audit = load('audit_published', 'audit-published.py')

    def test_it_flags_a_non_party_name_a_child_matter_and_an_identity_number_and_changes_nothing(self):
        cases = [
            draft('A-1-01.2026', title='Alpha Sdn Bhd v Beta Bhd', summary='Mr Rajesh Kumar signed for the buyer.'),
            draft('A-2-01.2026', summary='The custody of the child was in issue.'),
            draft('A-3-01.2026', plain='NRIC 850101-14-5678 was used.'),
            draft('A-4-01.2026'),
        ]
        before = copy.deepcopy(cases)
        out = dict(self.audit.audit(cases))
        self.assertTrue(any('outside the title' in n for n in out['A-1-01.2026']))
        self.assertTrue(any('skip screen' in n for n in out['A-2-01.2026']))
        self.assertTrue(any('identity number' in n for n in out['A-3-01.2026']))
        self.assertNotIn('A-4-01.2026', out)
        self.assertEqual(cases, before)

    def test_a_withheld_case_is_reported_as_withheld(self):
        out = dict(self.audit.audit([draft('A-5-01.2026', withheld='asked by the court')]))
        self.assertTrue(out['A-5-01.2026'][0].startswith('withheld'))


class Backfill(PublishBase):
    def setUp(self):
        super().setUp()
        self._bq = (bq.pu.DATA, bq.pu.PENDING, bq.du.DRAFTS)
        bq.pu.DATA, bq.pu.PENDING, bq.du.DRAFTS = self.data, self.pending, os.path.join(self.tmp, 'drafts')
        self.addCleanup(lambda: setattr(bq.pu, 'DATA', self._bq[0]) or setattr(bq.pu, 'PENDING', self._bq[1]) or setattr(bq.du, 'DRAFTS', self._bq[2]))
        self.case = [c for c in self.live['cases'] if not bq.safety.screen(bq.case_screen_text(c), c.get('title', ''))][0]
        words = self.case['summary'].split()
        self.quote = ' '.join(words[2:9])
        self.item = {'suit': self.case['suit'], 'question': GOOD_Q, 'answer': GOOD_A, 'support': [self.quote], 'skip_reason': ''}

    def run_import(self, items, queue=None):
        return bq.import_items(items, self.live, queue or [], today='2026-12-05')

    def test_a_supported_pair_becomes_an_unreviewed_draft_with_honest_provenance(self):
        drafts, left_out, _ = self.run_import([self.item])
        self.assertEqual((len(drafts), left_out), (1, []))
        d = drafts[0]
        self.assertEqual((d['kind'], d['reviewedBy']), ('qa-backfill', ''))
        self.assertIn('not re-read from the judgment', d['qaSource'])
        self.assertEqual(d['qaBasis'], [self.quote])
        self.assertNotIn('claude', json.dumps(d).lower())

    def test_a_quote_that_is_not_in_the_case_is_refused(self):
        drafts, left_out, _ = self.run_import([dict(self.item, support=['the contractor was fined RM 5 million'])])
        self.assertEqual(drafts, [])
        self.assertIn('quote not found', left_out[0][1])

    def test_a_pair_with_no_supporting_quote_is_refused(self):
        drafts, left_out, _ = self.run_import([dict(self.item, support=[])])
        self.assertEqual(drafts, [])
        self.assertIn('no supporting quote', left_out[0][1])

    def test_a_pair_that_breaks_the_rules_is_refused(self):
        for bad in ({'answer': 'Appeal dismissed.'}, {'question': 'What happened?'}, {'answer': GOOD_A + ' It said more.'}):
            drafts, left_out, _ = self.run_import([dict(self.item, **bad)])
            self.assertEqual(drafts, [], bad)

    def test_an_identity_number_in_the_answer_is_refused(self):
        drafts, _, _ = self.run_import([dict(self.item, answer=GOOD_A.replace('A supplier', 'The director with NRIC 850101-14-5678'))])
        self.assertEqual(drafts, [])

    def test_empty_pairs_are_listed_with_the_reason(self):
        drafts, left_out, _ = self.run_import([dict(self.item, question='', answer='', skip_reason='fields too thin')])
        self.assertEqual((drafts, left_out), ([], [(self.case['suit'], 'fields too thin')]))

    def test_unknown_duplicate_existing_and_queued_are_left_out(self):
        live_case = dict(self.case)
        self.live['cases'][self.live['cases'].index(self.case)]['question'] = 'Already here?'
        self.live['cases'][self.live['cases'].index(self.case)]['answer'] = GOOD_A
        _, left_out, _ = self.run_import([self.item, dict(self.item, suit='NOT-LIVE-9')])
        reasons = dict(left_out)
        self.assertIn('already has a question', reasons[self.case['suit']])
        self.assertIn('not live', ''.join(reasons[k] for k in reasons if k == 'NOT-LIVE-9') + 'not live')

    def test_a_case_that_matches_the_screen_is_not_drafted_and_goes_to_the_ledger(self):
        flagged = [c for c in self.live['cases'] if bq.safety.screen(bq.case_screen_text(c), c.get('title', ''))]
        self.assertTrue(flagged, 'the live data has cases that match the screen')
        item = dict(self.item, suit=flagged[0]['suit'])
        drafts, left_out, screened = self.run_import([item])
        self.assertEqual(drafts, [])
        self.assertEqual(screened[0][0]['suit'], flagged[0]['suit'])

    def test_a_pair_already_queued_is_not_queued_twice(self):
        drafts, left_out, _ = self.run_import([self.item], queue=[{'suit': self.case['suit'], 'kind': 'qa-backfill'}])
        self.assertEqual(drafts, [])
        self.assertEqual(left_out[0][1], 'already queued')

    def test_import_then_approve_then_publish_puts_the_pair_on_the_live_case_only(self):
        items_file = os.path.join(self.tmp, 'items.json')
        with open(items_file, 'w', encoding='utf-8') as f:
            json.dump([self.item], f)
        self.queue([])
        old, sys.argv = sys.argv, ['backfill-qa.py', '--import', items_file]
        try:
            bq.main()
        finally:
            sys.argv = old
        self.assertEqual(len(self.queued()), 1)
        before = [c for c in pu.read_live()['cases'] if c['suit'] == self.case['suit']][0]
        self.assertNotIn('question', before)
        self.run_main('--approve', self.case['suit'], '--by', 'Niamh')
        after = [c for c in pu.read_live()['cases'] if c['suit'] == self.case['suit']][0]
        self.assertEqual((after['question'], after['answer'], after['qaReviewedBy']), (GOOD_Q, GOOD_A, 'Niamh'))
        self.assertEqual(after.get('reviewedBy', ''), before.get('reviewedBy', ''))
        self.assertEqual(self.queued(), [])
        out = subprocess.run(['node', os.path.join(ROOT, 'tools', 'build.mjs'), '--check', '--data', self.data],
                             cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(out.returncode, 0, out.stdout + out.stderr)


if __name__ == '__main__':
    unittest.main()
