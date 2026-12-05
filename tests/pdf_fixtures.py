"""
Synthetic judgment PDFs for the tests of the drafting tools.

They are invented: made-up companies, made-up case numbers, made-up reasoning.
No real judgment, party or person is in them. They have just enough of a Malaysian
judgment's header (court, case number, parties with role markers, date, coram)
for tools/extract-judgments.py to read, and a body the screens can be run on.
"""
import os
import textwrap

import fitz  # PyMuPDF

COMMERCIAL_BODY = (
    "The plaintiff supplied and installed a cooling system at the defendant's factory under a written "
    "agreement. The defendant paid the deposit but refused the final instalment, saying the system did "
    "not reach the temperature the agreement promised. The court found that the agreement set the "
    "temperature as a target and not as a condition of payment, that the plaintiff had completed the "
    "installation on the agreed date, and that the defendant had accepted the system by running its "
    "factory on it for eight months without complaint. The court therefore held the defendant liable for "
    "the unpaid instalment with interest, and dismissed the counterclaim for want of any proof of loss. "
) * 6


def make_judgment(path, suit, plaintiff='ALPHA ENGINEERING SDN BHD', defendant='BETA FOODS BERHAD',
                  court='HIGH COURT IN MALAYA AT KUALA LUMPUR', date='05/03/2026',
                  coram='ZAINAB BINTI HASSAN, JC', body=COMMERCIAL_BODY, plaintiff_role='PLAINTIFF',
                  defendant_role='DEFENDANT', extra_header=''):
    """Write a small judgment PDF. `body` is the text after the header."""
    doc = fitz.open()
    lines = [
        'IN THE %s' % court,
        'CIVIL SUIT NO: %s' % suit,
        'BETWEEN',
        '%s          ...%s' % (plaintiff, plaintiff_role),
        'AND',
        '%s          ...%s' % (defendant, defendant_role),
        'GROUNDS OF JUDGMENT',
        'CORAM: %s' % coram,
        'Date of decision: %s' % date,
    ]
    if extra_header:
        lines.append(extra_header)
    lines.append('')
    for para in textwrap.wrap(body, 92):
        lines.append(para)
    page = doc.new_page()
    y = 50
    for line in lines:
        if y > 780:
            page = doc.new_page()
            y = 50
        page.insert_text((40, y), line, fontsize=9)
        y += 12
    doc.save(path)
    doc.close()
    return path


def make_scan(path, suit):
    """A page with no text layer at all, like a scanned judgment."""
    doc = fitz.open()
    doc.new_page()
    doc.save(path)
    doc.close()
    return path


def make_folder(folder):
    """A folder with one of each kind the job has to tell apart. Returns {name: path}."""
    os.makedirs(folder, exist_ok=True)
    made = {}
    made['civil'] = make_judgment(os.path.join(folder, 'WA-22NCvC-100-01.2026.pdf'), 'WA-22NCvC-100-01.2026')
    made['criminal'] = make_judgment(
        os.path.join(folder, 'B-05-12-03.2026.pdf'), 'B-05-12-03.2026',
        plaintiff='PENDAKWA RAYA', defendant='ZULKARNAIN BIN AHMAD', plaintiff_role='PERAYU',
        defendant_role='RESPONDEN', body='Appeal against sentence under the Dangerous Drugs Act. ' * 20)
    made['child'] = make_judgment(
        os.path.join(folder, 'WA-24-55-04.2026.pdf'), 'WA-24-55-04.2026',
        body=('The dispute concerns the custody of the minor child of the parties and where the child '
              'should live after the divorce. ') * 20)
    made['suppressed'] = make_judgment(
        os.path.join(folder, 'WA-22NCvC-200-02.2026.pdf'), 'WA-22NCvC-200-02.2026',
        body=('The court made an order that the identity of the witness shall not be published. '
              'The hearing was held in camera. ') * 20)
    made['scan'] = make_scan(os.path.join(folder, 'WA-22NCvC-300-03.2026.pdf'), 'WA-22NCvC-300-03.2026')
    return made
