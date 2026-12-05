#!/usr/bin/env python3
"""
Read a folder of Malaysian judgment PDFs and pull out the facts a Court Update
record needs, deterministically.

No AI in this step. It only records what the judgment itself states, so it
cannot invent a citation, a coram or a court. The plain-English summary is a
separate step, because that is the part that needs a model and then a lawyer.

Malaysian judgments arrive in English and in Bahasa Malaysia, frequently mixed
within one document, so every pattern here has to match both.

    python3 tools/extract-judgments.py "<folder of PDFs>"
    python3 tools/extract-judgments.py "<folder>" --json out.json
"""
import os
import re
import sys
import json
import datetime

try:
    import fitz  # PyMuPDF
except ImportError:
    sys.exit('PyMuPDF is required:  pip3 install pymupdf')

COURTS = [
    (r'FEDERAL COURT OF MALAYSIA|MAHKAMAH PERSEKUTUAN', 'Federal Court of Malaysia'),
    (r'COURT OF APPEAL OF MALAYSIA|MAHKAMAH RAYUAN', 'Court of Appeal of Malaysia'),
    (r'HIGH COURT (?:IN|OF) SABAH AND SARAWAK|MAHKAMAH TINGGI SABAH DAN SARAWAK',
     'High Court in Sabah and Sarawak'),
    (r'HIGH COURT (?:IN|OF) MALAYA|MAHKAMAH TINGGI MALAYA|MAHKAMAH TINGGI',
     'High Court in Malaya'),
    (r'SESSIONS COURT|MAHKAMAH SESYEN', 'Sessions Court'),
    (r'MAGISTRATE|MAHKAMAH MAJISTRET', 'Magistrates Court'),
]

# Party role markers, both languages.
ROLES = ('APPELLANT|RESPONDENT|PLAINTIFF|DEFENDANT|APPLICANT|PETITIONER|INTERVENER'
         '|PERAYU|RESPONDEN|PLAINTIF|DEFENDAN|PEMOHON|PEMPETISYEN|PENCELAH')

CATEGORIES = [
    (r'PENDAKWA RAYA|PUBLIC PROSECUTOR|JENAYAH|DANGEROUS DRUGS|PENAL CODE'
     r'|KANUN KESEKSAAN|\bcriminal appeal\b', 'Criminal'),
    (r'PENGGULUNGAN|winding[- ]up|insolven|bankrupt|KEBANKRAPAN', 'Bankruptcy & Insolvency'),
    (r'AKTA SYARIKAT|COMPANIES ACT|PEMEGANG SAHAM|shareholder|\bdirector\b', 'Company Law'),
    (r'\btanah\b|\bland\b|tenanc|strata|KAVEAT|caveat|PAJAKAN', 'Land & Property'),
    (r'KONTRAK|contract|PERJANJIAN|agreement', 'Contract & Commercial'),
    (r'SEMAKAN KEHAKIMAN|judicial review|civil procedure|striking out|PEMBATALAN',
     'Civil Procedure'),
]


def clean(s):
    s = (s or '').replace('’', "'").replace('‘', "'")
    return re.sub(r'\s+', ' ', s).strip(' :,.…')


def head_text(doc, n=4):
    return '\n'.join(doc[i].get_text() for i in range(min(n, doc.page_count)))


def find_court(head, flat):
    court = ''
    for pat, label in COURTS:
        if re.search(pat, head, re.I):
            court = label
            break
    if not court:
        return ''
    # "DI IPOH" or "at Kuala Lumpur"
    loc = re.search(r'(?:\bDI\s+|\bat\s+)([A-Z][A-Za-z ]{3,22}?)'
                    r'(?=\s*(?:,|\bDALAM\b|\bIN\b|\bNEGERI\b|$))', flat)
    if loc:
        place = clean(loc.group(1))
        if place and place.lower() not in court.lower():
            court += ' at ' + place
    return court


