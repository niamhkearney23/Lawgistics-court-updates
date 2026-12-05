"""Tests for tools/safety.py. Run: python3 -m unittest discover -s tests -p "test_*.py" """
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'tools'))
import safety  # noqa: E402


class QaFixtures(unittest.TestCase):
    """The same fixtures tests/case-lib.test.mjs runs: the two languages must agree."""

    def test_shared_fixtures(self):
        with open(os.path.join(HERE, 'fixtures', 'qa-cases.json'), encoding='utf-8') as f:
            cases = json.load(f)
        for c in cases:
            problems = safety.validate_qa(c['question'], c['answer'])
            if c['ok']:
                self.assertEqual(problems, [], c['why'])
            else:
                self.assertTrue(problems, c['why'] + ': expected a problem')
                self.assertIn(c['contains'].lower(), ' | '.join(problems).lower(), c['why'])


class Identity(unittest.TestCase):
    def test_finds_identity_numbers(self):
        for text in ('NRIC 850101-14-5678', 'I/C 850101145678', 'MyKad: 850101-14-5678', 'Passport No. A12345678'):
            self.assertTrue(safety.identity_hits(text), text)

    def test_finds_the_other_ways_a_number_is_written(self):
        for text in ('NRIC 850101 14 5678', 'NRIC 850101.14.5678', 'NRIC no 850101-14-5678',
                     'NRIC was 850101-14-5678', 'his KP 850101-14-5678', 'Kad Pengenalan No. 850101-14-5678',
                     'No. Pengenalan 850101145678', 'the identity card number 850101-14-5678',
                     'Passport No. is A12345678', 'Pasport A12345678', 'passport (No.) H 1234 5678', 'passport number: A 12345678',
                     '850101/14/5678', '850101 14 5678'):
            self.assertTrue(safety.identity_hits(text), text)

    def test_leaves_case_numbers_dates_and_money_alone(self):
        self.assertEqual(safety.identity_hits('Case WA-22NCvC-456-07.2025 on 12/03/2026 for RM 1,234,567.89'), [])

    def test_leaves_more_ordinary_numbers_alone(self):
        for text in ('Civil Appeal No. B-02(NCvC)(A)-1344-08.2024', 'by 31.12.2025 at 2.30pm', 'invoice 20250101 for RM 100,000.00',
                     'Act 750 and Rules 12 of 2012', 'section 18(1) and para 22 of the agreement', 'a loan of 150 000 over 60 months',
                     'the IC Design case No. 12 of 2019', 'passport holders may apply'):
            self.assertEqual(safety.identity_hits(text), [], text)


class Screen(unittest.TestCase):
    def test_skips_children_and_suppression(self):
        self.assertIn('child', safety.screen('The custody of the child was in issue.'))
        self.assertIn('child', safety.screen('A petition under the Child Act 2001.'))
        self.assertIn('child', safety.screen('Permohonan hak penjagaan anak.'))
        self.assertIn('suppression', safety.screen('The court made an anonymised order.'))
        self.assertIn('suppression', safety.screen('The hearing was held in camera.'))
        self.assertIn('suppression', safety.screen('The identity of the complainant shall not be published.'))
        self.assertIn('suppression', safety.screen('', title='A v B'))

    def test_skips_the_other_ways_a_child_matter_is_written(self):
        for text in ('Dua orang anak-anak berumur lima tahun.', 'Permohonan untuk anak angkat.', 'Pihak di bawah umur diwakili oleh sahabat berwakil.',
                     'The minors were represented by their next friend.', 'a litigation guardian was appointed',
                     'Perkara juvana di Mahkamah.', 'seorang remaja', 'kanak kanak itu', 'dibawah umur',
                     'his minor son attended', 'the minor daughter of the deceased', 'a girl aged 12 at the time',
                     'a 15-year-old employee', 'berumur 16 tahun', 'a guardian ad litem'):
            self.assertIn('child', safety.screen(text), text)

    def test_skips_the_other_ways_a_suppression_order_is_written(self):
        for text in ('The names have been anonymised.', 'anonymisation of the parties', 'Nama samaran digunakan.',
                     'The plaintiff must not be identified.', 'the court restricted the publication of the name of the witness',
                     'Perintah supaya nama tidak boleh dilaporkan.', 'details should not be published', 'reporting is restricted'):
            self.assertIn('suppression', safety.screen(text), text)

    def test_skips_a_title_made_of_initials(self):
        for title in ('AB v CD', 'A.B. v C.D.', 'A v B', 'AB & Anor v CD', 'XYZ v ABC & Ors'):
            self.assertIn('suppression', safety.screen('plain text', title), title)
        for title in ('Alpha Sdn Bhd v Beta Bhd', 'Dato\' Ahmad bin Ali v Syarikat Maju Sdn Bhd', 'Tan Wee Ming v Lim Hock Seng'):
            self.assertNotIn('suppression', safety.screen('plain text', title), title)

    def test_does_not_skip_ordinary_commercial_text_that_uses_nearby_words(self):
        for text in ('The debt was aged 90 days at the date of the notice.', 'receivables aged 12 months',
                     'Anak syarikat the defendant is a subsidiary.', 'the minor error in the invoice',
                     'a minor shareholder', 'an announcement was published in the gazette',
                     'the report shall be published by the registrar after the hearing date'):
            found = safety.screen(text)
            self.assertNotIn('child', found, text)

    def test_does_not_skip_ordinary_commercial_text(self):
        text = ('The High Court dismissed the winding-up petition. A minor procedural lapse by the company did not matter. '
                'The childcare costs claimed were not proven as special damages.')
        self.assertEqual(safety.screen(text, title='Acme Sdn Bhd v Beta Bhd'), {})

    def test_reports_ids_not_the_judgment_text(self):
        found = safety.screen('The custody of the minor child.')
        self.assertTrue(all(isinstance(i, str) and ' ' not in i for ids in found.values() for i in ids))


class Names(unittest.TestCase):
    def test_flags_a_name_outside_the_title_and_the_judge(self):
        flagged = safety.possible_non_party_names('Encik Ahmad bin Ali gave evidence for Acme.', 'Acme Sdn Bhd v Beta Bhd', 'Noradura binti Hamzah, Judicial Commissioner')
        self.assertTrue(any('Ahmad' in f for f in flagged))
        flagged = safety.possible_non_party_names('Noradura binti Hamzah decided that the claim fails.', 'Acme Sdn Bhd v Beta Bhd', 'Noradura binti Hamzah, Judicial Commissioner')
        self.assertTrue(any('judge' in f for f in flagged))

    def test_a_party_named_in_the_title_is_fine(self):
        self.assertEqual(safety.possible_non_party_names("Dato' Dr Ghazali bin Ismail sued.", "Dato' Dr Ghazali bin Ismail v Beta Bhd", ''), [])


class Drafts(unittest.TestCase):
    GOOD = {'title': 'Acme Sdn Bhd v Beta Bhd', 'coram': 'Noradura binti Hamzah, Judicial Commissioner', 'outcome': 'The claim was allowed.',
            'summary': 'A supplier sued for unpaid invoices.', 'keyPoint': 'Keep proof of delivery.', 'plain': 'A supplier was paid.',
            'question': 'Can a supplier recover unpaid invoices without a signed contract?',
            'answer': 'A supplier recovered its unpaid invoices because the delivery notes and the buyer’s own payments showed that a contract existed even though nobody signed it.'}

    def test_a_good_draft_is_clean(self):
        r = safety.check_draft(self.GOOD)
        self.assertEqual(r['errors'], [])
        self.assertEqual(r['warnings'], [])

    def test_an_identity_number_is_an_error(self):
        r = safety.check_draft(dict(self.GOOD, summary='The director, NRIC 850101-14-5678, signed.'))
        self.assertTrue(any('identity number' in e for e in r['errors']))

    def test_a_bad_answer_is_scrubbed_and_the_problem_kept(self):
        rec = dict(self.GOOD, answer='Appeal dismissed.')
        problems = safety.scrub_qa(rec)
        self.assertTrue(problems)
        self.assertEqual((rec['question'], rec['answer']), ('', ''))
        self.assertTrue(rec['qaProblems'])


if __name__ == '__main__':
    unittest.main()