def find_parties(head):
    """
    A party line is the name, a run of spaces, then dots or an ellipsis and the
    role: "DARNESH A/L RAJENDRAN            ...PERAYU". Working line by line is
    far more reliable than one regex across the whole header, because the gap
    between name and marker varies wildly between registries.
    """
    names = []
    lines = head.split('\n')
    # Registries use either a run of full stops ("...PERAYU") or a single
    # ellipsis character ("…RESPONDEN"). One quantifier cannot cover both:
    # requiring two or more characters silently drops every ellipsis line,
    # which is how half the parties in a bilingual judgment go missing.
    role_re = re.compile(r'(?:\.{2,}|…+)\s*(' + ROLES + r')\s*$', re.I)
    for i, raw_line in enumerate(lines):
        line = raw_line.strip()
        m = role_re.search(line)
        if not m:
            continue
        # Slice the same string that was searched. Searching the stripped line
        # and slicing the unstripped one puts the cut in the wrong place
        # whenever a line has leading whitespace, which most of them do.
        nm = clean(line[:m.start()])
        j = i
        while not nm and j > 0:
            j -= 1
            nm = clean(lines[j])
        nm = re.sub(r'[\[(]\s*(No\.?\s*)?(K/P|Syarikat|NRIC)[^\])]*[\])]', '', nm, flags=re.I)
        nm = clean(nm)
        # A party may be known only by initials ("AB", "A.B."): keep short names that are initials.
        if (len(nm) > 2 or re.fullmatch(r'(?:[A-Z]\.?\s?){1,4}', nm)) and not re.fullmatch(r'(?i)(ANTARA|DAN|AND|BETWEEN)', nm):
            if nm.lower() not in (x.lower() for x in names):
                names.append(nm)
    return names


def find_coram(head):
    m = re.search(r'(?:CORAM|DI\s*HADAPAN)\s*:?\s*(.{0,300}?)'
                  r'(?:GROUNDS|JUDGMENT|JUDGEMENT|ALASAN|$)', head, re.S | re.I)
    zone = m.group(1) if m else head[:1200]
    judges = re.findall(r'([A-Z][A-Za-z .\'’/\-]{4,55}?)\s*,?\s*'
                        r'\b(JCA|FCJ|JC|J)\b', zone)
    out = []
    for name, rank in judges:
        entry = clean(name) + ', ' + rank
        if entry not in out:
            out.append(entry)
    return ', '.join(out[:5])


def extract(path):
    doc = fitz.open(path)
    head = head_text(doc)
    flat = re.sub(r'\s+', ' ', head)
    full = '\n'.join(doc[i].get_text() for i in range(doc.page_count))

    names = find_parties(head)

    iso = raw = ''
    d = re.search(r'\b(\d{2})/(\d{2})/(\d{4})\b', head)
    if d:
        iso = '%s-%s-%s' % (d.group(3), d.group(2), d.group(1))
        try:
            raw = datetime.date.fromisoformat(iso).strftime('%d %B %Y').lstrip('0')
        except ValueError:
            iso = ''

    cat = 'Civil Procedure'
    for pat, label in CATEGORIES:
        if re.search(pat, full[:12000], re.I):
            cat = label
            break

    return {
        'file': os.path.basename(path),
        'suit': os.path.splitext(os.path.basename(path))[0],
        'title': ' v '.join(names[:2]) if len(names) >= 2 else '',
        'parties': names[:4],
        'court': find_court(head, flat),
        'coram': find_coram(head),
        'date': iso,
        'dateRaw': raw,
        'category': cat,
        'pages': doc.page_count,
        'chars': len(full),
        # Needs a model, then a lawyer. Left empty deliberately.
        'outcome': '', 'summary': '', 'keyPoint': '', 'plain': '',
        'reviewedBy': '',
    }


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    folder = sys.argv[1]
    pdfs = sorted(f for f in os.listdir(folder) if f.lower().endswith('.pdf'))

    out = []
    for f in pdfs:
        try:
            out.append(extract(os.path.join(folder, f)))
        except Exception as e:
            print('  SKIPPED %s: %s' % (f, e), file=sys.stderr)

    if '--json' in sys.argv:
        dest = sys.argv[sys.argv.index('--json') + 1]
        json.dump(out, open(dest, 'w'), indent=1, ensure_ascii=False)
        print('  wrote %d records to %s' % (len(out), dest))
        return

    got = lambda k: sum(1 for r in out if r[k])
    n = len(out)
    print('  %d judgments read from %s' % (n, folder))
    for field in ('title', 'court', 'coram', 'date'):
        print('    %-8s %d/%d' % (field + ':', got(field), n))
    print()
    for r in out[:5]:
        print('    %s' % r['suit'])
        print('      %s' % (r['title'] or '(parties not parsed)'))
        print('      %s | %s | %s | %dpp' % (r['court'] or '(court not parsed)',
                                             r['dateRaw'] or '?', r['category'], r['pages']))


if __name__ == '__main__':
    main()
