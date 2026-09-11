/* ==========================================================================
   Lawgistics, document library
   Guided-question definitions and drafting logic for the document creator.
   Each entry: steps (question groups) + render(answers) -> document HTML.
   Drafted for Malaysian practice; generated documents carry a review notice.
   ========================================================================== */

(function (global) {
  'use strict';

  var esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  };

  function fmtDate(iso) {
    if (!iso) return '____________';
    var d = new Date(iso + 'T00:00:00');
    if (isNaN(d)) return esc(iso);
    var m = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
             'August', 'September', 'October', 'November', 'December'];
    return d.getDate() + ' ' + m[d.getMonth()] + ' ' + d.getFullYear();
  }

  function rm(n) {
    var v = Number(n);
    if (!isFinite(v) || v <= 0) return 'RM ____________';
    return 'RM ' + v.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function blank(v, fallback) {
    var s = String(v == null ? '' : v).trim();
    return s ? esc(s) : (fallback || '____________');
  }

  function paras(text) {
    return String(text || '').split('\n').filter(function (l) { return l.trim(); })
      .map(function (l) { return '<p>' + esc(l.trim()) + '</p>'; }).join('');
  }

  /* Shared renderer: numbered clauses + signature blocks. */
  function agreement(opts) {
    var html = '<div class="doc">';
    html += '<h1 class="doc__title">' + esc(opts.title) + '</h1>';
    if (opts.dated) html += '<p class="doc__dated">Dated ' + opts.dated + '</p>';

    html += '<div class="doc__parties"><h2>Parties</h2><ol>';
    opts.parties.forEach(function (p) { html += '<li>' + p + '</li>'; });
    html += '</ol></div>';

    if (opts.recitals && opts.recitals.length) {
      html += '<div class="doc__recitals"><h2>Background</h2>';
      opts.recitals.forEach(function (r) { html += '<p>' + r + '</p>'; });
      html += '</div>';
    }

    html += '<p class="doc__operative">The parties agree as follows:</p>';

    opts.clauses.forEach(function (c, i) {
      html += '<section class="doc__clause"><h2>' + (i + 1) + '. ' + esc(c.h) + '</h2>';
      c.body.forEach(function (b, j) {
        var num = '<span class="doc__num">' + (i + 1) + '.' + (j + 1) + '</span> ';
        // A body item is usually a plain sentence. Some clauses genuinely
        // need lettered sub-points, e.g. "the Receiving Party agrees to:
        // (a) ... (b) ... (c) ...", and flattening those into one paragraph
        // loses the structure a reader needs. { lead, items } renders that
        // shape properly; a plain string keeps behaving exactly as before.
        if (b && typeof b === 'object' && b.items) {
          html += '<p>' + num + b.lead + '</p><ol class="doc__sublist" type="a">';
          b.items.forEach(function (it) { html += '<li>' + it + '</li>'; });
          html += '</ol>';
        } else {
          html += '<p>' + num + b + '</p>';
        }
      });
      html += '</section>';
    });

    html += '<div class="doc__sigs"><h2>Signed by the parties</h2><div class="doc__sig-grid">';
    opts.signatures.forEach(function (s) {
      html += '<div class="doc__sig"><div class="doc__sig-line"></div>' +
        '<p><strong>' + s.name + '</strong><br>' + s.role + '<br>Date: ____________</p></div>';
    });
    html += '</div></div>';

    // Some agreements carry a schedule of particulars after the signatures,
    // e.g. the One-Time NDA's event details. Optional and backward-compatible:
    // templates that never pass `schedules` render exactly as before.
    (opts.schedules || []).forEach(function (sch, n) {
      html += '<section class="doc__schedule"><h2>Schedule ' + (n + 1) + (sch.title ? ', ' + esc(sch.title) : '') + '</h2>';
      html += '<table class="doc__table"><tbody>';
      sch.rows.forEach(function (r) {
        html += '<tr><th>' + esc(r[0]) + '</th><td>' + r[1] + '</td></tr>';
      });
      html += '</tbody></table></section>';
    });

    html += '<p class="doc__notice">Generated with Lawgistics. This template reflects common Malaysian practice but is not legal advice, have it reviewed before signing if the stakes are high.</p>';
    html += '</div>';
    return html;
  }

  /* ------------------------------------------------------------------- */

  global.LG_DOCS = {

    /* ==================================================== employment == */
    'employment-contract': {
      title: 'Employment Contract',
      description: 'A full-term employment contract aligned with the Employment Act 1955.',
      steps: [
        { title: 'The employer', fields: [
          { key: 'employerName', label: 'Company name', type: 'text', required: true, placeholder: 'e.g. Harbour Cafe Sdn Bhd' },
          { key: 'employerRegNo', label: 'Registration no. (SSM)', type: 'text', placeholder: '20230100xxxx' },
          { key: 'employerAddress', label: 'Registered address', type: 'textarea', required: true }
        ]},
        { title: 'The employee', fields: [
          { key: 'employeeName', label: 'Full name', type: 'text', required: true },
          { key: 'employeeNric', label: 'NRIC / passport no.', type: 'text', required: true },
          { key: 'employeeAddress', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'Role & term', fields: [
          { key: 'jobTitle', label: 'Job title', type: 'text', required: true, placeholder: 'e.g. Operations Manager' },
          { key: 'startDate', label: 'Start date', type: 'date', required: true },
          { key: 'probationMonths', label: 'Probation period', type: 'select', options: [['0', 'No probation'], ['3', '3 months'], ['6', '6 months']], value: '3' },
          { key: 'workLocation', label: 'Place of work', type: 'text', required: true, placeholder: 'e.g. Kuala Lumpur office' },
          { key: 'workingHours', label: 'Working hours', type: 'text', value: '9:00am to 6:00pm, Monday to Friday', help: 'The Employment Act caps normal hours at 45 per week.' }
        ]},
        { title: 'Pay & leave', fields: [
          { key: 'monthlySalary', label: 'Monthly salary (RM)', type: 'number', required: true },
          { key: 'annualLeave', label: 'Annual leave (days/year)', type: 'number', value: '14', help: 'Statutory minimum is 8-16 days depending on service length.' },
          { key: 'sickLeave', label: 'Paid sick leave (days/year)', type: 'number', value: '14' }
        ]},
        { title: 'Protections & notice', fields: [
          { key: 'nonSolicitMonths', label: 'Non-solicitation after leaving', type: 'select', options: [['0', 'None'], ['6', '6 months'], ['12', '12 months']], value: '6', help: 'Non-competes are generally void under s.28 Contracts Act 1950, non-solicitation is the enforceable alternative.' },
          { key: 'noticeWeeks', label: 'Notice period (either side)', type: 'select', options: [['4', '4 weeks'], ['8', '8 weeks'], ['12', '12 weeks']], value: '4' }
        ]}
      ],
      render: function (a) {
        var probation = Number(a.probationMonths) || 0;
        var nonSolicit = Number(a.nonSolicitMonths) || 0;
        var clauses = [
          { h: 'Appointment', body: [
            'The Company employs the Employee as <strong>' + blank(a.jobTitle) + '</strong>, and the Employee accepts the employment, on the terms of this Agreement.',
            'Employment commences on ' + fmtDate(a.startDate) + '.'
          ]},
          probation > 0 ? { h: 'Probation', body: [
            'The first ' + probation + ' months of employment are a probationary period. The Company may extend probation once, by written notice, for up to the same length again.',
            'During probation either party may terminate this Agreement on two (2) weeks’ written notice. Confirmation of employment will be communicated in writing.'
          ] } : null,
          { h: 'Duties', body: [
            'The Employee shall perform the duties reasonably assigned to the role, devote their working time and attention to the Company’s business, and comply with the Company’s lawful policies as amended from time to time.',
            'The Employee shall not, without the Company’s prior written consent, engage in any other employment or business that conflicts with the Company’s interests.'
          ]},
          { h: 'Place and hours of work', body: [
            'The Employee’s normal place of work is ' + blank(a.workLocation) + '. The Company may require reasonable travel in the course of duties.',
            'Normal working hours are ' + blank(a.workingHours) + ', subject always to the limits in the Employment Act 1955. Overtime, where applicable, is payable at statutory rates.'
          ]},
          { h: 'Remuneration', body: [
            'The Employee’s salary is ' + rm(a.monthlySalary) + ' per month, payable in arrears no later than the seventh day of the following month.',
            'The Company shall make, and may deduct, the statutory contributions and deductions required by law, including EPF, SOCSO, EIS, and monthly tax deduction (PCB).'
          ]},
          { h: 'Leave', body: [
            'The Employee is entitled to ' + blank(a.annualLeave, '____') + ' days’ paid annual leave per year of service, or the statutory minimum under the Employment Act 1955 if greater, to be taken at times agreed with the Company.',
            'The Employee is entitled to ' + blank(a.sickLeave, '____') + ' days’ paid sick leave per year (or the statutory minimum if greater), and to hospitalisation leave and public holidays as provided by law.'
          ]},
          { h: 'Confidentiality', body: [
            'The Employee shall keep confidential all information of the Company that is not public, including customer lists, pricing, know-how, and business plans, and shall use it only for the Company’s benefit.',
            'This obligation continues after employment ends, for so long as the information remains confidential.'
          ]},
          nonSolicit > 0 ? { h: 'Non-solicitation', body: [
            'For ' + nonSolicit + ' months after employment ends, the Employee shall not solicit or entice away any customer or employee of the Company with whom the Employee had material dealings in the final twelve (12) months of employment.',
            'The parties consider this restriction reasonable to protect the Company’s legitimate business interests.'
          ] } : null,
          { h: 'Termination', body: [
            'After confirmation, either party may terminate this Agreement by giving ' + (Number(a.noticeWeeks) || 4) + ' weeks’ written notice, or payment of salary in lieu, without prejudice to any longer minimum notice required by section 12 of the Employment Act 1955.',
            'The Company may terminate without notice for misconduct, after due inquiry, in accordance with law.',
            'On termination the Employee shall return all Company property, documents, and data.'
          ]},
          { h: 'General', body: [
            'This Agreement is the entire agreement between the parties on its subject matter and supersedes prior discussions.',
            'Any variation must be in writing and signed by both parties.'
          ]},
          { h: 'Governing law', body: [
            'This Agreement is governed by the laws of Malaysia, and the parties submit to the jurisdiction of the Malaysian courts.'
          ]}
        ].filter(Boolean);

        return agreement({
          title: 'Employment Contract',
          dated: fmtDate(a.startDate),
          parties: [
            '<strong>' + blank(a.employerName) + '</strong>' +
              (a.employerRegNo ? ' (Company No. ' + esc(a.employerRegNo) + ')' : '') +
              ', of ' + blank(a.employerAddress) + ' (the “Company”); and',
            '<strong>' + blank(a.employeeName) + '</strong> (NRIC/Passport No. ' + blank(a.employeeNric) + '), of ' + blank(a.employeeAddress) + ' (the “Employee”).'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.employerName), role: 'For and on behalf of the Company' },
            { name: blank(a.employeeName), role: 'The Employee' }
          ]
        });
      }
    },

    /* ====================================================== mutual NDA == */
    'nda-mutual': {
      title: 'Non-Disclosure Agreement (Mutual)',
      description: 'A full two-way confidentiality agreement with PDPA breach notification, liquidated damages and AIAC arbitration options, drafted for Malaysian dealmaking.',
      steps: [
        { title: 'First party', fields: [
          { key: 'p1Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p1RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p1Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p1AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p1Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p1Business', label: "What Party 1's business does", type: 'textarea', required: true, placeholder: 'e.g. Party 1 is a real estate investment holding company. Its core business is to acquire, develop and manage properties.' }
        ]},
        { title: 'Second party', fields: [
          { key: 'p2Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p2RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p2Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p2AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p2Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p2Business', label: "What Party 2's business does", type: 'textarea', required: true, placeholder: "e.g. Party 2 is a trading and construction company. Its core business is to provide construction services." }
        ]},
        { title: 'The relationship', fields: [
          { key: 'purpose', label: 'Purpose of the disclosure (the Permitted Purpose)', type: 'textarea', required: true, placeholder: 'e.g. a joint venture for the development of industrial properties', help: 'Be specific, information may only be used for this purpose.' },
          { key: 'businessDayCity', label: 'City used to define a Business Day', type: 'text', value: 'Kuala Lumpur' },
          { key: 'effectiveDate', label: 'Effective date', type: 'date', required: true },
          { key: 'commsMode', label: 'Primary mode of communication for notices', type: 'select', options: [['email', 'Email'], ['post', 'Post'], ['personal delivery', 'Personal delivery']], value: 'email' }
        ]},
        { title: 'Term and termination', fields: [
          { key: 'termYears', label: 'Term of the Agreement', type: 'select', options: [['1', '1 year'], ['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3' },
          { key: 'terminationNoticeDays', label: 'Termination for convenience, notice period', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '7', help: 'The template default. A longer period suits more sensitive information.' },
          { key: 'cureDays', label: 'Days to remedy a material breach before termination', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'survivalYears', label: 'Confidentiality survives termination for', type: 'select', options: [['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3' },
          { key: 'destructionDays', label: 'Days to return or destroy information after a request', type: 'select', options: [['14', '14 days'], ['30', '30 days'], ['60', '60 days']], value: '30' }
        ]},
        { title: 'Personal data and security', fields: [
          { key: 'breachNoticeHours', label: 'Security incident notification window', type: 'select', options: [['24', '24 hours, for highly sensitive personal data'], ['48', '48 hours'], ['72', '72 hours, PDPC\'s recommended default']], value: '72', help: "Section 12B of the PDPA 2010 (as amended 2024) requires notifying the Commissioner \"as soon as practicable\"; the Department's prescribed form contemplates 72 hours." }
        ]},
        { title: 'Remedies and liability', fields: [
          { key: 'includeLiquidatedDamages', label: 'Include a liquidated damages clause for breach of confidentiality?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the general remedies clause only']], value: 'yes' },
          { key: 'liquidatedDamagesAmount', label: 'Liquidated damages amount (RM)', type: 'number', placeholder: 'A genuine pre-estimate of loss, not a penalty' },
          { key: 'includeLiabilityCap', label: 'Include a limitation of liability clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No']], value: 'yes' },
          { key: 'liabilityCapAmount', label: 'Liability cap (RM), or leave blank to cap at fees paid under the Permitted Purpose', type: 'number' }
        ]},
        { title: 'Dispute resolution', fields: [
          { key: 'includeArbitration', label: 'Include an AIAC arbitration clause?', type: 'select', options: [['yes', 'Yes, useful if either party is based outside Malaysia or you want the dispute kept private'], ['no', 'No, rely on the Malaysian courts only']], value: 'no' },
          { key: 'arbitrationLanguage', label: 'Language of the arbitration', type: 'text', value: 'English' }
        ]}
      ],
      render: function (a) {
        var years = Number(a.termYears) || 3;
        var survival = Number(a.survivalYears) || 3;
        var addrType1 = a.p1AddressType || 'registered address';
        var addrType2 = a.p2AddressType || 'registered address';
        var lqd = a.includeLiquidatedDamages !== 'no';
        var cap = a.includeLiabilityCap !== 'no';
        var arb = a.includeArbitration === 'yes';

        var clauses = [
          { h: 'Interpretation', body: [
            { lead: 'In this Agreement, unless the subject or context otherwise requires, the following words and expressions shall have the following meanings:', items: [
              '<strong>"Affiliates"</strong> means, in relation to a Party, any entity that directly or indirectly Controls, is Controlled by, or is under common Control with that Party.',
              '<strong>"Business Day"</strong> means a day (other than Saturday, Sunday or public holiday) on which banks are open for business in ' + blank(a.businessDayCity, 'Kuala Lumpur') + '.',
              '<strong>"Confidential Information"</strong> has the meaning given to it in Clause 2.1 (Confidential Information).',
              '<strong>"Controls"</strong> means the possession, directly or indirectly, of the power to direct or cause the direction of the management or policies of an entity.',
              '<strong>"Disclosing Party"</strong> means a Party in respect of Confidential Information disclosed by or on behalf of that Party.',
              '<strong>"Effective Date"</strong> means the date of this Agreement.',
              '<strong>"Permitted Purpose"</strong> has the meaning given in the Background above.',
              '<strong>"Personal Data"</strong> has the meaning given to it in Clause 5.1 (Personal Data).',
              '<strong>"Receiving Party"</strong> means a Party in respect of Confidential Information received by or on behalf of that Party.',
              '<strong>"Representatives"</strong> means, in relation to a Party, its and its Affiliates\' directors, officers, employees, professional advisers (including legal counsel, accountants, auditors), consultants, contractors and agents who have a strict need to know the Confidential Information for the Permitted Purpose.',
              '<strong>"Security Incident"</strong> means any actual or reasonably suspected unauthorised access, acquisition, disclosure, loss, misuse, alteration, destruction or compromise of Confidential Information (including Personal Data), or any event materially affecting its confidentiality, integrity or availability.'
            ]},
            'The headings in this Agreement are for convenience only and do not affect its construction or interpretation.',
            'Words importing the singular include the plural and vice versa, words importing any gender include any gender, words importing persons include bodies corporate and unincorporated, and references to time mean Malaysia time.'
          ]},
          { h: 'Term and Termination', body: [
            'This Agreement commences on the Effective Date and remains in effect for ' + years + ' year' + (years === 1 ? '' : 's') + ', unless terminated earlier under Clause 2.2 (Termination).',
            'Either Party may terminate this Agreement for convenience by giving the other Party ' + a.terminationNoticeDays + ' days\' written notice. A Party may terminate immediately by written notice if the other Party commits a material breach which, where capable of remedy, is not remedied within ' + a.cureDays + ' days after written notice requiring remedy.',
            'This Agreement survives termination for ' + survival + ' year' + (survival === 1 ? '' : 's') + ', and for so long as the Confidential Information remains a trade secret from the date of termination.'
          ]},
          { h: 'Confidentiality', body: [
            '"Confidential Information" refers to any information, whether oral, written, electronic or in other tangible form, including patents and patent applications, trade secrets, proprietary and confidential information, ideas, techniques, designs, works of authorship, models, inventions, know-how, processes, apparatus, equipment, algorithms, software (including source code), data sets and formulae, and any other non-public information relating to the Parties\' current, future or proposed products or services, including research and development, technical and engineering data, financial and operational information, customer and supplier lists, investor and employee information, business and contractual relationships, forecasts, market research, and business or marketing strategies, whether or not marked confidential at the time of disclosure, and which:',
            { lead: '', items: [
              'is designated as confidential in writing;',
              'is disclosed in circumstances of confidence, including correspondence provided by or entered into with clients of the Parties; and/or',
              'would be understood by the Parties, exercising reasonable business judgement, to be confidential.'
            ]},
            '"Confidential Obligation" refers to each Party\'s acknowledgement that the Confidential Information provided is disclosed on terms of strict confidentiality, and its undertaking to keep it confidential and prevent its disclosure during the term of this Agreement.',
            { lead: 'The Receiving Party agrees to:', items: [
              'use the highest care and discretion to avoid disclosure, publication or dissemination of the Confidential Information, protecting it with at least the same degree of care it uses for its own confidential information, and in no case less than reasonable care;',
              'use the Confidential Information only for the Permitted Purpose;',
              'establish and maintain proper security measures to safeguard the Disclosing Party\'s Confidential Information and prevent unauthorised access, use, copying or disclosure;',
              'establish and maintain proper computer and internet usage policies to mitigate possible data breaches; and',
              'immediately notify the Disclosing Party of any suspected or actual breach of the confidentiality undertakings in this Agreement.'
            ]},
            { lead: 'Without limiting the above, the Receiving Party must not, and must ensure its Representatives do not, directly or indirectly use the Disclosing Party\'s Confidential Information for any purpose other than the Permitted Purpose, including to:', items: [
              'obtain any commercial, competitive, financial or strategic advantage for itself or a third party outside the Permitted Purpose;',
              'develop, improve, procure, tender for, test, manufacture, market, sell or commercialise any product or service that competes with, is substitutable for, or materially overlaps with the Disclosing Party\'s products or services, to the extent that activity uses, relies on or is informed by the Confidential Information; and/or',
              'solicit, approach or deal with the Disclosing Party\'s customers, suppliers, bidders, investors, partners or personnel using the Disclosing Party\'s Confidential Information.'
            ]},
            'This obligation applies to use of Confidential Information even where that use involves no disclosure, and survives termination or expiry of this Agreement.',
            { lead: 'The Receiving Party must not disclose Confidential Information to any person unless required by law or a court or government agency of competent jurisdiction, provided that:', items: [
              'the Receiving Party gives the Disclosing Party reasonable prior written notice of the request for disclosure;',
              'the Receiving Party makes a reasonable effort to obtain, or to help the Disclosing Party obtain, a protective order limiting the disclosure or restricting its use; and',
              'the Receiving Party discloses only the portion strictly required, and immediately informs the Disclosing Party once disclosure has been made.'
            ]},
            'Confidential Information shall not be reproduced except as required to accomplish the Permitted Purpose. Any reproduction remains the property of the Disclosing Party and carries any confidentiality notices that appear on the original, unless the Disclosing Party authorises otherwise in writing.',
            { lead: 'The Receiving Party shall implement appropriate technical and organisational measures to protect Confidential Information, and in particular shall not, other than with the Disclosing Party\'s prior written consent and where connected with the Permitted Purpose:', items: [
              'forward Confidential Information to personal email accounts or other personal electronic storage;',
              'screenshot, record or save Confidential Information to a personal device; or',
              'install the Parties\' applications, or download Confidential Information, on a personal device.'
            ]},
            'The Receiving Party may disclose Confidential Information only to Affiliates and Representatives with a genuine need to know it for the Permitted Purpose and who are bound by confidentiality obligations no less strict than this Agreement, and remains responsible for their compliance. At minimum this includes need-to-know access approvals, access revocation when no longer required, secure storage, encryption in transit (and at rest where appropriate), multi-factor authentication for remote or privileged access, and secure disposal when the information is no longer required.',
            'Unless the Parties agree otherwise, on termination or expiry, or on the Disclosing Party\'s written request, the Receiving Party shall return or destroy all Confidential Information within ' + a.destructionDays + ' days and confirm in writing, signed by an authorised representative, that it has done so. On completion of the Permitted Purpose, the Receiving Party shall destroy all Confidential Information with immediate effect, whether held electronically or in hard copy.',
            'The confidentiality and non-use obligations in this Agreement continue to apply after termination and after completion of the Permitted Purpose.'
          ]},
          { h: 'No Commitment and Warranty', body: [
            'Nothing in this Agreement, any disclosure of Confidential Information, or any discussion between the Parties obliges either Party to proceed with the Permitted Purpose, creates any duty of good faith, or gives rise to any implied contract, estoppel or binding agreement. Either Party may end discussions at any time without liability, save for its confidentiality obligations, and no binding agreement arises until a definitive written agreement is signed by both Parties.',
            'The Confidential Information is provided "as is". The Disclosing Party gives no representation or warranty, express or implied, as to its accuracy, completeness or reliability. Each Party agrees it shall not rely on Confidential Information as a representation or warranty and shall make its own independent assessment. Nothing in this Clause limits liability for fraud.'
          ]},
          { h: 'Exclusions', body: [
            { lead: 'The obligations in this Agreement do not apply to information that:', items: [
              'was already known to the Receiving Party before disclosure, as shown by written records;',
              'is or becomes publicly known through no wrongful act of the Receiving Party;',
              'is rightfully received from a third party without restriction and without breach of this Agreement;',
              'is independently developed by the Receiving Party without reference to the Disclosing Party\'s Confidential Information, as shown by written records; or',
              'is approved for release by the Disclosing Party\'s written authorisation.'
            ]}
          ]},
          { h: 'Personal Data', body: [
            '"Personal Data" has the meaning given to that term in the Personal Data Protection Act 2010 (as amended by the Personal Data Protection (Amendment) Act 2024) and its applicable regulations and guidelines, and includes any information from which a natural person can be identified, directly or indirectly.',
            'To the extent Confidential Information includes Personal Data, each Party must comply with applicable Malaysian data protection law and implement security measures and incident handling consistent with Clause 5.3 (Security Incidents).',
            'The Receiving Party must notify the Disclosing Party promptly, and in any event within ' + a.breachNoticeHours + ' hours of becoming aware of any actual or reasonably suspected Security Incident, provide reasonable detail as it becomes available, take reasonable steps to mitigate the effect of the Security Incident, and cooperate with the Disclosing Party\'s reasonable requests on containment, investigation, remediation and compliance. The Receiving Party shall not notify any regulator or data subject about a Security Incident unless required by law or instructed in writing by the Disclosing Party.',
            'Where a Security Incident affects, or is reasonably suspected to affect, Personal Data comprised in the Disclosing Party\'s Confidential Information, the Receiving Party must additionally take all reasonable steps to contain, investigate, remediate and prevent recurrence, and provide reasonable detail including the categories of Personal Data affected, the approximate number of data subjects or records affected, likely consequences, and steps taken or proposed.',
            'Where a Security Incident constitutes a personal data breach under Malaysian law, the Party acting as data controller must comply with the PDPA\'s notification requirements, including notifying the Commissioner as soon as practicable and, where the breach is likely to cause significant harm, notifying affected data subjects without unnecessary delay. Where the Receiving Party is a data processor for the Disclosing Party, it shall provide all reasonable assistance the Disclosing Party needs to meet its own notification obligations.',
            'Where Confidential Information includes Personal Data and is to be transferred to, accessed from, or stored in a location outside Malaysia, the transferring Party shall ensure the transfer complies with applicable Malaysian law governing cross-border transfers of personal data.'
          ]},
          { h: 'Remedies', body: (function () {
            var body = [
              'Each Party acknowledges that a breach of this Agreement may cause irreparable harm for which monetary damages alone would be inadequate, and the non-breaching Party is entitled to seek injunctive relief in addition to any other remedy available at law or in equity.',
              'The breaching Party shall indemnify the non-breaching Party against all losses, damages, liabilities, penalties, claims and reasonable legal costs, on a solicitor-client basis, arising out of or in connection with any breach of this Agreement by the breaching Party or its Representatives, including any unauthorised use or disclosure of Confidential Information.'
            ];
            if (lqd) body.push('Without prejudice to any other right or remedy, if the Receiving Party breaches Clause 2 (Confidentiality), it shall pay the Disclosing Party ' + rm(a.liquidatedDamagesAmount) + ' as liquidated damages and not as a penalty, being a genuine pre-estimate of the loss the Disclosing Party would likely suffer, assessed at the date of this Agreement. This does not limit the Disclosing Party\'s right to injunctive relief or indemnification above. Under section 75 of the Contracts Act 1950, the court is not bound by this stipulated sum and will award what it considers reasonable compensation, so the amount should be proportionate to the loss that could reasonably be anticipated.');
            return body;
          })() },
        ];

        if (cap) {
          clauses.push({ h: 'Limitation of Liability', body: [
            'Subject to the indemnity above, the aggregate liability of either Party under or in connection with this Agreement, whether in contract, tort (including negligence), breach of statutory duty or otherwise, shall not exceed ' + (a.liabilityCapAmount ? rm(a.liabilityCapAmount) : 'the total fees or consideration paid or payable between the Parties in connection with the Permitted Purpose') + '. This clause caps the amount that may be claimed; it does not exclude the right to claim, since a clause that absolutely restricts a party from enforcing its legal rights risks being void under section 29 of the Contracts Act 1950.'
          ]});
        }

        clauses.push(
          { h: 'Announcements', body: [
            'The existence and terms of this Agreement are confidential and shall not be disclosed to any third party without the other Party\'s prior written consent. No Party shall make any public announcement or issue any circular about this Agreement without the other Party\'s prior written approval, save as required by law or a competent authority.',
            'The Receiving Party shall not, without the Disclosing Party\'s prior written consent, reveal that the Permitted Purpose is or was under consideration, that negotiations are or were taking place, their status or progress, or that Confidential Information has been provided, save as required by law or a competent authority.'
          ]},
          { h: 'General', body: [
            { lead: 'Each Party represents and warrants to the other that:', items: [
              'it has the power to execute, deliver and perform its obligations under this Agreement;',
              'this Agreement is its valid and legally binding obligation, enforceable in accordance with its terms; and',
              'executing, delivering and performing this Agreement will not contravene any law, regulation or authorisation to which it is subject.'
            ]},
            'This Agreement creates no right enforceable by anyone who is not a party to it.',
            'Each provision of this Agreement is severable. If any provision becomes invalid, illegal or unenforceable, the validity, legality and enforceability of the remaining provisions is not affected.',
            'All notices must be in writing and in English, delivered personally, by post, or by email to the address or email recorded for the Party, or as later updated. The primary mode of communication shall be by ' + blank(a.commsMode, 'email') + '.',
            'This Agreement may be signed in counterparts, including by electronic signature where permitted by law, and all counterparts together constitute one instrument.',
            'All Confidential Information relating to the Permitted Purpose remains the property of the Disclosing Party at all times. The Receiving Party acknowledges that neither it nor its Affiliates or Representatives acquire any right, title, interest or licence in the Confidential Information, or in any intellectual property embodied in it, by implication or otherwise.',
            'No licence, express or implied, in the Confidential Information is granted other than as authorised by this Agreement.',
            'Nothing in this Agreement creates or implies a partnership, joint venture, fiduciary relationship or agency between the Parties, nor authorises either Party to bind the other.',
            'Neither this Agreement nor its benefit may be assigned, in whole or in part, without the other Party\'s prior written consent, not to be unreasonably withheld or delayed.',
            'Each Party bears its own costs of preparing, executing and implementing this Agreement, and stamp duty is borne equally by both Parties. This Agreement should be stamped within 30 days of execution: under section 52 of the Stamp Act 1949, an unstamped instrument may be inadmissible in evidence.',
            'This Agreement contains all the terms, representations and warranties between the Parties on the matters it deals with, and supersedes all prior discussions and agreements on the same subject matter.'
          ]}
        );

        var disputeBody = [
          'This Agreement is governed by, and construed in accordance with, the laws of Malaysia.',
          'Any dispute arising out of or connected with this Agreement, including any question about its existence, validity or termination, is subject to the exclusive jurisdiction of the Malaysian courts, without prejudice to the Parties\' ability to agree in writing to refer a dispute to arbitration, mediation or another form of alternative dispute resolution.'
        ];
        if (arb) {
          disputeBody.push('Any dispute arising out of or connected with this Agreement shall instead be referred to and finally resolved by arbitration administered by the Asian International Arbitration Centre (AIAC) under the AIAC Arbitration Rules in force at the time. The seat of arbitration is Kuala Lumpur, Malaysia, the tribunal is a sole arbitrator, the language of the arbitration is ' + blank(a.arbitrationLanguage, 'English') + ', and the award is final and binding.');
        }
        disputeBody.push('Nothing in this Agreement prevents either Party from seeking interim or injunctive relief from a court of competent jurisdiction at any time, and doing so is not a waiver of the right to arbitrate or to pursue any other agreed form of dispute resolution.');
        clauses.push({ h: 'Governing Law and Dispute Resolution', body: disputeBody });

        return agreement({
          title: 'Mutual Non-Disclosure Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>' + (a.p1RegNo ? ' (No. ' + esc(a.p1RegNo) + ')' : '') + ', ' + blank(a.p1Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType1 + ' at ' + blank(a.p1Address) + ' ("Party 1"); and',
            '<strong>' + blank(a.p2Name) + '</strong>' + (a.p2RegNo ? ' (No. ' + esc(a.p2RegNo) + ')' : '') + ', ' + blank(a.p2Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType2 + ' at ' + blank(a.p2Address) + ' ("Party 2"),',
            '(collectively, the "Parties" and each, a "Party").'
          ],
          recitals: [
            blank(a.p1Business),
            blank(a.p2Business),
            'The Parties wish to explore a potential business relationship concerning ' + blank(a.purpose) + ' (the "Permitted Purpose").',
            'In connection with the Permitted Purpose, each Party may disclose Confidential Information to the other. Each Party will be a "Disclosing Party" for Confidential Information it discloses, and a "Receiving Party" for Confidential Information it receives, and the Parties agree to protect each other\'s Confidential Information on the terms of this Agreement.',
            'Each Party acknowledges that it receives good and valuable consideration under this Agreement, being the other Party\'s agreement to disclose its Confidential Information and to be bound by the mutual obligations in this Agreement, and each Party acknowledges the sufficiency of that consideration.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'Authorised signatory, Party 1' },
            { name: blank(a.p2Name), role: 'Authorised signatory, Party 2' }
          ]
        });
      }
    },

    /* ================================================ service agreement
    /* ============================================ business partnership NDA == */
    'nda-business-partnership': {
      title: 'Business Partnership NDA',
      description: 'Confidentiality for evaluating a joint venture or partnership, with PDPA breach notification and an assignment carve-out for mergers.',
      steps: [
        { title: 'First party', fields: [
          { key: 'p1Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p1RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p1Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p1AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p1Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p1Business', label: "What Party 1's business does", type: 'textarea', required: true, placeholder: 'e.g. Party 1 is a real estate investment holding company. Its core business is to acquire, develop and manage properties.' }
        ]},
        { title: 'Second party', fields: [
          { key: 'p2Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p2RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p2Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p2AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p2Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p2Business', label: "What Party 2's business does", type: 'textarea', required: true, placeholder: "e.g. Party 2 is a trading and construction company." }
        ]},
        { title: 'The partnership', fields: [
          { key: 'purpose', label: 'Purpose the information may be used for (the Permitted Purpose)', type: 'textarea', required: true, placeholder: 'e.g. a joint venture for the development of industrial properties', help: 'Confidential Information may only be used to evaluate and discuss this, and for nothing else.' },
          { key: 'businessDayCity', label: 'City used to define a Business Day', type: 'text', value: 'Kuala Lumpur' },
          { key: 'effectiveDate', label: 'Effective date', type: 'date', required: true },
          { key: 'commsMode', label: 'Primary mode of communication for notices', type: 'select', options: [['email', 'Email'], ['post', 'Post'], ['personal delivery', 'Personal delivery']], value: 'email' }
        ]},
        { title: 'Term and termination', fields: [
          { key: 'termYears', label: 'Term of the Agreement', type: 'select', options: [['1', '1 year'], ['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3' },
          { key: 'terminationNoticeDays', label: 'Termination for convenience, notice period', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '7' },
          { key: 'cureDays', label: 'Days to remedy a material breach before termination', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'survivalYears', label: 'Confidentiality survives termination for', type: 'select', options: [['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3' },
          { key: 'destructionDays', label: 'Days to return or destroy information after a request', type: 'select', options: [['14', '14 days'], ['30', '30 days'], ['60', '60 days']], value: '30' }
        ]},
        { title: 'Personal data and security', fields: [
          { key: 'breachNoticeHours', label: 'Security incident notification window', type: 'select', options: [['24', '24 hours, for highly sensitive personal data'], ['48', '48 hours'], ['72', '72 hours, PDPC\'s recommended default']], value: '72' }
        ]},
        { title: 'Remedies and liability', fields: [
          { key: 'includeLiquidatedDamages', label: 'Include a liquidated damages clause for breach of confidentiality?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the general remedies clause only']], value: 'yes' },
          { key: 'liquidatedDamagesAmount', label: 'Liquidated damages amount (RM)', type: 'number' },
          { key: 'includeLiabilityCap', label: 'Include a limitation of liability clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No']], value: 'yes' },
          { key: 'liabilityCapAmount', label: 'Liability cap (RM), or leave blank to cap at fees paid under the Permitted Purpose', type: 'number' }
        ]},
        { title: 'Dispute resolution', fields: [
          { key: 'includeArbitration', label: 'Include an AIAC arbitration clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the Malaysian courts only']], value: 'no' },
          { key: 'arbitrationLanguage', label: 'Language of the arbitration', type: 'text', value: 'English' }
        ]}
      ],
      render: function (a) {
        var years = Number(a.termYears) || 3;
        var survival = Number(a.survivalYears) || 3;
        var addrType1 = a.p1AddressType || 'registered address';
        var addrType2 = a.p2AddressType || 'registered address';
        var lqd = a.includeLiquidatedDamages !== 'no';
        var cap = a.includeLiabilityCap !== 'no';
        var arb = a.includeArbitration === 'yes';

        var clauses = [
          { h: 'Interpretation', body: [
            { lead: 'In this Agreement, unless the subject or context otherwise requires, the following words and expressions shall have the following meanings:', items: [
              '<strong>"Affiliates"</strong> means, in relation to a Party, any entity that directly or indirectly Controls, is Controlled by, or is under common Control with that Party.',
              '<strong>"Business Day"</strong> means a day (other than Saturday, Sunday or public holiday) on which banks are open for business in ' + blank(a.businessDayCity, 'Kuala Lumpur') + '.',
              '<strong>"Confidential Information"</strong> has the meaning given to it in Clause 2.1 (Confidential Information).',
              '<strong>"Controls"</strong> means the possession, directly or indirectly, of the power to direct or cause the direction of the management or policies of an entity.',
              '<strong>"Disclosing Party"</strong> means a Party in respect of Confidential Information disclosed by or on behalf of that Party.',
              '<strong>"Effective Date"</strong> means the date of this Agreement.',
              '<strong>"Permitted Purpose"</strong> has the meaning given in the Background above.',
              '<strong>"Personal Data"</strong> has the meaning given to it in Clause 5.1 (Personal Data).',
              '<strong>"Receiving Party"</strong> means a Party in respect of Confidential Information received by or on behalf of that Party.',
              '<strong>"Representatives"</strong> means, in relation to a Party, its and its Affiliates\' directors, officers, employees, professional advisers, consultants, contractors and agents who have a strict need to know the Confidential Information for the Permitted Purpose.',
              '<strong>"Security Incident"</strong> means any actual or reasonably suspected unauthorised access, acquisition, disclosure, loss, misuse, alteration, destruction or compromise of Confidential Information (including Personal Data), or any event materially affecting its confidentiality, integrity or availability.'
            ]},
            'The headings in this Agreement are for convenience only and do not affect its construction or interpretation.',
            'Words importing the singular include the plural and vice versa, words importing any gender include any gender, words importing persons include bodies corporate and unincorporated, and references to time mean Malaysia time.'
          ]},
          { h: 'Term and Termination', body: [
            'This Agreement commences on the Effective Date and remains in effect for ' + years + ' year' + (years === 1 ? '' : 's') + ', unless terminated earlier under Clause 2.2 (Termination).',
            'Either Party may terminate this Agreement for convenience by giving the other Party ' + a.terminationNoticeDays + ' days\' written notice. A Party may terminate immediately by written notice if the other Party commits a material breach which, where capable of remedy, is not remedied within ' + a.cureDays + ' days after written notice requiring remedy.',
            'This Agreement survives termination for ' + survival + ' year' + (survival === 1 ? '' : 's') + ', and for so long as the Confidential Information remains a trade secret from the date of termination.'
          ]},
          { h: 'Confidentiality', body: [
            '"Confidential Information" refers to any information, whether oral, written, electronic or in other tangible form, including patents and patent applications, trade secrets, proprietary and confidential information, ideas, techniques, designs, works of authorship, models, inventions, know-how, processes, apparatus, equipment, algorithms, software, data sets and formulae, and any other non-public information relating to the Parties\' current, future or proposed products or services, including research and development, technical and engineering data, financial and operational information, customer and supplier lists, investor and employee information, business and contractual relationships, forecasts, market research, and business or marketing strategies, whether or not marked confidential at the time of disclosure, and which:',
            { lead: '', items: [
              'is designated as confidential in writing;',
              'is disclosed in circumstances of confidence, including correspondence provided by or entered into with clients of the Parties; and/or',
              'would be understood by the Parties, exercising reasonable business judgement, to be confidential.'
            ]},
            '"Confidential Obligation" refers to each Party\'s acknowledgement that the Confidential Information provided is disclosed on terms of strict confidentiality, and its undertaking to keep it confidential and prevent its disclosure during the term of this Agreement.',
            { lead: 'The Receiving Party agrees to:', items: [
              'use the highest care and discretion to avoid disclosure, publication or dissemination of the Confidential Information, protecting it with at least the same degree of care it uses for its own confidential information, and in no case less than reasonable care;',
              'use the Confidential Information only for the Permitted Purpose;',
              'establish and maintain proper security measures to safeguard the Disclosing Party\'s Confidential Information and prevent unauthorised access, use, copying or disclosure;',
              'establish and maintain proper computer and internet usage policies to mitigate possible data breaches; and',
              'immediately notify the Disclosing Party of any suspected or actual breach of the confidentiality undertakings in this Agreement.'
            ]},
            { lead: 'Without limiting the above, the Receiving Party must not, and must ensure its Representatives do not, directly or indirectly use the Disclosing Party\'s Confidential Information for any purpose other than the Permitted Purpose, including to:', items: [
              'obtain any commercial, competitive, financial or strategic advantage for itself or a third party outside the Permitted Purpose;',
              'develop, improve, procure, tender for, test, manufacture, market, sell or commercialise any product or service that competes with, is substitutable for, or materially overlaps with the Disclosing Party\'s products or services, to the extent that activity uses, relies on or is informed by the Confidential Information; and/or',
              'solicit, approach or deal with the Disclosing Party\'s customers, suppliers, bidders, investors, partners or personnel using the Disclosing Party\'s Confidential Information.'
            ]},
            'This obligation applies even where the use involves no disclosure, and survives termination or expiry of this Agreement.',
            { lead: 'The Receiving Party must not disclose Confidential Information to any person unless required by law or a court or government agency of competent jurisdiction, provided that:', items: [
              'the Receiving Party gives the Disclosing Party reasonable prior written notice of the request for disclosure;',
              'the Receiving Party makes a reasonable effort to obtain, or to help the Disclosing Party obtain, a protective order limiting the disclosure or restricting its use; and',
              'the Receiving Party discloses only the portion strictly required, and immediately informs the Disclosing Party once disclosure has been made.'
            ]},
            'Confidential Information shall not be reproduced except as required to accomplish the Permitted Purpose. Any reproduction remains the property of the Disclosing Party and carries any confidentiality notices that appear on the original, unless the Disclosing Party authorises otherwise in writing.',
            { lead: 'The Receiving Party shall implement appropriate technical and organisational measures to protect Confidential Information, and in particular shall not, other than with the Disclosing Party\'s prior written consent and where connected with the Permitted Purpose:', items: [
              'forward Confidential Information to personal email accounts or other personal electronic storage;',
              'screenshot, record or save Confidential Information to a personal device; or',
              'install the Parties\' applications, or download Confidential Information, on a personal device.'
            ]},
            'The Receiving Party may disclose Confidential Information only to Affiliates and Representatives with a genuine need to know it for the Permitted Purpose and who are bound by confidentiality obligations no less strict than this Agreement, and remains responsible for their compliance. At minimum this includes need-to-know access approvals, access revocation when no longer required, secure storage, encryption in transit and, where appropriate, at rest, multi-factor authentication for remote or privileged access, and secure disposal when the information is no longer required.',
            'Unless the Parties agree otherwise, on termination or expiry, or on the Disclosing Party\'s written request, the Receiving Party shall return or destroy all Confidential Information within ' + a.destructionDays + ' days and confirm in writing, signed by an authorised representative, that it has done so. On completion of the Permitted Purpose, the Receiving Party shall destroy all Confidential Information with immediate effect, whether held electronically or in hard copy.',
            'The confidentiality and non-use obligations in this Agreement continue to apply after termination and after completion of the Permitted Purpose.'
          ]},
          { h: 'No Commitment and Warranty', body: [
            'Nothing in this Agreement, any disclosure of Confidential Information, or any discussion between the Parties obliges either Party to proceed with the Permitted Purpose, creates any duty of good faith, or gives rise to any implied contract, estoppel or binding agreement. Either Party may end discussions at any time without liability, save for its confidentiality obligations, and no binding agreement arises until a definitive written agreement is signed by both Parties.',
            'The Confidential Information is provided "as is". The Disclosing Party gives no representation or warranty, express or implied, as to its accuracy, completeness or reliability. The Receiving Party agrees it shall not rely on Confidential Information as a representation or warranty and shall make its own independent assessment. Nothing in this Clause limits liability for fraud.'
          ]},
          { h: 'Exclusions', body: [
            { lead: 'The obligations in this Agreement do not apply to information that:', items: [
              'was already known to the Receiving Party before disclosure, as shown by written records;',
              'is or becomes publicly known through no wrongful act of the Receiving Party or its Representatives;',
              'is rightfully received from a third party without restriction and without breach of this Agreement;',
              'is independently developed by the Receiving Party without reference to the Disclosing Party\'s Confidential Information, as shown by written records; or',
              'is approved for release by the Disclosing Party\'s written authorisation.'
            ]}
          ]},
          { h: 'Personal Data', body: [
            '"Personal Data" has the meaning given to that term in the Personal Data Protection Act 2010 (as amended by the Personal Data Protection (Amendment) Act 2024) and its applicable regulations and guidelines, and includes any information from which a natural person can be identified, directly or indirectly.',
            'To the extent Confidential Information includes Personal Data, each Party must comply with applicable Malaysian data protection law and implement security measures and incident handling consistent with Clause 5.3 (Security Incidents).',
            'The Receiving Party must notify the Disclosing Party promptly, and in any event within ' + a.breachNoticeHours + ' hours of becoming aware of any actual or reasonably suspected Security Incident, provide reasonable detail as it becomes available, take reasonable steps to mitigate its effect, and cooperate with the Disclosing Party\'s reasonable requests on containment, investigation, remediation and compliance. The Receiving Party shall not notify any regulator or data subject about a Security Incident unless required by law or instructed in writing by the Disclosing Party.',
            'Where a Security Incident affects, or is reasonably suspected to affect, Personal Data comprised in the Disclosing Party\'s Confidential Information, the Receiving Party must additionally take all reasonable steps to contain, investigate, remediate and prevent recurrence, and provide reasonable detail including the categories of Personal Data affected, the approximate number of data subjects or records affected, likely consequences, and steps taken or proposed.',
            'Where a Security Incident constitutes a personal data breach under Malaysian law, the Party acting as data controller must comply with the PDPA\'s notification requirements, including notifying the Commissioner as soon as practicable and, where the breach is likely to cause significant harm, notifying affected data subjects without unnecessary delay. Where the Receiving Party is a data processor for the Disclosing Party, it shall provide all reasonable assistance the Disclosing Party needs to meet its own notification obligations.',
            'Where Confidential Information includes Personal Data and is to be transferred to, accessed from, or stored in a location outside Malaysia, the transferring Party shall ensure the transfer complies with applicable Malaysian law governing cross-border transfers of personal data.'
          ]},
          { h: 'Remedies', body: (function () {
            var body = [
              'Each Party acknowledges that a breach of this Agreement may cause irreparable harm for which monetary damages alone would be inadequate, and the non-breaching Party is entitled to seek injunctive relief in addition to any other remedy available at law or in equity.',
              'The breaching Party shall indemnify the non-breaching Party against all losses, damages, liabilities, penalties, claims and reasonable legal costs, on a solicitor-client basis, arising out of or in connection with any breach of this Agreement by the breaching Party or its Representatives, including any unauthorised use or disclosure of Confidential Information.'
            ];
            if (lqd) body.push('Without prejudice to any other right or remedy, if the Receiving Party breaches Clause 2 (Confidentiality), it shall pay the Disclosing Party ' + rm(a.liquidatedDamagesAmount) + ' as liquidated damages and not as a penalty, being a genuine pre-estimate of the loss the Disclosing Party would likely suffer, assessed at the date of this Agreement. This does not limit the Disclosing Party\'s right to injunctive relief or indemnification above. Under section 75 of the Contracts Act 1950, the court is not bound by this stipulated sum and will award what it considers reasonable compensation, so the amount should be proportionate to the loss that could reasonably be anticipated.');
            return body;
          })() },
        ];

        if (cap) {
          clauses.push({ h: 'Limitation of Liability', body: [
            'Subject to the indemnity above, the aggregate liability of either Party under or in connection with this Agreement, whether in contract, tort (including negligence), breach of statutory duty or otherwise, shall not exceed ' + (a.liabilityCapAmount ? rm(a.liabilityCapAmount) : 'the total fees or consideration paid or payable between the Parties in connection with the Permitted Purpose') + '. This clause caps the amount that may be claimed; it does not exclude the right to claim, since a clause that absolutely restricts a party from enforcing its legal rights risks being void under section 29 of the Contracts Act 1950.'
          ]});
        }

        clauses.push(
          { h: 'Announcements', body: [
            'The existence and terms of this Agreement are confidential and shall not be disclosed to any third party without the other Party\'s prior written consent. No Party shall make any public announcement or issue any circular about this Agreement without the other Party\'s prior written approval, save as required by law or a competent authority.',
            'The Receiving Party shall not, without the Disclosing Party\'s prior written consent, reveal that the Permitted Purpose is or was under consideration, that negotiations are or were taking place, their status or progress, or that Confidential Information has been provided, save as required by law or a competent authority.'
          ]},
          { h: 'General', body: [
            { lead: 'Each Party represents and warrants to the other that:', items: [
              'it has the power to execute, deliver and perform its obligations under this Agreement;',
              'this Agreement is its valid and legally binding obligation, enforceable in accordance with its terms; and',
              'executing, delivering and performing this Agreement will not contravene any law, regulation or authorisation to which it is subject.'
            ]},
            'This Agreement creates no right enforceable by anyone who is not a party to it.',
            'Each provision of this Agreement is severable. If any provision becomes invalid, illegal or unenforceable, the validity, legality and enforceability of the remaining provisions is not affected.',
            'All notices must be in writing and in English, delivered personally, by post, or by email to the address or email recorded for the Party, or as later updated. The primary mode of communication shall be by ' + blank(a.commsMode, 'email') + '.',
            'This Agreement may be signed in counterparts, including by electronic signature where permitted by law, and all counterparts together constitute one instrument.',
            'All Confidential Information relating to the Permitted Purpose remains the property of the Disclosing Party at all times. The Receiving Party acknowledges that neither it nor its Affiliates or Representatives acquire any right, title, interest or licence in the Confidential Information, or in any intellectual property embodied in it, by implication or otherwise.',
            'No licence, express or implied, in the Confidential Information is granted other than as authorised by this Agreement.',
            'Nothing in this Agreement creates or implies a partnership, joint venture, fiduciary relationship or agency between the Parties, nor authorises either Party to bind the other.',
            'Neither this Agreement nor its benefit may be assigned, in whole or in part, without the other Party\'s prior written consent, not to be unreasonably withheld or delayed. A Party may, however, assign this Agreement to an Affiliate or to a successor in connection with a merger, amalgamation, reorganisation, or sale of substantially all of its business or assets, provided the assignee is not a direct competitor of the other Party and the assigning Party gives prompt written notice of the assignment.',
            'Each Party bears its own costs of preparing, executing and implementing this Agreement, and stamp duty is borne equally by both Parties. This Agreement should be stamped within 30 days of execution: under section 52 of the Stamp Act 1949, an unstamped instrument may be inadmissible in evidence.',
            'This Agreement contains all the terms, representations and warranties between the Parties on the matters it deals with, and supersedes all prior discussions and agreements on the same subject matter.'
          ]}
        );

        var disputeBody = [
          'This Agreement is governed by, and construed in accordance with, the laws of Malaysia.',
          'Any dispute arising out of or connected with this Agreement, including any question about its existence, validity or termination, is subject to the exclusive jurisdiction of the Malaysian courts, without prejudice to the Parties\' ability to agree in writing to refer a dispute to arbitration, mediation or another form of alternative dispute resolution.'
        ];
        if (arb) {
          disputeBody.push('Any dispute arising out of or connected with this Agreement shall instead be referred to and finally resolved by arbitration administered by the Asian International Arbitration Centre (AIAC) under the AIAC Arbitration Rules in force at the time. The seat of arbitration is Kuala Lumpur, Malaysia, the tribunal is a sole arbitrator, the language of the arbitration is ' + blank(a.arbitrationLanguage, 'English') + ', and the award is final and binding.');
        }
        disputeBody.push('Nothing in this Agreement prevents either Party from seeking interim or injunctive relief from a court of competent jurisdiction at any time, and doing so is not a waiver of the right to arbitrate or to pursue any other agreed form of dispute resolution.');
        clauses.push({ h: 'Governing Law and Dispute Resolution', body: disputeBody });

        return agreement({
          title: 'Business Partnership Non-Disclosure Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>' + (a.p1RegNo ? ' (No. ' + esc(a.p1RegNo) + ')' : '') + ', ' + blank(a.p1Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType1 + ' at ' + blank(a.p1Address) + ' ("Party 1"); and',
            '<strong>' + blank(a.p2Name) + '</strong>' + (a.p2RegNo ? ' (No. ' + esc(a.p2RegNo) + ')' : '') + ', ' + blank(a.p2Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType2 + ' at ' + blank(a.p2Address) + ' ("Party 2"),',
            '(collectively, the "Parties" and each, a "Party").'
          ],
          recitals: [
            blank(a.p1Business),
            blank(a.p2Business),
            'The Parties are desirous to use the Confidential Information solely to evaluate and discuss ' + blank(a.purpose) + ', and for no other business or commercial activity (the "Permitted Purpose").',
            'In connection with the Permitted Purpose, each Party may disclose Confidential Information to the other. Each Party will be a "Disclosing Party" for Confidential Information it discloses, and a "Receiving Party" for Confidential Information it receives, and the Parties agree to protect each other\'s Confidential Information on the terms of this Agreement.',
            'Each Party acknowledges that it receives good and valuable consideration under this Agreement, being the other Party\'s agreement to disclose its Confidential Information and to be bound by the mutual obligations in this Agreement, and each Party acknowledges the sufficiency of that consideration.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'Authorised signatory, Party 1' },
            { name: blank(a.p2Name), role: 'Authorised signatory, Party 2' }
          ]
        });
      }
    },

    /* ======================================================= investor NDA == */
    'nda-investor': {
      title: 'Investor NDA',
      description: 'For a company sharing information with a prospective investor. Lets the investor brief bona fide co-investors, keeps its freedom to back other businesses, and time-limits non-use so it is not an indirect restraint of trade.',
      steps: [
        { title: 'The investor (Party 1)', fields: [
          { key: 'p1Name', label: 'Investor name / company', type: 'text', required: true },
          { key: 'p1RegNo', label: 'Company registration no.', type: 'text' },
          { key: 'p1Address', label: 'Registered address', type: 'textarea', required: true },
          { key: 'p1Business', label: "What the investor does", type: 'textarea', required: true, placeholder: 'e.g. Party 1 is a real estate investment holding company.' }
        ]},
        { title: 'The company (Party 2)', fields: [
          { key: 'p2Name', label: 'Company name', type: 'text', required: true },
          { key: 'p2RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p2Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p2AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business']], value: 'registered address' },
          { key: 'p2Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p2Business', label: "What the company does, and why it is raising", type: 'textarea', required: true, placeholder: 'e.g. Party 2 is a technology start-up developing a mobile application, and is seeking investment from Party 1 to fund product development.' }
        ]},
        { title: 'The transaction', fields: [
          { key: 'purpose', label: 'The investment being explored (the Permitted Purpose)', type: 'textarea', required: true, placeholder: 'e.g. a potential investment by Party 1 in Party 2 by way of a convertible loan or a subscription for new shares', help: 'Name the type of investment if it is known.' },
          { key: 'businessDayCity', label: 'City used to define a Business Day', type: 'text', value: 'Kuala Lumpur' },
          { key: 'effectiveDate', label: 'Effective date', type: 'date', required: true },
          { key: 'commsMode', label: 'Primary mode of communication for notices', type: 'select', options: [['email', 'Email'], ['post', 'Post'], ['personal delivery', 'Personal delivery']], value: 'email' }
        ]},
        { title: 'Term and termination', fields: [
          { key: 'termYears', label: 'Term of the Agreement', type: 'select', options: [['1', '1 year'], ['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3' },
          { key: 'terminationNoticeDays', label: 'Termination for convenience, notice period', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '7' },
          { key: 'cureDays', label: 'Days to remedy a material breach before termination', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'survivalYears', label: 'Non-use of ordinary Confidential Information survives for', type: 'select', options: [['3', '3 years, the template default'], ['5', '5 years, for highly sensitive commercial or financial information']], value: '3', help: 'Trade secrets stay protected for as long as they remain trade secrets. Time-limiting the rest guards against an indirect restraint of trade under section 28 of the Contracts Act 1950.' },
          { key: 'destructionDays', label: 'Days to return or destroy information after a request', type: 'select', options: [['14', '14 days'], ['30', '30 days'], ['60', '60 days']], value: '30' }
        ]},
        { title: 'Co-investors and personal data', fields: [
          { key: 'coInvestorNda', label: 'What must a co-investor sign before the investor can brief them?', type: 'select', options: [['nda', 'A separate NDA'], ['undertaking', 'A written confidentiality undertaking is enough']], value: 'nda' },
          { key: 'breachNoticeHours', label: 'Security incident notification window', type: 'select', options: [['24', '24 hours, for highly sensitive personal data'], ['48', '48 hours'], ['72', '72 hours, PDPC\'s recommended default']], value: '72' }
        ]},
        { title: 'Remedies and liability', fields: [
          { key: 'includeLiquidatedDamages', label: 'Include a liquidated damages clause for breach of confidentiality?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the general remedies clause only']], value: 'yes' },
          { key: 'liquidatedDamagesAmount', label: 'Liquidated damages amount (RM)', type: 'number' },
          { key: 'includeLiabilityCap', label: 'Include a limitation of liability clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No']], value: 'yes' },
          { key: 'liabilityCapAmount', label: 'Liability cap (RM), or leave blank to cap at consideration paid under the Permitted Purpose', type: 'number' }
        ]},
        { title: 'Dispute resolution', fields: [
          { key: 'includeArbitration', label: 'Include an AIAC arbitration clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the Malaysian courts only']], value: 'no' },
          { key: 'arbitrationLanguage', label: 'Language of the arbitration', type: 'text', value: 'English' }
        ]}
      ],
      render: function (a) {
        var years = Number(a.termYears) || 3;
        var survival = Number(a.survivalYears) || 3;
        var addrType2 = a.p2AddressType || 'registered address';
        var lqd = a.includeLiquidatedDamages !== 'no';
        var cap = a.includeLiabilityCap !== 'no';
        var arb = a.includeArbitration === 'yes';
        var coInv = a.coInvestorNda === 'undertaking'
          ? 'a written confidentiality undertaking no less restrictive than this Agreement'
          : 'a separate Non-Disclosure Agreement no less restrictive than this Agreement';

        var clauses = [
          { h: 'Interpretation', body: [
            { lead: 'In this Agreement, unless the subject or context otherwise requires, the following words and expressions shall have the following meanings:', items: [
              '<strong>"Affiliates"</strong> means, in relation to a Party, any entity that directly or indirectly Controls, is Controlled by, or is under common Control with that Party.',
              '<strong>"Business Day"</strong> means a day (other than Saturday, Sunday or public holiday) on which banks are open for business in ' + blank(a.businessDayCity, 'Kuala Lumpur') + '.',
              '<strong>"Company"</strong> means Party 2.',
              '<strong>"Confidential Information"</strong> has the meaning given to it in Clause 3.1.',
              '<strong>"Controls"</strong> means the possession, directly or indirectly, of the power to direct or cause the direction of the management or policies of an entity.',
              '<strong>"Disclosing Party"</strong> means a Party in respect of Confidential Information disclosed by or on behalf of that Party.',
              '<strong>"Effective Date"</strong> means the date of this Agreement.',
              '<strong>"Investor"</strong> means Party 1.',
              '<strong>"Permitted Purpose"</strong> has the meaning given in the Background above.',
              '<strong>"Personal Data"</strong> has the meaning given to it in Clause 5.1.',
              '<strong>"Potential Co-Investors"</strong> means bona fide third parties, including funds and strategic investors, with whom the Investor is discussing a possible co-investment or syndication in respect of the Permitted Purpose.',
              '<strong>"Receiving Party"</strong> means a Party in respect of Confidential Information received by or on behalf of that Party.',
              '<strong>"Representatives"</strong> means, in relation to a Party, its and its Affiliates\' directors, officers, employees, professional advisers, consultants, contractors and agents who have a strict need to know the Confidential Information for the Permitted Purpose.',
              '<strong>"Security Incident"</strong> means any actual or reasonably suspected unauthorised access, acquisition, disclosure, loss, misuse, alteration, destruction or compromise of Confidential Information (including Personal Data), or any event materially affecting its confidentiality, integrity or availability.',
              '<strong>"Trade Secret"</strong> means any Confidential Information that derives independent economic value, actual or potential, from not being generally known to, and not being readily ascertainable through proper means by, another person who could obtain economic value from its disclosure or use, and which is the subject of reasonable efforts by the Disclosing Party to keep it secret.'
            ]},
            'The headings in this Agreement are for convenience only and do not affect its construction or interpretation.',
            'Words importing the singular include the plural and vice versa, words importing any gender include any gender, words importing persons include bodies corporate and unincorporated, and references to time mean Malaysia time.'
          ]},
          { h: 'Term and Termination', body: [
            'This Agreement commences on the Effective Date and remains in effect for ' + years + ' year' + (years === 1 ? '' : 's') + ', unless terminated earlier under Clause 2.2.',
            'Either Party may terminate this Agreement for convenience by giving the other Party ' + a.terminationNoticeDays + ' days\' written notice. A Party may terminate immediately by written notice if the other Party commits a material breach which, where capable of remedy, is not remedied within ' + a.cureDays + ' days after written notice requiring remedy.',
            { lead: 'The confidentiality and non-use obligations in this Agreement survive termination or expiry and continue to apply:', items: [
              'in respect of Confidential Information that constitutes a Trade Secret, for so long as it retains its character as a Trade Secret; and',
              'in respect of all other Confidential Information, for ' + survival + ' years from the date that information was disclosed. This time limit is deliberate: an indefinite non-use obligation on a broadly defined body of information risks being treated as an indirect restraint of trade under section 28 of the Contracts Act 1950, particularly where the Investor operates in the same or an adjacent sector.'
            ]}
          ]},
          { h: 'Confidentiality', body: [
            '"Confidential Information" refers to any information, whether oral, written, electronic or in other tangible form, including intellectual property, patents and patent applications, trade secrets, proprietary and confidential information, ideas, techniques, designs, works of authorship, models, inventions, know-how, processes, apparatus, equipment, algorithms, software, data sets and formulae, and any other non-public information relating to the Parties\' current, future or proposed products or services, including research and development, technical and engineering data, financial and operational information, customer and supplier lists, investor and employee information, business and contractual relationships, forecasts, market research, and business or marketing strategies, whether or not marked confidential at the time of disclosure, and which:',
            { lead: '', items: [
              'is designated as confidential in writing;',
              'is disclosed in circumstances of confidence, including correspondence provided by or entered into with clients of the Parties; and/or',
              'would be understood by the Parties, exercising reasonable business judgement, to be confidential.'
            ]},
            'The Receiving Party shall use the Confidential Information solely for the Permitted Purpose and shall not use, access or apply it, directly or indirectly, for any other purpose. Nothing in this Agreement prevents the Receiving Party from using its general knowledge, skills and experience, not specific to or derived from the Confidential Information, in the ordinary course of its business, including, where the Receiving Party is the Investor, the evaluation of other investment opportunities.',
            '"Confidential Obligation" refers to each Party\'s acknowledgement that the Confidential Information provided is disclosed on terms of strict confidentiality, and its undertaking to keep it confidential and prevent its disclosure during the term of this Agreement.',
            { lead: 'The Receiving Party agrees to:', items: [
              'use the highest care and discretion to avoid disclosure, publication or dissemination of the Confidential Information, protecting it with at least the same degree of care it uses for its own confidential information, and in no case less than reasonable care;',
              'use the Confidential Information only for the Permitted Purpose;',
              'establish and maintain proper security measures to safeguard the Disclosing Party\'s Confidential Information and prevent unauthorised access, use, copying or disclosure;',
              'establish and maintain proper computer and internet usage policies to mitigate possible data breaches; and',
              'immediately notify the Disclosing Party of any suspected or actual breach of the confidentiality undertakings in this Agreement, and provide reasonable assistance, at the Disclosing Party\'s cost, to remedy or prevent further unauthorised use or disclosure.'
            ]},
            { lead: 'Without limiting the above, the Receiving Party must not, and must ensure its Representatives do not, directly or indirectly use the Disclosing Party\'s Confidential Information for any purpose other than the Permitted Purpose, including to:', items: [
              'obtain any commercial, competitive, financial or strategic advantage for itself or a third party outside the Permitted Purpose;',
              'develop, improve, procure, tender for, test, manufacture, market, sell or commercialise any product or service that competes with, is substitutable for, or materially overlaps with the Disclosing Party\'s products or services, to the extent that activity uses, relies on or is informed by the Confidential Information; and/or',
              'solicit, approach or deal with the Disclosing Party\'s customers, suppliers, bidders, investors, partners or personnel using the Disclosing Party\'s Confidential Information.'
            ]},
            'This obligation applies even where the use involves no disclosure, and survives termination or expiry of this Agreement.',
            { lead: 'The Receiving Party may disclose Confidential Information to its Representatives and, where the Receiving Party is the Investor, to Potential Co-Investors, strictly on a need-to-know basis for the Permitted Purpose, provided that:', items: [
              'the Potential Co-Investors are informed that the information is confidential; and',
              'the Potential Co-Investors are bound by ' + coInv + '.'
            ]},
            { lead: 'Otherwise, the Receiving Party must not disclose Confidential Information to any person unless required by law or a court or government agency of competent jurisdiction, provided that:', items: [
              'the Receiving Party gives the Disclosing Party reasonable prior written notice of the request for disclosure;',
              'the Receiving Party makes a reasonable effort to obtain, or to help the Disclosing Party obtain, a protective order limiting the disclosure or restricting its use; and',
              'the Receiving Party discloses only the portion strictly required, and immediately informs the Disclosing Party once disclosure has been made.'
            ]},
            'Confidential Information shall not be reproduced except as required to accomplish the Permitted Purpose. Any reproduction remains the property of the Disclosing Party and carries any confidentiality notices that appear on the original, unless the Disclosing Party authorises otherwise in writing.',
            { lead: 'The Receiving Party shall implement appropriate technical and organisational measures to protect Confidential Information, and in particular shall not, other than in connection with the Permitted Purpose and with the Disclosing Party\'s prior written consent:', items: [
              'forward Confidential Information to personal email accounts or other personal electronic storage;',
              'screenshot, record or save Confidential Information to a personal device; or',
              'install the Parties\' applications, or download Confidential Information, on a personal device.'
            ]},
            'The Receiving Party may disclose Confidential Information only to Affiliates and Representatives with a genuine need to know it for the Permitted Purpose and who are bound by confidentiality obligations no less strict than this Agreement, and is responsible for any breach by its Affiliates, Representatives and Potential Co-Investors. At minimum its measures include need-to-know access approvals, access revocation when no longer required, secure storage, encryption in transit and, where appropriate, at rest, multi-factor authentication for remote or privileged access, and secure disposal when the information is no longer required.',
            'Unless the Parties agree otherwise, on termination or expiry, or on the Disclosing Party\'s written request, the Receiving Party shall return or destroy all Confidential Information within ' + a.destructionDays + ' days and confirm in writing, signed by an authorised representative, that it has done so. On completion of the Permitted Purpose, the Receiving Party shall destroy all Confidential Information with immediate effect, whether held electronically or in hard copy.',
            'The confidentiality and non-use obligations in this Agreement continue to apply after termination and after completion of the Permitted Purpose.'
          ]},
          { h: 'Exclusions', body: [
            { lead: 'The obligations in this Agreement do not apply to information that:', items: [
              'was already known to the Receiving Party before disclosure, as shown by written records;',
              'is or becomes publicly known through no wrongful act of the Receiving Party;',
              'is rightfully received from a third party without restriction and without breach of this Agreement;',
              'is independently developed by the Receiving Party without reference to the Disclosing Party\'s Confidential Information, as shown by written records; or',
              'is approved for release by the Disclosing Party\'s written authorisation.'
            ]},
            'Where the Receiving Party is the Investor, nothing in this Agreement restricts the Investor, or its Affiliates and Representatives, from evaluating, investing in, financing, advising or providing services to other businesses, including businesses that may compete with the Company, provided the Investor complies with this Agreement and does not use or disclose the Company\'s Confidential Information in breach of it.'
          ]},
          { h: 'Personal Data', body: [
            '"Personal Data" has the meaning given to that term in the Personal Data Protection Act 2010 (as amended by the Personal Data Protection (Amendment) Act 2024) and its applicable regulations and guidelines, and includes any information from which a natural person can be identified, directly or indirectly.',
            'To the extent Confidential Information includes Personal Data, each Party must comply with applicable Malaysian data protection law and implement security measures and incident handling consistent with Clause 5.3.',
            'The Receiving Party must notify the Disclosing Party promptly, and in any event within ' + a.breachNoticeHours + ' hours of becoming aware of any actual or reasonably suspected Security Incident, provide reasonable detail as it becomes available, take reasonable steps to mitigate its effect, and cooperate with the Disclosing Party\'s reasonable requests on containment, investigation, remediation and compliance. The Receiving Party shall not notify any regulator or data subject about a Security Incident unless required by law or instructed in writing by the Disclosing Party.',
            'Where a Security Incident affects, or is reasonably suspected to affect, Personal Data comprised in the Disclosing Party\'s Confidential Information, the Receiving Party must additionally take all reasonable steps to contain, investigate, remediate and prevent recurrence, and provide reasonable detail including the categories of Personal Data affected, the approximate number of data subjects or records affected, likely consequences, and steps taken or proposed.',
            'Where a Security Incident constitutes a personal data breach under Malaysian law, the Party acting as data controller must comply with the PDPA\'s notification requirements, including notifying the Commissioner as soon as practicable and, where the breach is likely to cause significant harm, notifying affected data subjects without unnecessary delay. Where the Receiving Party is a data processor for the Disclosing Party, it shall provide all reasonable assistance the Disclosing Party needs to meet its own notification obligations.',
            'Where Confidential Information includes Personal Data and is to be transferred to, accessed from, or stored in a location outside Malaysia, the transferring Party shall ensure the transfer complies with applicable Malaysian law governing cross-border transfers of personal data.'
          ]},
          { h: 'Remedies', body: (function () {
            var body = [
              'Each Party acknowledges that a breach of this Agreement may cause irreparable harm for which monetary damages alone would be inadequate, and the non-breaching Party is entitled to seek injunctive relief in addition to any other remedy available at law or in equity.',
              'The breaching Party shall indemnify the non-breaching Party against all losses, damages, liabilities, penalties, claims and reasonable legal costs, on a solicitor-client basis, arising out of or in connection with any breach of this Agreement by the breaching Party or its Representatives, including any unauthorised use or disclosure of Confidential Information.'
            ];
            if (lqd) body.push('Without prejudice to any other right or remedy, if the Receiving Party breaches Clause 3, it shall pay the Disclosing Party ' + rm(a.liquidatedDamagesAmount) + ' as liquidated damages and not as a penalty, being a genuine pre-estimate of the loss the Disclosing Party would likely suffer, assessed at the date of this Agreement. This does not limit the Disclosing Party\'s right to injunctive relief or indemnification above. Under section 75 of the Contracts Act 1950, the court is not bound by this stipulated sum and will award what it considers reasonable compensation, so the amount should be proportionate to the loss that could reasonably be anticipated.');
            return body;
          })() }
        ];

        if (cap) {
          clauses.push({ h: 'Limitation of Liability', body: [
            'Subject to the indemnity above, the aggregate liability of either Party under or in connection with this Agreement, whether in contract, tort (including negligence), breach of statutory duty or otherwise, shall not exceed ' + (a.liabilityCapAmount ? rm(a.liabilityCapAmount) : 'the total consideration paid or payable between the Parties in connection with the Permitted Purpose') + '. This clause caps the amount that may be claimed; it does not exclude the right to claim, since a clause that absolutely restricts a party from enforcing its legal rights risks being void under section 29 of the Contracts Act 1950.'
          ]});
        }

        clauses.push(
          { h: 'Announcements', body: [
            'The existence and terms of this Agreement are confidential and shall not be disclosed to any third party without the other Party\'s prior written consent. No Party shall make any public announcement or issue any circular about this Agreement without the other Party\'s prior written approval, save as required by law or a competent authority.',
            'The Receiving Party shall not, without the Disclosing Party\'s prior written consent, reveal that the Permitted Purpose is or was under consideration, that negotiations are or were taking place, their status or progress, or that Confidential Information has been provided, save as required by law or a competent authority.'
          ]},
          { h: 'General', body: [
            { lead: 'Each Party represents and warrants to the other that:', items: [
              'it has the power to execute, deliver and perform its obligations under this Agreement;',
              'this Agreement is its valid and legally binding obligation, enforceable in accordance with its terms; and',
              'executing, delivering and performing this Agreement will not contravene any law, regulation or authorisation to which it is subject.'
            ]},
            'This Agreement creates no right enforceable by anyone who is not a party to it.',
            'Each provision of this Agreement is severable. If any provision becomes invalid, illegal or unenforceable, the validity, legality and enforceability of the remaining provisions is not affected.',
            'All notices must be in writing and in English, delivered personally, by post, or by email to the address or email recorded for the Party, or as later updated. The primary mode of communication shall be by ' + blank(a.commsMode, 'email') + '.',
            'This Agreement may be signed in counterparts, including by electronic signature where permitted by law, and all counterparts together constitute one instrument.',
            'All Confidential Information relating to the Permitted Purpose remains the property of the Disclosing Party at all times. The Receiving Party acknowledges that neither it nor its Affiliates or Representatives acquire any right, title, interest or licence in the Confidential Information, or in any intellectual property embodied in it, by implication or otherwise.',
            'No licence, express or implied, in the Confidential Information is granted other than as authorised by this Agreement.',
            'Nothing in this Agreement creates or implies a partnership, joint venture, fiduciary relationship or agency between the Parties, nor authorises either Party to bind the other.',
            'Neither this Agreement nor its benefit may be assigned, in whole or in part, without the other Party\'s prior written consent, not to be unreasonably withheld or delayed.',
            'Each Party bears its own costs of preparing, executing and implementing this Agreement, and stamp duty is borne equally by both Parties. This Agreement should be stamped within 30 days of execution: under section 52 of the Stamp Act 1949, an unstamped instrument may be inadmissible in evidence.',
            'This Agreement contains all the terms, representations and warranties between the Parties on the matters it deals with, and supersedes all prior discussions and agreements on the same subject matter.'
          ]}
        );

        var disputeBody = [
          'This Agreement is governed by, and construed in accordance with, the laws of Malaysia.',
          'Any dispute arising out of or connected with this Agreement, including any question about its existence, validity or termination, is subject to the exclusive jurisdiction of the Malaysian courts, without prejudice to the Parties\' ability to agree in writing to refer a dispute to arbitration, mediation or another form of alternative dispute resolution.'
        ];
        if (arb) {
          disputeBody.push('Any dispute arising out of or connected with this Agreement shall instead be referred to and finally resolved by arbitration administered by the Asian International Arbitration Centre (AIAC) under the AIAC Arbitration Rules in force at the time. The seat of arbitration is Kuala Lumpur, Malaysia, the tribunal is a sole arbitrator, the language of the arbitration is ' + blank(a.arbitrationLanguage, 'English') + ', and the award is final and binding.');
        }
        disputeBody.push('Nothing in this Agreement prevents either Party from seeking interim or injunctive relief from a court of competent jurisdiction at any time, and doing so is not a waiver of the right to arbitrate or to pursue any other agreed form of dispute resolution.');
        clauses.push({ h: 'Governing Law and Dispute Resolution', body: disputeBody });

        return agreement({
          title: 'Investor Non-Disclosure Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>' + (a.p1RegNo ? ' (No. ' + esc(a.p1RegNo) + ')' : '') + ', a company incorporated in Malaysia with a registered address at ' + blank(a.p1Address) + ' ("Party 1", the "Investor"); and',
            '<strong>' + blank(a.p2Name) + '</strong>' + (a.p2RegNo ? ' (No. ' + esc(a.p2RegNo) + ')' : '') + ', ' + blank(a.p2Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType2 + ' at ' + blank(a.p2Address) + ' ("Party 2", the "Company"),',
            '(collectively, the "Parties" and each, a "Party").'
          ],
          recitals: [
            blank(a.p1Business),
            blank(a.p2Business),
            'The Parties wish to explore a potential investment and/or financing transaction involving the Company, which may include discussions, evaluation, negotiation and due diligence in relation to ' + blank(a.purpose) + ' (the "Permitted Purpose").',
            'In connection with the Permitted Purpose, each Party may disclose Confidential Information to the other. Each Party will be a "Disclosing Party" for Confidential Information it discloses, and a "Receiving Party" for Confidential Information it receives, and the Parties agree to protect each other\'s Confidential Information on the terms of this Agreement.',
            'Each Party acknowledges that it receives good and valuable consideration under this Agreement, being the other Party\'s agreement to disclose its Confidential Information and to be bound by the mutual obligations in this Agreement, and each Party acknowledges the sufficiency of that consideration.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'Authorised signatory, the Investor' },
            { name: blank(a.p2Name), role: 'Authorised signatory, the Company' }
          ]
        });
      }
    },

    /* ============================================ non-circumvention NDA == */
    'nda-non-circumvention': {
      title: 'Non-Circumvention NDA',
      description: 'Confidentiality plus a non-circumvention covenant, for introductions, referrals and joint venture talks where one side introduces the other to contacts it originated.',
      steps: [
        { title: 'First party', fields: [
          { key: 'p1Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p1RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p1Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p1AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p1Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p1Business', label: "What Party 1 does", type: 'textarea', required: true, placeholder: 'e.g. Party 1 is a real estate investment holding company.' }
        ]},
        { title: 'Second party', fields: [
          { key: 'p2Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p2RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p2Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p2AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p2Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p2Business', label: "What Party 2 does", type: 'textarea', required: true, placeholder: 'e.g. Party 2 is engaged in the acquisition, holding, marketing and disposal of land and development projects.' }
        ]},
        { title: 'The discussions', fields: [
          { key: 'purpose', label: 'What the discussions are about', type: 'textarea', required: true, placeholder: 'e.g. introducing Party 2 to landowners and investors for a joint development', help: 'Be as precise as you can. The non-circumvention covenant is measured against this.' },
          { key: 'businessDayCity', label: 'City used to define a Business Day', type: 'text', value: 'Kuala Lumpur' },
          { key: 'effectiveDate', label: 'Effective date', type: 'date', required: true },
          { key: 'commsMode', label: 'Primary mode of communication for notices', type: 'select', options: [['email', 'Email'], ['post', 'Post'], ['personal delivery', 'Personal delivery']], value: 'email' }
        ]},
        { title: 'Term and non-circumvention period', fields: [
          { key: 'termYears', label: 'Term of the Agreement', type: 'select', options: [['1', '1 year'], ['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3' },
          { key: 'terminationNoticeDays', label: 'Termination for convenience, notice period', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '7' },
          { key: 'cureDays', label: 'Days to remedy a material breach before termination', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'survivalYears', label: 'Confidentiality survives for', type: 'select', options: [['2', '2 years from disclosure'], ['3', '3 years from disclosure'], ['5', '5 years from disclosure']], value: '3' },
          { key: 'ncYears', label: 'Non-circumvention period after the Agreement ends', type: 'select', options: [['2', '2 years'], ['3', '3 years']], value: '2', help: 'A non-circumvention covenant is a restraint of trade risk under section 28 of the Contracts Act 1950 if it runs too long. Two to three years is proportionate for most introductions.' },
          { key: 'approachDays', label: 'Business Days to report an incoming approach from an introduced contact', type: 'select', options: [['2', '2 Business Days'], ['3', '3 Business Days'], ['5', '5 Business Days']], value: '2' },
          { key: 'destructionDays', label: 'Days to return or destroy information after a request', type: 'select', options: [['14', '14 days'], ['30', '30 days'], ['60', '60 days']], value: '30' }
        ]},
        { title: 'Personal data and security', fields: [
          { key: 'breachNoticeHours', label: 'Security incident notification window', type: 'select', options: [['24', '24 hours, for highly sensitive personal data'], ['48', '48 hours'], ['72', '72 hours, PDPC\'s recommended default']], value: '72' }
        ]},
        { title: 'Remedies and liability', fields: [
          { key: 'includeLiquidatedDamages', label: 'Include a liquidated damages clause for breach of confidentiality?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the general remedies clause only']], value: 'yes' },
          { key: 'liquidatedDamagesAmount', label: 'Liquidated damages amount (RM)', type: 'number' },
          { key: 'includeLiabilityCap', label: 'Include a limitation of liability clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No']], value: 'yes' },
          { key: 'liabilityCapAmount', label: 'Liability cap (RM), or leave blank to cap at consideration paid under the Permitted Purpose', type: 'number' }
        ]},
        { title: 'Dispute resolution', fields: [
          { key: 'includeArbitration', label: 'Include an AIAC arbitration clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the Malaysian courts only']], value: 'no' },
          { key: 'arbitrationLanguage', label: 'Language of the arbitration', type: 'text', value: 'English' }
        ]}
      ],
      render: function (a) {
        var years = Number(a.termYears) || 3;
        var survival = Number(a.survivalYears) || 3;
        var nc = Number(a.ncYears) || 2;
        var addrType1 = a.p1AddressType || 'registered address';
        var addrType2 = a.p2AddressType || 'registered address';
        var lqd = a.includeLiquidatedDamages !== 'no';
        var cap = a.includeLiabilityCap !== 'no';
        var arb = a.includeArbitration === 'yes';

        var clauses = [
          { h: 'Interpretation', body: [
            { lead: 'In this Agreement, unless the subject or context otherwise requires, the following words and expressions shall have the following meanings:', items: [
              '<strong>"Affiliates"</strong> means, in relation to a Party, any entity that directly or indirectly Controls, is Controlled by, or is under common Control with that Party.',
              '<strong>"Business Day"</strong> means a day (other than Saturday, Sunday or public holiday) on which banks are open for business in ' + blank(a.businessDayCity, 'Kuala Lumpur') + '.',
              '<strong>"Confidential Information"</strong> has the meaning given to it in Clause 3.1.',
              '<strong>"Controls"</strong> means the possession, directly or indirectly, of the power to direct or cause the direction of the management or policies of an entity.',
              '<strong>"Disclosing Party"</strong> means a Party in respect of Confidential Information disclosed by or on behalf of that Party.',
              '<strong>"Effective Date"</strong> means the date of this Agreement.',
              '<strong>"Introduced Contacts"</strong> means any client, customer, supplier, manufacturer, investor, adviser, business associate, partner or other contact first disclosed or introduced by the Disclosing Party to the Receiving Party in connection with the Permitted Purpose.',
              '<strong>"Non-Circumvention Period"</strong> means the period from the Effective Date until ' + nc + ' years after the termination or expiry of this Agreement.',
              '<strong>"Permitted Purpose"</strong> has the meaning given in the Background above.',
              '<strong>"Personal Data"</strong> has the meaning given to it in Clause 6.1.',
              '<strong>"Receiving Party"</strong> means a Party in respect of Confidential Information received by or on behalf of that Party.',
              '<strong>"Representatives"</strong> means, in relation to a Party, its and its Affiliates\' directors, officers, employees, professional advisers, consultants, contractors and agents who have a strict need to know the Confidential Information for the Permitted Purpose.',
              '<strong>"Security Incident"</strong> means any actual or reasonably suspected unauthorised access, acquisition, disclosure, loss, misuse, alteration, destruction or compromise of Confidential Information (including Personal Data), or any event materially affecting its confidentiality, integrity or availability.'
            ]},
            'The headings in this Agreement are for convenience only and do not affect its construction or interpretation.',
            'Words importing the singular include the plural and vice versa, words importing any gender include any gender, words importing persons include bodies corporate and unincorporated, and references to time mean Malaysia time.'
          ]},
          { h: 'Term and Termination', body: [
            'This Agreement commences on the Effective Date and remains in effect for ' + years + ' year' + (years === 1 ? '' : 's') + ', unless terminated earlier under Clause 2.2.',
            'Either Party may terminate this Agreement for convenience by giving the other Party ' + a.terminationNoticeDays + ' days\' written notice. A Party may terminate immediately by written notice if the other Party commits a material breach which, where capable of remedy, is not remedied within ' + a.cureDays + ' days after written notice requiring remedy.',
            { lead: 'The confidentiality and non-circumvention obligations survive termination or expiry as follows:', items: [
              'the confidentiality obligations in Clause 3 continue for ' + survival + ' years from the date of disclosure, save that for Confidential Information that constitutes a trade secret they continue for as long as the information retains that character; and',
              'the non-circumvention obligations in Clause 5 continue throughout the Non-Circumvention Period.'
            ]}
          ]},
          { h: 'Confidentiality', body: [
            '"Confidential Information" refers to any information, whether oral, written, electronic or in other tangible form, including patents and patent applications, trade secrets, proprietary and confidential information, ideas, techniques, designs, works of authorship, models, inventions, know-how, pricing, costs, processes, apparatus, equipment, algorithms, software, data sets and formulae, and any other non-public information relating to the Parties\' current, future or proposed products or services, including research and development, technical and engineering data, financial and operational information, customer and supplier lists, investor and employee information, business and contractual relationships, forecasts, market research, and business or marketing strategies, whether or not marked confidential at the time of disclosure, and which:',
            { lead: '', items: [
              'is designated as confidential in writing;',
              'is disclosed in circumstances of confidence, including correspondence provided by or entered into with clients of the Parties; and/or',
              'would be understood by the Parties, exercising reasonable business judgement, to be confidential.'
            ]},
            '"Confidential Obligation" refers to each Party\'s acknowledgement that the Confidential Information provided is disclosed on terms of strict confidentiality, and its undertaking to keep it confidential and prevent its disclosure during the term of this Agreement.',
            { lead: 'The Receiving Party agrees to:', items: [
              'use the highest care and discretion to avoid disclosure, publication or dissemination of the Confidential Information, protecting it with at least the same degree of care it uses for its own confidential information, and in no case less than reasonable care;',
              'use the Confidential Information only for the Permitted Purpose;',
              'establish and maintain proper security measures to safeguard the Disclosing Party\'s Confidential Information and prevent unauthorised access, use, copying or disclosure;',
              'establish and maintain proper computer and internet usage policies to mitigate possible data breaches; and',
              'immediately notify the Disclosing Party of any suspected or actual breach of the confidentiality undertakings in this Agreement.'
            ]},
            { lead: 'Without limiting the above, the Receiving Party must not, and must ensure its Representatives do not, directly or indirectly use the Disclosing Party\'s Confidential Information for any purpose other than the Permitted Purpose, including to:', items: [
              'obtain any commercial, competitive, financial or strategic advantage for itself or a third party outside the Permitted Purpose;',
              'develop, improve, procure, tender for, test, manufacture, market, sell or commercialise any product or service that competes with, is substitutable for, or materially overlaps with the Disclosing Party\'s products or services, to the extent that activity uses, relies on or is informed by the Confidential Information; and/or',
              'solicit, approach or deal with the Disclosing Party\'s customers, suppliers, bidders, investors, partners or personnel using the Disclosing Party\'s Confidential Information.'
            ]},
            'This obligation applies even where the use involves no disclosure, and survives termination or expiry of this Agreement.',
            'The Receiving Party may disclose Confidential Information to its Representatives strictly on a need-to-know basis for the Permitted Purpose, provided they are bound by confidentiality obligations no less restrictive than this Agreement, whether by contract, professional duty or otherwise. The Receiving Party shall procure that each Representative complies with this Agreement as if a party to it, and remains liable for any breach by them.',
            { lead: 'Otherwise, the Receiving Party must not disclose Confidential Information to any person unless required by law or a court or government agency of competent jurisdiction, provided that:', items: [
              'the Receiving Party gives the Disclosing Party reasonable prior written notice of the request for disclosure;',
              'the Receiving Party makes a reasonable effort to obtain, or to help the Disclosing Party obtain, a protective order limiting the disclosure or restricting its use; and',
              'the Receiving Party discloses only the portion strictly required, and immediately informs the Disclosing Party once disclosure has been made.'
            ]},
            'Confidential Information shall not be reproduced except as required to accomplish the Permitted Purpose. Any reproduction remains the property of the Disclosing Party and carries any confidentiality notices that appear on the original, unless the Disclosing Party authorises otherwise in writing.',
            { lead: 'The Receiving Party shall implement appropriate technical and organisational measures to protect Confidential Information, and in particular shall not, other than in connection with the Permitted Purpose and with the Disclosing Party\'s prior written consent:', items: [
              'forward Confidential Information to personal email accounts or other personal electronic storage;',
              'screenshot, record or save Confidential Information to a personal device; or',
              'install the Parties\' applications, or download Confidential Information, on a personal device.'
            ]},
            'The Receiving Party may disclose Confidential Information only to Affiliates and Representatives with a genuine need to know it for the Permitted Purpose and who are bound by confidentiality obligations no less strict than this Agreement, and remains responsible for their compliance. At minimum its measures include need-to-know access approvals, access revocation when no longer required, secure storage, encryption in transit and, where appropriate, at rest, multi-factor authentication for remote or privileged access, and secure disposal when the information is no longer required.',
            'Unless the Parties agree otherwise, on termination or expiry, or on the Disclosing Party\'s written request, the Receiving Party shall return or destroy all Confidential Information within ' + a.destructionDays + ' days and confirm in writing, signed by an authorised representative, that it has done so. On completion of the Permitted Purpose, the Receiving Party shall destroy all Confidential Information with immediate effect, whether held electronically or in hard copy.',
            'The confidentiality and non-use obligations in this Agreement continue to apply, in accordance with Clause 2.3, after termination and after completion of the Permitted Purpose.'
          ]},
          { h: 'Exclusions', body: [
            { lead: 'The obligations in this Agreement do not apply to information that:', items: [
              'was already known to the Receiving Party before disclosure, as shown by written records;',
              'is or becomes publicly known through no wrongful act of the Receiving Party;',
              'is rightfully received from a third party without restriction and without breach of this Agreement;',
              'is independently developed by the Receiving Party without reference to the Disclosing Party\'s Confidential Information, as shown by written records; or',
              'is approved for release by the Disclosing Party\'s written authorisation.'
            ]}
          ]},
          { h: 'Non-Circumvention', body: [
            { lead: 'During the Non-Circumvention Period, the Receiving Party shall not, and shall ensure that its Affiliates and Representatives do not, directly or indirectly circumvent, bypass, preclude or interfere with the Disclosing Party\'s involvement in any transaction, dealing or opportunity arising from or connected with the Permitted Purpose or any Introduced Contacts, including by:', items: [
              'contacting, approaching, soliciting, negotiating with, contracting with, transacting with or otherwise dealing with any Introduced Contacts, except in connection with the Permitted Purpose and with the involvement of the Disclosing Party, unless the Parties agree otherwise in writing;',
              'using any Confidential Information, including the identity, requirements, preferences, pricing, capabilities, decision-makers or contact details of the Disclosing Party, to deal with other parties; and/or',
              'assisting any third party to do any of the above.'
            ]},
            'During the Non-Circumvention Period, and without the Disclosing Party\'s prior written consent, the Receiving Party shall not contact, solicit, negotiate with, or enter into any agreement or arrangement with any Introduced Contacts in relation to any business opportunity that is the subject of or connected with the Permitted Purpose. This covenant is limited to the Non-Circumvention Period on purpose: an open-ended restriction of this kind risks being treated as a restraint of trade under section 28 of the Contracts Act 1950.',
            { lead: 'Where the Receiving Party is permitted, by the Disclosing Party\'s prior written consent or by written agreement between the Parties, to deal with Introduced Contacts for the Permitted Purpose, the Receiving Party shall:', items: [
              'notify the Disclosing Party in writing before any substantive engagement with those Introduced Contacts; and',
              'ensure the Disclosing Party is involved in, or copied on, all material communications, meetings and negotiations with them, and take no substantive step to progress the engagement otherwise than with the Disclosing Party\'s involvement.'
            ]},
            { lead: 'If any Introduced Contact approaches the Receiving Party, or any of its Affiliates or Representatives, directly in relation to the Permitted Purpose, the Receiving Party shall:', items: [
              'notify the Disclosing Party promptly, and in any event within ' + a.approachDays + ' Business Days of becoming aware of the approach; and',
              'refrain from negotiating, offering terms, exchanging substantive information, or entering into any agreement or arrangement with that Introduced Contact, beyond acknowledging receipt and maintaining goodwill, unless and until the Disclosing Party has been given a reasonable opportunity to be involved.'
            ]}
          ]},
          { h: 'Personal Data', body: [
            '"Personal Data" has the meaning given to that term in the Personal Data Protection Act 2010 (as amended by the Personal Data Protection (Amendment) Act 2024) and its applicable regulations and guidelines, and includes any information from which a natural person can be identified, directly or indirectly.',
            'To the extent Confidential Information includes Personal Data, each Party must comply with applicable Malaysian data protection law and implement security measures and incident handling consistent with Clause 6.3.',
            'The Receiving Party must notify the Disclosing Party promptly, and in any event within ' + a.breachNoticeHours + ' hours of becoming aware of any actual or reasonably suspected Security Incident, provide reasonable detail as it becomes available, take reasonable steps to mitigate its effect, and cooperate with the Disclosing Party\'s reasonable requests on containment, investigation, remediation and compliance.',
            'Where a Security Incident affects, or is reasonably suspected to affect, Personal Data comprised in the Disclosing Party\'s Confidential Information, the Receiving Party must additionally take all reasonable steps to contain, investigate, remediate and prevent recurrence, and provide reasonable detail including the categories of Personal Data affected, the approximate number of data subjects or records affected, likely consequences, and steps taken or proposed.',
            'Where a Security Incident constitutes a personal data breach under Malaysian law, the Party acting as data controller must comply with the PDPA\'s notification requirements, including notifying the Commissioner as soon as practicable and, where the breach is likely to cause significant harm, notifying affected data subjects without unnecessary delay. Where the Receiving Party is a data processor for the Disclosing Party, it shall provide all reasonable assistance the Disclosing Party needs to meet its own notification obligations.',
            'Where Confidential Information includes Personal Data and is to be transferred to, accessed from, or stored in a location outside Malaysia, the transferring Party shall ensure the transfer complies with applicable Malaysian law governing cross-border transfers of personal data.'
          ]},
          { h: 'Remedies', body: (function () {
            var body = [
              'Each Party acknowledges that a breach of this Agreement may cause irreparable harm for which monetary damages alone would be inadequate, and the non-breaching Party is entitled to seek injunctive relief in addition to any other remedy available at law or in equity.',
              'The breaching Party shall indemnify the non-breaching Party against all losses, damages, liabilities, penalties, claims and reasonable legal costs, on a solicitor-client basis, arising out of or in connection with any breach of this Agreement by the breaching Party or its Representatives, including any unauthorised use or disclosure of Confidential Information.'
            ];
            if (lqd) body.push('Without prejudice to any other right or remedy, if the Receiving Party breaches Clause 3, it shall pay the Disclosing Party ' + rm(a.liquidatedDamagesAmount) + ' as liquidated damages and not as a penalty, being a genuine pre-estimate of the loss the Disclosing Party would likely suffer, assessed at the date of this Agreement. This does not limit the Disclosing Party\'s right to injunctive relief or indemnification above. Under section 75 of the Contracts Act 1950, the court is not bound by this stipulated sum and will award what it considers reasonable compensation, so the amount should be proportionate to the loss that could reasonably be anticipated.');
            return body;
          })() },
          { h: 'No Commitment and Warranty', body: [
            'No provision of this Agreement, and no disclosure of Confidential Information, obliges either Party to proceed with the Permitted Purpose or any transaction.',
            'The Confidential Information is provided "as is". The Disclosing Party gives no representation or warranty, express or implied, as to its accuracy, completeness or reliability. Each Receiving Party agrees it shall not rely on Confidential Information as a representation or warranty and shall make its own independent assessment. Nothing in this Clause limits liability for fraud.'
          ]}
        ];

        if (cap) {
          clauses.push({ h: 'Limitation of Liability', body: [
            'Subject to the indemnity above, the aggregate liability of either Party under or in connection with this Agreement, whether in contract, tort (including negligence), breach of statutory duty or otherwise, shall not exceed ' + (a.liabilityCapAmount ? rm(a.liabilityCapAmount) : 'the total fees or consideration paid or payable between the Parties in connection with the Permitted Purpose') + '. This clause caps the amount that may be claimed; it does not exclude the right to claim, since a clause that absolutely restricts a party from enforcing its legal rights risks being void under section 29 of the Contracts Act 1950.'
          ]});
        }

        clauses.push(
          { h: 'Announcements', body: [
            'The existence and terms of this Agreement are confidential and shall not be disclosed to any third party without the other Party\'s prior written consent. No Party shall make any public announcement or issue any circular about this Agreement without the other Party\'s prior written approval, save as required by law or a competent authority.',
            'The Receiving Party shall not, without the Disclosing Party\'s prior written consent, reveal that the Permitted Purpose is or was under consideration, that negotiations are or were taking place, their status or progress, or that Confidential Information has been provided, save as required by law or a competent authority.'
          ]},
          { h: 'General', body: [
            { lead: 'Each Party represents and warrants to the other that:', items: [
              'it has the power to execute, deliver and perform its obligations under this Agreement;',
              'this Agreement is its valid and legally binding obligation, enforceable in accordance with its terms; and',
              'executing, delivering and performing this Agreement will not contravene any law, regulation or authorisation to which it is subject.'
            ]},
            'This Agreement creates no right enforceable by anyone who is not a party to it.',
            'Each provision of this Agreement is severable. If any provision becomes invalid, illegal or unenforceable, the validity, legality and enforceability of the remaining provisions is not affected.',
            'All notices must be in writing and in English, delivered personally, by post, or by email to the address or email recorded for the Party, or as later updated. The primary mode of communication shall be by ' + blank(a.commsMode, 'email') + '.',
            'This Agreement may be signed in counterparts, including by electronic signature where permitted by law, and all counterparts together constitute one instrument.',
            'All Confidential Information relating to the Permitted Purpose remains the property of the Disclosing Party at all times. The Receiving Party acknowledges that neither it nor its Affiliates or Representatives acquire any right, title, interest or licence in the Confidential Information, or in any intellectual property embodied in it, by implication or otherwise.',
            'No licence, express or implied, in the Confidential Information is granted other than as authorised by this Agreement.',
            'Nothing in this Agreement creates or implies a partnership, joint venture, fiduciary relationship or agency between the Parties, nor authorises either Party to bind the other.',
            'Neither this Agreement nor its benefit may be assigned, in whole or in part, without the other Party\'s prior written consent, not to be unreasonably withheld or delayed. A Party may, however, assign this Agreement to an Affiliate or to a successor in connection with a merger, amalgamation, reorganisation, or sale of substantially all of its business or assets, provided the assignee is not a direct competitor of the other Party and the assigning Party gives prompt written notice of the assignment.',
            'Each Party bears its own costs of preparing, executing and implementing this Agreement, and stamp duty is borne equally by both Parties. This Agreement should be stamped within 30 days of execution: under section 52 of the Stamp Act 1949, an unstamped instrument may be inadmissible in evidence.',
            'This Agreement contains all the terms, representations and warranties between the Parties on the matters it deals with, and supersedes all prior discussions and agreements on the same subject matter.'
          ]}
        );

        var disputeBody = [
          'This Agreement is governed by, and construed in accordance with, the laws of Malaysia.',
          'Any dispute arising out of or connected with this Agreement, including any question about its existence, validity or termination, is subject to the exclusive jurisdiction of the Malaysian courts, without prejudice to the Parties\' ability to agree in writing to refer a dispute to arbitration, mediation or another form of alternative dispute resolution.'
        ];
        if (arb) {
          disputeBody.push('Any dispute arising out of or connected with this Agreement shall instead be referred to and finally resolved by arbitration administered by the Asian International Arbitration Centre (AIAC) under the AIAC Arbitration Rules in force at the time. The seat of arbitration is Kuala Lumpur, Malaysia, the tribunal is a sole arbitrator, the language of the arbitration is ' + blank(a.arbitrationLanguage, 'English') + ', and the award is final and binding.');
        }
        disputeBody.push('Nothing in this Agreement prevents either Party from seeking interim or injunctive relief from a court of competent jurisdiction at any time, and doing so is not a waiver of the right to arbitrate or to pursue any other agreed form of dispute resolution.');
        clauses.push({ h: 'Governing Law and Dispute Resolution', body: disputeBody });

        return agreement({
          title: 'Non-Circumvention Non-Disclosure Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>' + (a.p1RegNo ? ' (No. ' + esc(a.p1RegNo) + ')' : '') + ', ' + blank(a.p1Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType1 + ' at ' + blank(a.p1Address) + ' ("Party 1"); and',
            '<strong>' + blank(a.p2Name) + '</strong>' + (a.p2RegNo ? ' (No. ' + esc(a.p2RegNo) + ')' : '') + ', ' + blank(a.p2Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType2 + ' at ' + blank(a.p2Address) + ' ("Party 2"),',
            '(collectively, the "Parties" and each, a "Party").'
          ],
          recitals: [
            blank(a.p1Business),
            blank(a.p2Business),
            'The Parties intend to engage in discussions concerning ' + blank(a.purpose) + '. During these discussions, the Parties seek to ensure that confidential disclosures are protected and that neither Party is circumvented concerning introductions and opportunities it originates, including contracts, clients, suppliers, investors and business opportunities (the "Permitted Purpose").',
            'In connection with the Permitted Purpose, each Party may disclose Confidential Information to the other. Each Party will be a "Disclosing Party" for Confidential Information it discloses, and a "Receiving Party" for Confidential Information it receives, and the Parties agree to protect each other\'s Confidential Information on the terms of this Agreement.',
            'Each Party acknowledges that it receives good and valuable consideration under this Agreement, being the other Party\'s agreement to disclose its Confidential Information and to be bound by the mutual obligations in this Agreement, and each Party acknowledges the sufficiency of that consideration.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'Authorised signatory, Party 1' },
            { name: blank(a.p2Name), role: 'Authorised signatory, Party 2' }
          ]
        });
      }
    },

    /* ========================================================= one-time NDA == */
    'nda-one-time': {
      title: 'One-Time NDA',
      description: 'For a single pitch, demo, presentation or review session. Confidentiality is scoped to that one event, with a short evaluation period and a schedule recording what was shown, where, and to whom.',
      steps: [
        { title: 'First party', fields: [
          { key: 'p1Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p1RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p1Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p1AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p1Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p1Business', label: "What Party 1 does", type: 'textarea', required: true }
        ]},
        { title: 'Second party', fields: [
          { key: 'p2Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p2RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p2Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p2AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p2Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p2Business', label: "What Party 2 does", type: 'textarea', required: true }
        ]},
        { title: 'The event', fields: [
          { key: 'discloser', label: 'Who is doing the disclosing at the event?', type: 'select', options: [['p1', 'Party 1 discloses to Party 2'], ['p2', 'Party 2 discloses to Party 1']], value: 'p1' },
          { key: 'purpose', label: 'What the relationship being explored is (the Permitted Purpose)', type: 'textarea', required: true, placeholder: 'e.g. a joint venture for the development of industrial properties' },
          { key: 'eventDate', label: 'Date of the one-time event', type: 'date', required: true },
          { key: 'eventScope', label: 'What the event is', type: 'textarea', required: true, placeholder: 'e.g. a consultancy pitch on optimising Party 1\'s internal business flows' },
          { key: 'eventLocation', label: 'Location or medium', type: 'text', required: true, placeholder: "e.g. Party 1's office at Menara XYZ, or Microsoft Teams" },
          { key: 'eventAttendees', label: 'Attendees for the Receiving Party, by name and role', type: 'textarea', required: true },
          { key: 'permittedCopies', label: 'Permitted copies, if any', type: 'text', value: 'None' },
          { key: 'businessDayCity', label: 'City used to define a Business Day', type: 'text', value: 'Kuala Lumpur' },
          { key: 'effectiveDate', label: 'Effective date of this Agreement', type: 'date', required: true },
          { key: 'commsMode', label: 'Primary mode of communication for notices', type: 'select', options: [['email', 'Email'], ['post', 'Post'], ['personal delivery', 'Personal delivery']], value: 'email' }
        ]},
        { title: 'Term, retention and evaluation', fields: [
          { key: 'termYears', label: 'Term of the Agreement', type: 'select', options: [['1', '1 year'], ['2', '2 years'], ['3', '3 years']], value: '1' },
          { key: 'terminationNoticeDays', label: 'Termination for convenience, notice period', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '7' },
          { key: 'cureDays', label: 'Days to remedy a material breach before termination', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'survivalYears', label: 'Non-use of ordinary Confidential Information survives for', type: 'select', options: [['3', '3 years from disclosure, the template default'], ['5', '5 years, for highly sensitive information']], value: '3', help: 'Trade secrets stay protected for as long as they remain trade secrets. Time-limiting the rest guards against an indirect restraint of trade under section 28 of the Contracts Act 1950.' },
          { key: 'evaluationDays', label: 'Evaluation period after the event', type: 'select', options: [['7', '7 Business Days, a simple demo'], ['14', '14 Business Days'], ['30', '30 Business Days, a pitch needing follow-up analysis']], value: '14' },
          { key: 'certifyDays', label: 'Business Days to certify return or destruction', type: 'select', options: [['7', '7 Business Days'], ['14', '14 Business Days']], value: '14' },
          { key: 'destructionDays', label: 'Days to return or destroy on request', type: 'select', options: [['14', '14 days'], ['30', '30 days']], value: '30' }
        ]},
        { title: 'Personal data and security', fields: [
          { key: 'breachNoticeHours', label: 'Security incident notification window', type: 'select', options: [['24', '24 hours, for highly sensitive personal data'], ['48', '48 hours'], ['72', '72 hours, PDPC\'s recommended default']], value: '72' }
        ]},
        { title: 'Remedies and liability', fields: [
          { key: 'includeLiquidatedDamages', label: 'Include a liquidated damages clause for breach of confidentiality?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the general remedies clause only']], value: 'yes' },
          { key: 'liquidatedDamagesAmount', label: 'Liquidated damages amount (RM)', type: 'number' },
          { key: 'includeLiabilityCap', label: 'Include a limitation of liability clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No']], value: 'yes' },
          { key: 'liabilityCapAmount', label: 'Liability cap (RM), or leave blank to cap at consideration paid under the Permitted Purpose', type: 'number' }
        ]},
        { title: 'Dispute resolution', fields: [
          { key: 'includeArbitration', label: 'Include an AIAC arbitration clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the Malaysian courts only']], value: 'no' },
          { key: 'arbitrationLanguage', label: 'Language of the arbitration', type: 'text', value: 'English' }
        ]}
      ],
      render: function (a) {
        var years = Number(a.termYears) || 1;
        var survival = Number(a.survivalYears) || 3;
        var addrType1 = a.p1AddressType || 'registered address';
        var addrType2 = a.p2AddressType || 'registered address';
        var lqd = a.includeLiquidatedDamages !== 'no';
        var cap = a.includeLiabilityCap !== 'no';
        var arb = a.includeArbitration === 'yes';
        var p1Discloses = a.discloser !== 'p2';
        var discName = p1Discloses ? blank(a.p1Name) : blank(a.p2Name);
        var recvName = p1Discloses ? blank(a.p2Name) : blank(a.p1Name);

        var clauses = [
          { h: 'Interpretation', body: [
            { lead: 'In this Agreement, unless the subject or context otherwise requires, the following words and expressions shall have the following meanings:', items: [
              '<strong>"Affiliates"</strong> means, in relation to a Party, any entity that directly or indirectly Controls, is Controlled by, or is under common Control with that Party.',
              '<strong>"Business Day"</strong> means a day (other than Saturday, Sunday or public holiday) on which banks are open for business in ' + blank(a.businessDayCity, 'Kuala Lumpur') + '.',
              '<strong>"Confidential Information"</strong> has the meaning given to it in Clause 3.1.',
              '<strong>"Controls"</strong> means the possession, directly or indirectly, of the power to direct or cause the direction of the management or policies of an entity.',
              '<strong>"Disclosing Party"</strong> means a Party in respect of Confidential Information disclosed by or on behalf of that Party.',
              '<strong>"Effective Date"</strong> means the date of this Agreement.',
              '<strong>"One-Time Event"</strong> means the single presentation, meeting, pitch, demonstration or review session described in Schedule 1.',
              '<strong>"Permitted Purpose"</strong> has the meaning given in the Background above.',
              '<strong>"Personal Data"</strong> has the meaning given to it in Clause 5.1.',
              '<strong>"Receiving Party"</strong> means a Party in respect of Confidential Information received by or on behalf of that Party.',
              '<strong>"Representatives"</strong> means, in relation to the Receiving Party, its directors, officers, employees, professional advisers (including legal counsel and auditors), and contractors or subcontractors, strictly on a need-to-know basis for the Permitted Purpose.',
              '<strong>"Security Incident"</strong> means any actual or reasonably suspected unauthorised access, acquisition, disclosure, loss, misuse, alteration, destruction or compromise of Confidential Information (including Personal Data), or any event materially affecting its confidentiality, integrity or availability.',
              '<strong>"Trade Secret"</strong> means any Confidential Information that derives independent economic value, actual or potential, from not being generally known to, and not being readily ascertainable through proper means by, another person who could obtain economic value from its disclosure or use, and which is the subject of reasonable efforts by the Disclosing Party to keep it secret.'
            ]},
            'The headings in this Agreement are for convenience only and do not affect its construction or interpretation.',
            'Words importing the singular include the plural and vice versa, words importing any gender include any gender, words importing persons include any individual, corporation, partnership or unincorporated body, and references to time mean Malaysia time.'
          ]},
          { h: 'Term and Termination', body: [
            'This Agreement commences on the Effective Date and remains in effect for ' + years + ' year' + (years === 1 ? '' : 's') + ', unless terminated earlier under Clause 2.2.',
            'Either Party may terminate this Agreement for convenience by giving the other Party ' + a.terminationNoticeDays + ' days\' written notice. A Party may terminate immediately by written notice if the other Party commits a material breach which, where capable of remedy, is not remedied within ' + a.cureDays + ' days after written notice requiring remedy.',
            { lead: 'The confidentiality and non-use obligations in this Agreement survive termination or expiry and continue to apply:', items: [
              'in respect of Confidential Information that constitutes a Trade Secret, for so long as it retains its character as a Trade Secret; and',
              'in respect of all other Confidential Information, for ' + survival + ' years from the date that information was disclosed. The time limit is deliberate: an indefinite non-use obligation risks being treated as an indirect restraint of trade under section 28 of the Contracts Act 1950.'
            ]}
          ]},
          { h: 'Confidentiality', body: [
            '"Confidential Information" means all information disclosed or made available by or on behalf of the Disclosing Party in connection with the One-Time Event, but only if it forms part of the One-Time Event materials or follow-up clarifications relating to the One-Time Event, in any form, whether oral, written, electronic or in other tangible form, including patents and patent applications, trade secrets, proprietary and confidential information, ideas, techniques, designs, works of authorship, models, inventions, know-how, processes, apparatus, equipment, algorithms, software, data sets and formulae, and any other non-public information relating to the Parties\' current, future or proposed products or services, including research and development, technical and engineering data, financial and operational information, customer and supplier lists, investor and employee information, business and contractual relationships, forecasts, market research, and business or marketing strategies, whether or not marked confidential at the time of disclosure, and which:',
            { lead: '', items: [
              'is designated as confidential in writing;',
              'is disclosed in circumstances of confidence, including correspondence provided by or entered into with clients of the Parties; and/or',
              'would be understood by the Parties, exercising reasonable business judgement, to be confidential.'
            ]},
            '"Confidential Obligation" refers to each Party\'s acknowledgement that the Confidential Information provided is disclosed on terms of strict confidentiality, and its undertaking to keep it confidential and prevent its disclosure during the term of this Agreement.',
            { lead: 'The Receiving Party agrees to:', items: [
              'use the highest care and discretion to avoid disclosure, publication or dissemination of the Confidential Information, protecting it with at least the same degree of care it uses for its own confidential information, and in no case less than reasonable care;',
              'use the Confidential Information only for the Permitted Purpose arising from the One-Time Event, and for no other purpose;',
              'establish and maintain proper security measures to safeguard the Disclosing Party\'s Confidential Information and prevent unauthorised access, use, copying or disclosure;',
              'establish and maintain proper computer and internet usage policies to mitigate possible data breaches; and',
              'immediately notify the Disclosing Party of any suspected or actual breach of the confidentiality undertakings in this Agreement.'
            ]},
            { lead: 'Without limiting the above, the Receiving Party must not, and must ensure its Representatives do not, directly or indirectly use the Disclosing Party\'s Confidential Information for any purpose other than the Permitted Purpose, including to:', items: [
              'obtain any commercial, competitive, financial or strategic advantage for itself or a third party outside the Permitted Purpose;',
              'develop, improve, procure, tender for, test, manufacture, market, sell or commercialise any product or service that competes with, is substitutable for, or materially overlaps with the Disclosing Party\'s products or services, to the extent that activity uses, relies on or is informed by the Confidential Information; and/or',
              'solicit, approach or deal with the Disclosing Party\'s customers, suppliers, bidders, investors, partners or personnel using the Disclosing Party\'s Confidential Information arising from the One-Time Event.'
            ]},
            'This obligation applies even where the use involves no disclosure, and survives termination or expiry of this Agreement.',
            'The Receiving Party may disclose Confidential Information to its Representatives strictly on a need-to-know basis for the Permitted Purpose, provided they are bound by confidentiality obligations no less restrictive than this Agreement, whether by contract, professional duty or otherwise. The Receiving Party shall procure that each Representative complies with this Agreement as if a party to it, and remains liable for any breach by them.',
            { lead: 'Otherwise, the Receiving Party must not disclose Confidential Information to any person unless required by law or a court or government agency of competent jurisdiction, provided that:', items: [
              'the Receiving Party gives the Disclosing Party reasonable prior written notice of the request for disclosure;',
              'the Receiving Party makes a reasonable effort to obtain, or to help the Disclosing Party obtain, a protective order limiting the disclosure or restricting its use; and',
              'the Receiving Party discloses only the portion strictly required, and immediately informs the Disclosing Party once disclosure has been made.'
            ]},
            'Confidential Information shall not be reproduced except as required to accomplish the Permitted Purpose. Any reproduction remains the property of the Disclosing Party and carries any confidentiality notices that appear on the original, unless the Disclosing Party authorises otherwise in writing.',
            { lead: 'The Receiving Party shall implement appropriate technical and organisational measures to protect Confidential Information, and in particular shall not, other than with the Disclosing Party\'s prior written consent:', items: [
              'forward Confidential Information to personal email accounts or other personal electronic storage;',
              'screenshot, record or save Confidential Information to a personal device, other than in connection with the Permitted Purpose; or',
              'install the Parties\' applications, or download Confidential Information, on a personal device.'
            ]},
            'The Receiving Party may disclose Confidential Information only to Affiliates and Representatives with a genuine need to know it for the Permitted Purpose and who are bound by confidentiality obligations no less strict than this Agreement, and remains responsible for their compliance. At minimum its measures include need-to-know access approvals, access revocation when no longer required, secure storage, encryption in transit and, where appropriate, at rest, multi-factor authentication for remote or privileged access, and secure disposal when the information is no longer required.',
            'Unless the Parties agree otherwise, and without prejudice to Clause 7 (Document Retention), on termination or expiry, on completion of the Permitted Purpose, or on the Disclosing Party\'s written request, the Receiving Party shall within ' + a.destructionDays + ' days return to the Disclosing Party all documents and tangible materials relating to the Confidential Information, destroy all such materials, and provide written confirmation signed by an authorised representative that it has done so.',
            'The confidentiality and non-use obligations in this Agreement continue to apply after termination and after completion of the Permitted Purpose.'
          ]},
          { h: 'Exclusions', body: [
            { lead: 'The obligations in this Agreement do not apply to information that:', items: [
              'was already known to the Receiving Party before disclosure, as shown by written records;',
              'is or becomes publicly known through no wrongful act of the Receiving Party;',
              'is rightfully received from a third party without restriction and without breach of this Agreement;',
              'is independently developed by the Receiving Party without reference to the Disclosing Party\'s Confidential Information, as shown by written records; or',
              'is approved for release by the Disclosing Party\'s written authorisation.'
            ]}
          ]},
          { h: 'Personal Data', body: [
            '"Personal Data" has the meaning given to that term in the Personal Data Protection Act 2010 (as amended by the Personal Data Protection (Amendment) Act 2024) and its applicable regulations and guidelines, and includes any information from which a natural person can be identified, directly or indirectly.',
            'To the extent Confidential Information includes Personal Data, each Party must comply with applicable Malaysian data protection law and implement security measures and incident handling consistent with Clause 5.3.',
            'The Receiving Party must notify the Disclosing Party promptly, and in any event within ' + a.breachNoticeHours + ' hours of becoming aware of any actual or reasonably suspected Security Incident, provide reasonable detail as it becomes available, take reasonable steps to mitigate its effect, and cooperate with the Disclosing Party\'s reasonable requests on containment, investigation, remediation and compliance. The Receiving Party shall not notify any regulator or data subject about a Security Incident unless required by law or instructed in writing by the Disclosing Party.',
            'Where a Security Incident affects, or is reasonably suspected to affect, Personal Data comprised in the Disclosing Party\'s Confidential Information, the Receiving Party must additionally take all reasonable steps to contain, investigate, remediate and prevent recurrence, and provide reasonable detail including the categories of Personal Data affected, the approximate number of data subjects or records affected, likely consequences, and steps taken or proposed.',
            'Where a Security Incident constitutes a personal data breach under Malaysian law, the Party acting as data controller must comply with the PDPA\'s notification requirements, including notifying the Commissioner as soon as practicable and, where the breach is likely to cause significant harm, notifying affected data subjects without unnecessary delay. Where the Receiving Party is a data processor for the Disclosing Party, it shall provide all reasonable assistance the Disclosing Party needs to meet its own notification obligations.',
            'Where Confidential Information includes Personal Data and is to be transferred to, accessed from, or stored in a location outside Malaysia, the transferring Party shall ensure the transfer complies with applicable Malaysian law governing cross-border transfers of personal data.'
          ]},
          { h: 'Remedies', body: (function () {
            var body = [
              'Each Party acknowledges that a breach of this Agreement may cause irreparable harm for which monetary damages alone would be inadequate, and the non-breaching Party is entitled to seek injunctive relief in addition to any other remedy available at law or in equity.',
              'The breaching Party shall indemnify the non-breaching Party against all losses, damages, liabilities, penalties, claims and reasonable legal costs, on a solicitor-client basis, arising out of or in connection with any breach of this Agreement by the breaching Party or its Representatives, including any unauthorised use or disclosure of Confidential Information.'
            ];
            if (lqd) body.push('Without prejudice to any other right or remedy, if the Receiving Party breaches Clause 3, it shall pay the Disclosing Party ' + rm(a.liquidatedDamagesAmount) + ' as liquidated damages and not as a penalty, being a genuine pre-estimate of the loss the Disclosing Party would likely suffer, assessed at the date of this Agreement. This does not limit the Disclosing Party\'s right to injunctive relief or indemnification above. Under section 75 of the Contracts Act 1950, the court is not bound by this stipulated sum and will award what it considers reasonable compensation, so the amount should be proportionate to the loss that could reasonably be anticipated.');
            return body;
          })() },
          { h: 'Document Retention', body: [
            'The Receiving Party shall not retain any Confidential Information beyond ' + a.evaluationDays + ' Business Days after the One-Time Event (the "Evaluation Period"), unless the Disclosing Party expressly authorises otherwise in writing.',
            'On the earlier of the expiry of the Evaluation Period or a written request from the Disclosing Party, the Receiving Party shall promptly return to the Disclosing Party, or at the Disclosing Party\'s option permanently delete or destroy, all Confidential Information in its possession or control, permanently delete or destroy all notes, analyses, summaries and other materials derived from it, and provide a written certification by an authorised officer confirming completion within ' + a.certifyDays + ' Business Days.',
            'The Receiving Party may retain Confidential Information to the extent it is automatically stored in routine electronic back-up systems and not readily accessible in the ordinary course, and to the extent it must be retained by applicable law, regulation or a bona fide internal compliance policy, provided that retained Confidential Information remains subject to this Agreement and is not accessed or used except as necessary for that lawful retention or compliance purpose.'
          ]}
        ];

        if (cap) {
          clauses.push({ h: 'Limitation of Liability', body: [
            'Subject to the indemnity above, the aggregate liability of either Party under or in connection with this Agreement, whether in contract, tort (including negligence), breach of statutory duty or otherwise, shall not exceed ' + (a.liabilityCapAmount ? rm(a.liabilityCapAmount) : 'the total fees or consideration paid or payable between the Parties in connection with the Permitted Purpose') + '. This clause caps the amount that may be claimed; it does not exclude the right to claim, since a clause that absolutely restricts a party from enforcing its legal rights risks being void under section 29 of the Contracts Act 1950.'
          ]});
        }

        clauses.push(
          { h: 'No Commitment and Warranty', body: [
            'Nothing in this Agreement, any disclosure of Confidential Information, or any discussion between the Parties obliges either Party to proceed with the Permitted Purpose, creates any duty of good faith, or gives rise to any implied contract, estoppel or binding agreement. Either Party may end discussions at any time without liability, save for its confidentiality obligations, and no binding agreement arises until a definitive written agreement is signed by both Parties.',
            'The Confidential Information is provided "as is". The Disclosing Party gives no representation or warranty, express or implied, as to its accuracy, completeness or reliability. The Receiving Party agrees it shall not rely on Confidential Information as a representation or warranty and shall make its own independent assessment. Nothing in this Clause limits liability for fraud.'
          ]},
          { h: 'Announcements', body: [
            'The existence and terms of this Agreement are confidential and shall not be disclosed to any third party without the other Party\'s prior written consent. No Party shall make any public announcement or issue any circular about this Agreement without the other Party\'s prior written approval, save as required by law or a competent authority.',
            'The Receiving Party shall not, without the Disclosing Party\'s prior written consent, reveal that the Permitted Purpose or the One-Time Event is or was under consideration, that negotiations are or were taking place, their status or progress, or that Confidential Information has been provided, save as required by law or a competent authority.'
          ]},
          { h: 'General', body: [
            { lead: 'Each Party represents and warrants to the other that:', items: [
              'it has the power to execute, deliver and perform its obligations under this Agreement;',
              'this Agreement is its valid and legally binding obligation, enforceable in accordance with its terms; and',
              'executing, delivering and performing this Agreement will not contravene any law, regulation or authorisation to which it is subject.'
            ]},
            'This Agreement creates no right enforceable by anyone who is not a party to it.',
            'Each provision of this Agreement is severable. If any provision becomes invalid, illegal or unenforceable, the validity, legality and enforceability of the remaining provisions is not affected.',
            'All notices must be in writing and in English, delivered personally, by post, or by email to the address or email recorded for the Party, or as later updated. The primary mode of communication shall be by ' + blank(a.commsMode, 'email') + '.',
            'This Agreement may be signed in counterparts, including by electronic signature where permitted by law, and all counterparts together constitute one instrument.',
            'All Confidential Information relating to the Permitted Purpose remains the property of the Disclosing Party at all times. The Receiving Party acknowledges that neither it nor its Affiliates or Representatives acquire any right, title, interest or licence in the Confidential Information, or in any intellectual property embodied in it, by implication or otherwise.',
            'No licence, express or implied, in the Confidential Information is granted other than as authorised by this Agreement.',
            'Nothing in this Agreement creates or implies a partnership, joint venture, fiduciary relationship or agency between the Parties, nor authorises either Party to bind the other.',
            'Neither this Agreement nor its benefit may be assigned, in whole or in part, without the other Party\'s prior written consent, not to be unreasonably withheld or delayed. A Party may, however, assign this Agreement to an Affiliate or to a successor in connection with a merger, amalgamation, reorganisation, or sale of substantially all of its business or assets, provided the assignee is not a direct competitor of the other Party and the assigning Party gives prompt written notice of the assignment.',
            'Each Party bears its own costs of preparing, executing and implementing this Agreement, and stamp duty is borne equally by both Parties. This Agreement should be stamped within 30 days of execution: under section 52 of the Stamp Act 1949, an unstamped instrument may be inadmissible in evidence.',
            'This Agreement contains all the terms, representations and warranties between the Parties on the matters it deals with, and supersedes all prior discussions and agreements on the same subject matter.'
          ]}
        );

        var disputeBody = [
          'This Agreement is governed by, and construed in accordance with, the laws of Malaysia.',
          'Any dispute arising out of or connected with this Agreement, including any question about its existence, validity or termination, is subject to the exclusive jurisdiction of the Malaysian courts, without prejudice to the Parties\' ability to agree in writing to refer a dispute to arbitration, mediation or another form of alternative dispute resolution.'
        ];
        if (arb) {
          disputeBody.push('Any dispute arising out of or connected with this Agreement shall instead be referred to and finally resolved by arbitration administered by the Asian International Arbitration Centre (AIAC) under the AIAC Arbitration Rules in force at the time. The seat of arbitration is Kuala Lumpur, Malaysia, the tribunal is a sole arbitrator, the language of the arbitration is ' + blank(a.arbitrationLanguage, 'English') + ', and the award is final and binding.');
        }
        disputeBody.push('Nothing in this Agreement prevents either Party from seeking interim or injunctive relief from a court of competent jurisdiction at any time, and doing so is not a waiver of the right to arbitrate or to pursue any other agreed form of dispute resolution.');
        clauses.push({ h: 'Governing Law and Dispute Resolution', body: disputeBody });

        return agreement({
          title: 'One-Time Non-Disclosure Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>' + (a.p1RegNo ? ' (No. ' + esc(a.p1RegNo) + ')' : '') + ', ' + blank(a.p1Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType1 + ' at ' + blank(a.p1Address) + ' ("Party 1"); and',
            '<strong>' + blank(a.p2Name) + '</strong>' + (a.p2RegNo ? ' (No. ' + esc(a.p2RegNo) + ')' : '') + ', ' + blank(a.p2Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType2 + ' at ' + blank(a.p2Address) + ' ("Party 2"),',
            '(collectively, the "Parties" and each, a "Party").'
          ],
          recitals: [
            blank(a.p1Business),
            blank(a.p2Business),
            'The Parties wish to explore a potential relationship concerning ' + blank(a.purpose) + ' (the "Permitted Purpose").',
            'In connection with the Permitted Purpose, ' + discName + ' (the "Disclosing Party") intends to disclose to ' + recvName + ' (the "Receiving Party") certain Confidential Information during a single presentation, meeting, pitch, demonstration or review session described in Schedule 1 (the "One-Time Event").',
            'The Receiving Party agrees to protect the confidentiality of that Confidential Information and to use it only for the Permitted Purpose. Each Party acknowledges that it receives good and valuable consideration under this Agreement, being the other Party\'s agreement to be bound by the obligations in it, and acknowledges the sufficiency of that consideration.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'Authorised signatory, Party 1' },
            { name: blank(a.p2Name), role: 'Authorised signatory, Party 2' }
          ],
          schedules: [
            { title: 'One-Time Event details', rows: [
              ['One-Time Event date', fmtDate(a.eventDate)],
              ['Scope of the One-Time Event', blank(a.eventScope)],
              ['Location or medium', blank(a.eventLocation)],
              ['Attendees for the Receiving Party', blank(a.eventAttendees)],
              ['Permitted copies', blank(a.permittedCopies, 'None')],
              ['Evaluation Period', a.evaluationDays + ' Business Days']
            ]}
          ]
        });
      }
    },

    /* ============================================================= R&D NDA == */
    'nda-rd': {
      title: 'Research and Development NDA',
      description: 'Mutual NDA for a joint research or development project. Adds Background and Foreground IP ownership, a licence over embedded Background IP, publication review before anything is presented or published, and a longer default survival period.',
      steps: [
        { title: 'First party', fields: [
          { key: 'p1Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p1RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p1Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p1AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p1Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p1Business', label: "What Party 1 does", type: 'textarea', required: true }
        ]},
        { title: 'Second party', fields: [
          { key: 'p2Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p2RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p2Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p2AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p2Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p2Business', label: "What Party 2 does", type: 'textarea', required: true }
        ]},
        { title: 'The research project', fields: [
          { key: 'purpose', label: 'Describe the research and development as precisely as you can (the Permitted Purpose)', type: 'textarea', required: true, placeholder: 'e.g. joint development of a pharmaceutical formulation for diabetes treatment; co-development of an AI algorithm for fraud detection; prototype development for a new industrial coating' },
          { key: 'jointShare', label: 'How Joint Foreground IP is owned', type: 'text', value: 'equal shares', help: 'Equal shares is the template default. Under section 40 of the Patents Act 1983 each co-owner needs the consent of the others to license a jointly owned patent, so for a substantial collaboration a separate Joint Development Agreement is recommended.' },
          { key: 'businessDayCity', label: 'City used to define a Business Day', type: 'text', value: 'Kuala Lumpur' },
          { key: 'effectiveDate', label: 'Effective date of this Agreement', type: 'date', required: true },
          { key: 'commsMode', label: 'Primary mode of communication for notices', type: 'select', options: [['email', 'Email'], ['post', 'Post'], ['personal delivery', 'Personal delivery']], value: 'email' }
        ]},
        { title: 'Term and survival', fields: [
          { key: 'termYears', label: 'Term of the Agreement', type: 'select', options: [['1', '1 year'], ['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3' },
          { key: 'terminationNoticeDays', label: 'Termination for convenience, notice period', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '7' },
          { key: 'cureDays', label: 'Days to remedy a material breach before termination', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'survivalYears', label: 'Non-use of ordinary Confidential Information survives for', type: 'select', options: [['5', '5 years from disclosure, the R&D default'], ['7', '7 years, for highly sensitive research or pharmaceutical formulations']], value: '5', help: 'Trade secrets stay protected for as long as they remain trade secrets. Five years reflects typical development and commercialisation timelines; the time limit guards against an indirect restraint of trade under section 28 of the Contracts Act 1950.' },
          { key: 'destructionDays', label: 'Days to return or destroy on request', type: 'select', options: [['14', '14 days'], ['30', '30 days']], value: '30' }
        ]},
        { title: 'Publication review', fields: [
          { key: 'reviewDays', label: 'Days\' notice before publishing or presenting anything about the project', type: 'select', options: [['30', '30 days, software or algorithm R&D'], ['60', '60 days, the template default'], ['90', '90 days']], value: '60' },
          { key: 'deferralDays', label: 'Further deferral the other Party can require to file patents', type: 'select', options: [['60', '60 days'], ['90', '90 days, the template default'], ['120', '120 days']], value: '90' }
        ]},
        { title: 'Personal data and security', fields: [
          { key: 'breachNoticeHours', label: 'Security incident notification window', type: 'select', options: [['24', '24 hours, for highly sensitive personal data'], ['48', '48 hours'], ['72', '72 hours, PDPC\'s recommended default']], value: '72' }
        ]},
        { title: 'Remedies and liability', fields: [
          { key: 'includeLiquidatedDamages', label: 'Include a liquidated damages clause for breach of confidentiality?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the general remedies clause only']], value: 'yes' },
          { key: 'liquidatedDamagesAmount', label: 'Liquidated damages amount (RM)', type: 'number' },
          { key: 'includeLiabilityCap', label: 'Include a limitation of liability clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No']], value: 'yes' },
          { key: 'liabilityCapAmount', label: 'Liability cap (RM), or leave blank to cap at consideration paid under the Permitted Purpose', type: 'number' },
          { key: 'uncapIp', label: 'Leave breaches of the Intellectual Property clause uncapped?', type: 'select', options: [['yes', 'Yes, IP breaches are uncapped'], ['no', 'No, the cap applies to everything']], value: 'yes' }
        ]},
        { title: 'Dispute resolution', fields: [
          { key: 'includeArbitration', label: 'Include an AIAC arbitration clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the Malaysian courts only']], value: 'no' },
          { key: 'arbitrationLanguage', label: 'Language of the arbitration', type: 'text', value: 'English' }
        ]}
      ],
      render: function (a) {
        var years = Number(a.termYears) || 3;
        var survival = Number(a.survivalYears) || 5;
        var addrType1 = a.p1AddressType || 'registered address';
        var addrType2 = a.p2AddressType || 'registered address';
        var lqd = a.includeLiquidatedDamages !== 'no';
        var cap = a.includeLiabilityCap !== 'no';
        var uncapIp = a.uncapIp !== 'no';
        var arb = a.includeArbitration === 'yes';

        var clauses = [
          { h: 'Interpretation', body: [
            { lead: 'In this Agreement, unless the subject or context otherwise requires, the following words and expressions shall have the following meanings:', items: [
              '<strong>"Affiliates"</strong> means, in relation to a Party, any entity that directly or indirectly Controls, is Controlled by, or is under common Control with that Party.',
              '<strong>"Background Intellectual Property"</strong> has the meaning given to it in Clause 5.1.',
              '<strong>"Business Day"</strong> means a day (other than Saturday, Sunday or public holiday) on which banks are open for business in ' + blank(a.businessDayCity, 'Kuala Lumpur') + '.',
              '<strong>"Confidential Information"</strong> has the meaning given to it in Clause 3.1.',
              '<strong>"Controls"</strong> means the possession, directly or indirectly, of the power to direct or cause the direction of the management or policies of an entity.',
              '<strong>"Disclosing Party"</strong> means a Party in respect of Confidential Information disclosed by or on behalf of that Party.',
              '<strong>"Effective Date"</strong> means the date of this Agreement.',
              '<strong>"Foreground Intellectual Property"</strong> has the meaning given to it in Clause 5.3.',
              '<strong>"Permitted Purpose"</strong> has the meaning given in the Background above.',
              '<strong>"Personal Data"</strong> has the meaning given to it in Clause 7.1.',
              '<strong>"Receiving Party"</strong> means a Party in respect of Confidential Information received by or on behalf of that Party.',
              '<strong>"Representatives"</strong> means, in relation to a Party, its and its Affiliates\' directors, officers, employees, professional advisers (including legal counsel, accountants and auditors), consultants, contractors and agents who have a strict need to know the Confidential Information for the Permitted Purpose.',
              '<strong>"Security Incident"</strong> means any actual or reasonably suspected unauthorised access, acquisition, disclosure, loss, misuse, alteration, destruction or compromise of Confidential Information (including Personal Data), or any event materially affecting its confidentiality, integrity or availability.',
              '<strong>"Trade Secret"</strong> means any Confidential Information that derives independent economic value, actual or potential, from not being generally known to, and not being readily ascertainable through proper means by, another person who could obtain economic value from its disclosure or use, and which is the subject of reasonable efforts by the Disclosing Party to keep it secret.'
            ]},
            'The headings in this Agreement are for convenience only and do not affect its construction or interpretation.',
            'Words importing the singular include the plural and vice versa, words importing any gender include any gender, references to a person include any individual, corporation, partnership or unincorporated body, and references to time mean Malaysia time.'
          ]},
          { h: 'Term and Termination', body: [
            'This Agreement commences on the Effective Date and remains in effect for ' + years + ' year' + (years === 1 ? '' : 's') + ', unless terminated earlier under Clause 2.2.',
            'Either Party may terminate this Agreement for convenience by giving the other Party ' + a.terminationNoticeDays + ' days\' written notice. A Party may terminate immediately by written notice if the other Party commits a material breach which, where capable of remedy, is not remedied within ' + a.cureDays + ' days after written notice requiring remedy.',
            { lead: 'The confidentiality and non-use obligations in this Agreement survive termination or expiry and continue to apply:', items: [
              'in respect of Confidential Information that constitutes a Trade Secret, for so long as it retains its character as a Trade Secret; and',
              'in respect of all other Confidential Information, for ' + survival + ' years from the date that information was disclosed. The time limit is deliberate: an indefinite non-use obligation risks being treated as an indirect restraint of trade under section 28 of the Contracts Act 1950, particularly where the Receiving Party operates in the same or an adjacent sector.'
            ]}
          ]},
          { h: 'Confidentiality', body: [
            '"Confidential Information" means any information, whether oral, written, electronic or in other tangible form, including any intellectual property material, patents and patent applications, trade secrets, proprietary and confidential information, ideas, techniques, designs (including sketches, drawings, digital renders, digital graphics, website and application designs), works of authorship, models, inventions, know-how, processes, apparatus, equipment, algorithms, software (including source code and related documents), data sets and formulae, and any other non-public information relating to the Parties\' current, future or proposed products or services, including research and development, technical and engineering data, financial and operational information, customer and supplier lists, investor and employee information, business and contractual relationships, forecasts, market research, sales and merchandising, and business or marketing strategies, whether or not marked confidential at the time of disclosure, and which:',
            { lead: '', items: [
              'is designated as confidential in writing;',
              'is disclosed in circumstances of confidence, including correspondence provided by or entered into with clients of the Parties; and/or',
              'would be understood by the Parties, exercising reasonable business judgement, to be confidential.'
            ]},
            '"Confidential Obligation" refers to each Party\'s acknowledgement that the Confidential Information provided is disclosed on terms of strict confidentiality, and its undertaking to keep it confidential and prevent its disclosure during the term of this Agreement.',
            { lead: 'The Receiving Party agrees to:', items: [
              'use the highest care and discretion to avoid disclosure, publication or dissemination of the Confidential Information, protecting it with at least the same degree of care it uses for its own confidential information, and in no case less than reasonable care;',
              'use the Confidential Information only for the Permitted Purpose for which it was disclosed;',
              'establish and maintain proper security measures to safeguard the Disclosing Party\'s Confidential Information and prevent unauthorised access, use, copying or disclosure;',
              'establish and maintain proper computer and internet usage policies to mitigate possible data breaches; and',
              'immediately notify the Disclosing Party of any suspected or actual breach of the confidentiality undertakings in this Agreement.'
            ]},
            { lead: 'Without limiting the above, the Receiving Party must not, and must ensure its Representatives do not, directly or indirectly use the Disclosing Party\'s Confidential Information, whether or not it is disclosed to any third party, for any purpose other than the Permitted Purpose, including to:', items: [
              'obtain any commercial, competitive, financial or strategic advantage for itself or a third party outside the Permitted Purpose;',
              'develop, improve, procure, tender for, test, manufacture, market, sell or commercialise any product or service that competes with, is substitutable for, or materially overlaps with the Disclosing Party\'s products or services, to the extent that activity uses, relies on or is informed by the Confidential Information; and/or',
              'solicit, approach or deal with the Disclosing Party\'s customers, suppliers, bidders, investors, partners or personnel using the Disclosing Party\'s Confidential Information.'
            ]},
            'This obligation applies even where the use involves no disclosure, and survives termination or expiry of this Agreement.',
            'The Receiving Party may disclose Confidential Information to its Representatives strictly on a need-to-know basis for the Permitted Purpose, provided they are bound by confidentiality obligations no less restrictive than this Agreement, whether by contract, professional duty or otherwise. The Receiving Party shall procure that each Representative complies with this Agreement as if a party to it, and remains liable for any breach by them.',
            { lead: 'Otherwise, the Receiving Party must not disclose Confidential Information to any person unless required by law or a court or government agency of competent jurisdiction, provided that:', items: [
              'the Receiving Party gives the Disclosing Party reasonable prior written notice of the request for disclosure;',
              'the Receiving Party makes a reasonable effort to obtain, or to help the Disclosing Party obtain, a protective order limiting the disclosure or restricting its use; and',
              'the Receiving Party discloses only the portion strictly required, and immediately informs the Disclosing Party once disclosure has been made.'
            ]},
            'Confidential Information shall not be reproduced except as required to accomplish the Permitted Purpose. Any reproduction remains the property of the Disclosing Party and carries any confidentiality notices that appear on the original, unless the Disclosing Party authorises otherwise in writing.',
            { lead: 'The Receiving Party shall implement appropriate technical and organisational measures to protect Confidential Information, and in particular shall not, other than for the Permitted Purpose and with the Disclosing Party\'s prior written consent:', items: [
              'forward Confidential Information to personal email accounts or other personal electronic storage;',
              'screenshot, record or save Confidential Information to a personal device; or',
              'install the Parties\' applications, or download Confidential Information, on a personal device.'
            ]},
            'The Receiving Party may disclose Confidential Information only to Affiliates and Representatives with a genuine need to know it for the Permitted Purpose and who are bound by confidentiality obligations no less strict than this Agreement, and remains responsible for their compliance. At minimum its measures include need-to-know access approvals and least-privilege permissions, access revocation when no longer required, secure storage, encryption in transit and, where appropriate, at rest, multi-factor authentication for remote or privileged access, and secure disposal when the information is no longer required.',
            'Unless the Parties agree otherwise, on termination or expiry, on completion of the Permitted Purpose, or on the Disclosing Party\'s written request, the Receiving Party shall within ' + a.destructionDays + ' days return to the Disclosing Party all documents and tangible materials relating to the Confidential Information, destroy all electronic records and other materials containing it, and provide written confirmation signed by an authorised representative that it has done so.',
            { lead: 'The Receiving Party may nonetheless retain Confidential Information to the extent it is:', items: [
              'embodied in research records, laboratory notebooks or other scientific documentation required to be retained under applicable law or a bona fide research governance policy;',
              'incorporated into Foreground Intellectual Property, subject to the ownership allocation in Clause 5;',
              'automatically stored in routine electronic back-up systems and not readily accessible in the ordinary course; or',
              'required to be retained by applicable law, regulation or a bona fide internal compliance policy,'
            ]},
            'provided always that retained Confidential Information remains subject to this Agreement and is not accessed or used except as necessary for that lawful retention or research governance purpose.',
            'The confidentiality, non-use and intellectual property obligations in this Agreement continue to apply in accordance with Clause 2.3 after termination and after completion of the Permitted Purpose.'
          ]},
          { h: 'Exclusions', body: [
            { lead: 'The obligations in this Agreement do not apply to information that:', items: [
              'was already known to the Receiving Party before disclosure, as shown by written records;',
              'is or becomes publicly known through no wrongful act of the Receiving Party;',
              'is rightfully received from a third party without restriction and without breach of this Agreement;',
              'is independently developed by the Receiving Party without reference to the Disclosing Party\'s Confidential Information, as shown by written records; or',
              'is approved for release by the Disclosing Party\'s written authorisation.'
            ]}
          ]},
          { h: 'Intellectual Property', body: [
            '"Background Intellectual Property" (or "Background IP") means all intellectual property and proprietary rights, including inventions, patents, trade secrets, know-how, designs, copyright, software, data, databases, algorithms, models, documentation and other materials, owned or controlled by a Party before the Effective Date or developed outside the Permitted Purpose, and any improvements to them that are not intellectual property of the Permitted Purpose.',
            'Each Party retains all right, title and interest in its Background IP. Nothing in this Agreement transfers or assigns any Background IP, and no licence to Background IP is granted except as expressly provided in this Agreement.',
            '"Foreground Intellectual Property" (or "Foreground IP") means any inventions, discoveries, developments, data, know-how, software, designs, specifications or other results first conceived, reduced to practice, authored or otherwise created by either Party solely in the course of activities undertaken for the Permitted Purpose. "Sole Foreground IP" means Foreground IP created solely by one Party, including its Representatives, without using the other Party\'s Confidential Information or Background IP. "Joint Foreground IP" means Foreground IP created jointly by the Parties or their Representatives acting together in the course of the Permitted Purpose and incorporating the intellectual contributions of both Parties.',
            'Sole Foreground IP is owned by the Party that created it, which retains all right, title and interest in it.',
            'Joint Foreground IP is owned by the Parties jointly in ' + blank(a.jointShare, 'equal shares') + ', unless the Parties agree otherwise in a separate written agreement. Under section 40 of the Patents Act 1983, a co-owner of a Malaysian patent needs the consent of the other co-owners to license it to third parties, so for a substantial research collaboration the Parties should consider a separate Joint Development Agreement that sets out ownership, licensing and commercialisation in full.',
            'Use or exploitation of any Foreground IP remains subject to the confidentiality and non-use obligations in Clause 3. No rights, by licence or otherwise, are granted to either Party to use the other Party\'s Background IP or Foreground IP except as strictly necessary for the Permitted Purpose, unless and until the Parties enter into a separate written agreement setting out the scope, field, term, territory and financial terms of that use.',
            'To the extent a Party\'s Background IP is necessarily embedded in, or required to exploit, Joint Foreground IP, that Party grants the other Party a non-exclusive, royalty-free, non-transferable licence, without the right to sub-license, to use that Background IP solely for the purpose of exploiting the Joint Foreground IP. The scope, field and term of any broader licence shall be addressed in a separate written agreement.',
            'Publication of any Foreground IP, or of any information relating to the Permitted Purpose, is governed by Clause 6. Filing a patent application in respect of Foreground IP is not a publication for the purposes of Clause 6, provided the Parties have agreed the patent filing strategy in writing.'
          ]},
          { h: 'Announcements and Publication', body: [
            'No Party shall make any public announcement or issue any circular about this Agreement without the other Party\'s prior written approval, save as required by law or a competent authority.',
            'The Receiving Party shall not, without the Disclosing Party\'s prior written consent, reveal that the Permitted Purpose is or was under consideration, that negotiations or discussions are or were taking place, their status or progress, or that Confidential Information has been provided, save as required by law or a competent authority.',
            { lead: 'Neither Party shall publish, present or publicly disclose any information relating to the Permitted Purpose, including any Foreground IP or Confidential Information, without first giving the other Party a written copy of the proposed publication at least ' + a.reviewDays + ' days before the proposed publication date. During that review period the other Party may:', items: [
              'require the removal of any Confidential Information from the publication;',
              'require the publication to be deferred for up to a further ' + a.deferralDays + ' days to allow patent applications or other intellectual property protection to be filed; and/or',
              'require appropriate attribution of joint authorship or contribution.'
            ]}
          ]},
          { h: 'Personal Data', body: [
            '"Personal Data" has the meaning given to that term in the Personal Data Protection Act 2010 (as amended by the Personal Data Protection (Amendment) Act 2024) and its applicable regulations and guidelines, and includes any information processed by a Party under this Agreement from which a natural person can be identified, directly or indirectly.',
            'To the extent Confidential Information includes Personal Data, each Party must comply with applicable Malaysian data protection law, including the PDPA and any guidelines or circulars issued by the Personal Data Protection Commissioner, and implement security measures and incident handling consistent with Clause 7.3.',
            'The Receiving Party must notify the Disclosing Party promptly, and in any event within ' + a.breachNoticeHours + ' hours of becoming aware of any actual or reasonably suspected Security Incident, provide reasonable detail as it becomes available, take reasonable steps to mitigate its effect, and cooperate with the Disclosing Party\'s reasonable requests on containment, investigation, remediation and compliance. The Receiving Party shall not notify any regulator or data subject about a Security Incident unless required by law or instructed in writing by the Disclosing Party.',
            'Where a Security Incident affects, or is reasonably suspected to affect, Personal Data comprised in the Disclosing Party\'s Confidential Information, the Receiving Party must additionally take all reasonable steps to contain, investigate, remediate and prevent recurrence, and provide reasonable detail including the categories of Personal Data affected, the approximate number of data subjects or records affected, likely consequences, and steps taken or proposed.',
            'Where a Security Incident constitutes a personal data breach under Malaysian law, the Party acting as data controller must comply with the PDPA\'s notification requirements, including notifying the Commissioner as soon as practicable and, where the breach is likely to cause significant harm, notifying affected data subjects without unnecessary delay. Where the Receiving Party is a data processor for the Disclosing Party, it shall provide all reasonable assistance the Disclosing Party needs to meet its own notification obligations within ' + a.breachNoticeHours + ' hours of becoming aware.',
            'Where Confidential Information includes Personal Data and is to be transferred to, accessed from, or stored in a location outside Malaysia, the transferring Party shall ensure the transfer complies with applicable Malaysian law governing cross-border transfers of personal data.'
          ]},
          { h: 'Remedies', body: (function () {
            var body = [
              'Each Party acknowledges that a breach of this Agreement may cause irreparable harm for which monetary damages alone would be inadequate, and the non-breaching Party is entitled to seek injunctive relief in addition to any other remedy available at law or in equity.',
              'The breaching Party shall indemnify the non-breaching Party against all losses, damages, liabilities, penalties, claims and reasonable legal costs, on a solicitor-client basis, arising out of or in connection with any breach of this Agreement by the breaching Party or its Representatives, including any unauthorised use or disclosure of Confidential Information.'
            ];
            if (lqd) body.push('Without prejudice to any other right or remedy, if the Receiving Party breaches Clause 3, it shall pay the Disclosing Party ' + rm(a.liquidatedDamagesAmount) + ' as liquidated damages and not as a penalty, being a genuine pre-estimate of the loss the Disclosing Party would likely suffer, assessed at the date of this Agreement. This does not limit the Disclosing Party\'s right to injunctive relief or indemnification above. Under section 75 of the Contracts Act 1950, the court is not bound by this stipulated sum and will award what it considers reasonable compensation, so the amount should be proportionate to the loss that could reasonably be anticipated.');
            return body;
          })() },
          { h: 'No Commitment and Warranty', body: [
            'Nothing in this Agreement, any disclosure of Confidential Information, or any discussion between the Parties obliges either Party to proceed with the Permitted Purpose, creates any duty of good faith, or gives rise to any implied contract, estoppel or binding agreement. Either Party may end discussions at any time without liability, save for its confidentiality obligations, and no binding agreement arises until a definitive written agreement is signed by both Parties.',
            'The Confidential Information is provided "as is". The Disclosing Party gives no representation or warranty, express or implied, as to its accuracy, completeness or reliability. The Receiving Party agrees it shall not rely on Confidential Information as a representation or warranty and shall make its own independent assessment. Nothing in this Clause limits liability for fraud.'
          ]}
        ];

        if (cap) {
          clauses.push({ h: 'Limitation of Liability', body: [
            'Subject to the indemnity in Clause 8.2' + (uncapIp ? ' and excluding any breach of Clause 5 (Intellectual Property), which is not subject to this cap' : '') + ', the aggregate liability of either Party under or in connection with this Agreement, whether in contract, tort (including negligence), breach of statutory duty or otherwise, shall not exceed ' + (a.liabilityCapAmount ? rm(a.liabilityCapAmount) : 'the total fees or consideration paid or payable between the Parties in connection with the Permitted Purpose') + '. This clause caps the amount that may be claimed; it does not exclude the right to claim, since a clause that absolutely restricts a party from enforcing its legal rights risks being void under section 29 of the Contracts Act 1950.'
          ]});
        }

        clauses.push({ h: 'General', body: [
          { lead: 'Each Party represents and warrants to the other that:', items: [
            'it has the power to execute, deliver and perform its obligations under this Agreement;',
            'this Agreement is its valid and legally binding obligation, enforceable in accordance with its terms; and',
            'executing, delivering and performing this Agreement will not contravene any law, regulation or authorisation to which it is subject.'
          ]},
          'This Agreement creates no right enforceable by anyone who is not a party to it.',
          'Each provision of this Agreement is severable. If any provision becomes invalid, illegal or unenforceable, the validity, legality and enforceability of the remaining provisions is not affected.',
          'All notices must be in writing and in English, delivered personally, by post, or by email to the address or email recorded for the Party, or as later updated. The primary mode of communication shall be by ' + blank(a.commsMode, 'email') + '.',
          'This Agreement may be signed in counterparts, including by electronic signature where permitted by law, and all counterparts together constitute one instrument.',
          'Subject to Clause 5, all Confidential Information relating to the Permitted Purpose remains the property of the Disclosing Party at all times. The Receiving Party acknowledges that neither it nor its Affiliates or Representatives acquire any right, title, interest or licence in the Confidential Information, or in any intellectual property embodied in it, by implication or otherwise.',
          'No licence, express or implied, in the Confidential Information is granted other than as authorised by this Agreement.',
          'Nothing in this Agreement creates or implies a partnership, joint venture, fiduciary relationship or agency between the Parties, nor authorises either Party to bind the other.',
          'Neither this Agreement nor its benefit may be assigned, in whole or in part, without the other Party\'s prior written consent, not to be unreasonably withheld or delayed. A Party may, however, assign this Agreement to an Affiliate or to a successor in connection with a merger, amalgamation, reorganisation, or sale of substantially all of its business or assets, provided the assignee is not a direct competitor of the other Party and the assigning Party gives prompt written notice of the assignment.',
          'Each Party bears its own costs of preparing, executing and implementing this Agreement, and stamp duty is borne equally by both Parties. This Agreement should be stamped within 30 days of execution: under section 52 of the Stamp Act 1949, an unstamped instrument may be inadmissible in evidence.',
          'This Agreement contains all the terms, representations and warranties between the Parties on the matters it deals with, and supersedes all prior discussions and agreements on the same subject matter.'
        ]});

        var disputeBody = [
          'This Agreement is governed by, and construed in accordance with, the laws of Malaysia.',
          'Any dispute arising out of or connected with this Agreement, including any question about its existence, validity or termination, is subject to the exclusive jurisdiction of the Malaysian courts, without prejudice to the Parties\' ability to agree in writing to refer a dispute to arbitration, mediation or another form of alternative dispute resolution.'
        ];
        if (arb) {
          disputeBody.push('Any dispute arising out of or connected with this Agreement shall instead be referred to and finally resolved by arbitration administered by the Asian International Arbitration Centre (AIAC) under the AIAC Arbitration Rules in force at the time. The seat of arbitration is Kuala Lumpur, Malaysia, the tribunal is a sole arbitrator, the language of the arbitration is ' + blank(a.arbitrationLanguage, 'English') + ', and the award is final and binding.');
        }
        disputeBody.push('Nothing in this Agreement prevents either Party from seeking interim or injunctive relief from a court of competent jurisdiction at any time, and doing so is not a waiver of the right to arbitrate or to pursue any other agreed form of dispute resolution.');
        clauses.push({ h: 'Governing Law and Dispute Resolution', body: disputeBody });

        return agreement({
          title: 'Research and Development Non-Disclosure Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>' + (a.p1RegNo ? ' (No. ' + esc(a.p1RegNo) + ')' : '') + ', ' + blank(a.p1Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType1 + ' at ' + blank(a.p1Address) + ' ("Party 1"); and',
            '<strong>' + blank(a.p2Name) + '</strong>' + (a.p2RegNo ? ' (No. ' + esc(a.p2RegNo) + ')' : '') + ', ' + blank(a.p2Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType2 + ' at ' + blank(a.p2Address) + ' ("Party 2"),',
            '(collectively, the "Parties" and each, a "Party").'
          ],
          recitals: [
            blank(a.p1Business),
            blank(a.p2Business),
            'The Parties wish to collaborate in connection with ' + blank(a.purpose) + ' (the "Permitted Purpose"), during which each Party may share proprietary information relating to research, development processes, prototype designs, formulations, algorithms and other innovative technologies.',
            'In connection with the Permitted Purpose, each Party may disclose Confidential Information to the other. Each Party is a "Disclosing Party" in respect of Confidential Information it discloses, and a "Receiving Party" in respect of Confidential Information it receives.',
            'The Parties agree to protect each other\'s Confidential Information on the terms of this Agreement. Each Party acknowledges that it receives good and valuable consideration under this Agreement, being the other Party\'s agreement to disclose its Confidential Information and to be bound by the mutual obligations in it, and acknowledges the sufficiency of that consideration.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'Authorised signatory, Party 1' },
            { name: blank(a.p2Name), role: 'Authorised signatory, Party 2' }
          ]
        });
      }
    },

    /* ======================================================== supplier NDA == */
    'nda-supplier': {
      title: 'Supplier NDA',
      description: 'Mutual NDA for a supply of goods or services, prospective or ongoing. Adds a sub-supplier disclosure protocol, an optional non-circumvention clause so the customer cannot go around the supplier (or vice versa), and pricing and cost data within Confidential Information.',
      steps: [
        { title: 'First party', fields: [
          { key: 'p1Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p1RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p1Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p1AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p1Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p1Business', label: "What Party 1 does", type: 'textarea', required: true, placeholder: 'e.g. Party 1 is a manufacturer of consumer goods engaged in the production and distribution of packaged food products' }
        ]},
        { title: 'Second party', fields: [
          { key: 'p2Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p2RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p2Entity', label: 'Entity description', type: 'text', placeholder: 'e.g. a company incorporated in Malaysia' },
          { key: 'p2AddressType', label: 'Address type', type: 'select', options: [['registered address', 'Registered address'], ['principal place of business', 'Principal place of business'], ['residential address', 'Residential address']], value: 'registered address' },
          { key: 'p2Address', label: 'Address', type: 'textarea', required: true },
          { key: 'p2Business', label: "What Party 2 does", type: 'textarea', required: true, placeholder: 'e.g. Party 2 is a supplier of printed packaging materials for consumer goods companies' }
        ]},
        { title: 'The supply relationship', fields: [
          { key: 'relationshipStage', label: 'Where is the relationship at?', type: 'select', options: [['prospective', 'Prospective, the Parties wish to enter into a supplier relationship'], ['ongoing', 'Ongoing, the Parties are already engaged in a supplier relationship']], value: 'prospective' },
          { key: 'purpose', label: 'Describe the supply relationship as precisely as you can (the Permitted Purpose)', type: 'textarea', required: true, placeholder: "e.g. Party 2's supply of printed packaging materials to Party 1 for use in Party 1's consumer goods business" },
          { key: 'includeNonCircumvention', label: 'Include a non-circumvention clause?', type: 'select', options: [['yes', 'Yes, neither Party may use the information to go around the other'], ['no', 'No']], value: 'yes' },
          { key: 'businessDayCity', label: 'City used to define a Business Day', type: 'text', value: 'Kuala Lumpur' },
          { key: 'effectiveDate', label: 'Effective date of this Agreement', type: 'date', required: true },
          { key: 'commsMode', label: 'Primary mode of communication for notices', type: 'select', options: [['email', 'Email'], ['post', 'Post'], ['personal delivery', 'Personal delivery']], value: 'email' }
        ]},
        { title: 'Term and survival', fields: [
          { key: 'termYears', label: 'Term of the Agreement', type: 'select', options: [['1', '1 year'], ['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '2' },
          { key: 'terminationNoticeDays', label: 'Termination for convenience, notice period', type: 'select', options: [['7', '7 days, the template default'], ['14', '14 days'], ['30', '30 days']], value: '7', help: 'Parties often negotiate a longer notice period where the information exchanged is particularly sensitive.' },
          { key: 'cureDays', label: 'Days to remedy a material breach before termination', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'survivalYears', label: 'Obligations survive termination for', type: 'select', options: [['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3', help: 'Trade secrets stay protected for as long as they remain trade secrets.' },
          { key: 'destructionDays', label: 'Days to destroy materials after a written request', type: 'select', options: [['14', '14 days'], ['30', '30 days']], value: '30' }
        ]},
        { title: 'Personal data and security', fields: [
          { key: 'breachNoticeHours', label: 'Security incident notification window', type: 'select', options: [['24', '24 hours, for highly sensitive personal data'], ['48', '48 hours'], ['72', '72 hours, PDPC\'s recommended default']], value: '72' }
        ]},
        { title: 'Remedies and liability', fields: [
          { key: 'includeLiquidatedDamages', label: 'Include a liquidated damages clause for breach of confidentiality?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the general remedies clause only']], value: 'yes' },
          { key: 'liquidatedDamagesAmount', label: 'Liquidated damages amount (RM)', type: 'number' },
          { key: 'includeLiabilityCap', label: 'Include a limitation of liability clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No']], value: 'yes' },
          { key: 'liabilityCapAmount', label: 'Liability cap (RM), or leave blank to cap at consideration paid under the Permitted Purpose', type: 'number' }
        ]},
        { title: 'Dispute resolution', fields: [
          { key: 'includeArbitration', label: 'Include an AIAC arbitration clause?', type: 'select', options: [['yes', 'Yes'], ['no', 'No, rely on the Malaysian courts only']], value: 'no' },
          { key: 'arbitrationLanguage', label: 'Language of the arbitration', type: 'text', value: 'English' }
        ]}
      ],
      render: function (a) {
        var years = Number(a.termYears) || 2;
        var survival = Number(a.survivalYears) || 3;
        var addrType1 = a.p1AddressType || 'registered address';
        var addrType2 = a.p2AddressType || 'registered address';
        var lqd = a.includeLiquidatedDamages !== 'no';
        var cap = a.includeLiabilityCap !== 'no';
        var nc = a.includeNonCircumvention !== 'no';
        var arb = a.includeArbitration === 'yes';
        var ongoing = a.relationshipStage === 'ongoing';

        var clauses = [
          { h: 'Interpretation', body: [
            { lead: 'In this Agreement, unless the subject or context otherwise requires, the following words and expressions shall have the following meanings:', items: [
              '<strong>"Affiliates"</strong> means, in relation to a Party, any entity that directly or indirectly Controls, is Controlled by, or is under common Control with that Party.',
              '<strong>"Business Day"</strong> means a day (other than Saturday, Sunday or public holiday) on which banks are open for business in ' + blank(a.businessDayCity, 'Kuala Lumpur') + '.',
              '<strong>"Confidential Information"</strong> has the meaning given to it in Clause 3.1.',
              '<strong>"Controls"</strong> means the possession, directly or indirectly, of the power to direct or cause the direction of the management or policies of an entity.',
              '<strong>"Disclosing Party"</strong> means a Party in respect of Confidential Information disclosed by or on behalf of that Party.',
              '<strong>"Effective Date"</strong> means the date of this Agreement.',
              '<strong>"Permitted Purpose"</strong> has the meaning given in the Background above.',
              '<strong>"Personal Data"</strong> has the meaning given to it in Clause ' + (nc ? '7' : '6') + '.1.',
              '<strong>"Receiving Party"</strong> means a Party in respect of Confidential Information received by or on behalf of that Party.',
              '<strong>"Representatives"</strong> means, in relation to a Party, its and its Affiliates\' directors, officers, employees, professional advisers (including legal counsel, accountants and auditors), consultants, contractors and agents who have a strict need to know the Confidential Information for the Permitted Purpose.',
              '<strong>"Security Incident"</strong> means any actual or reasonably suspected unauthorised access, acquisition, disclosure, loss, misuse, alteration, destruction or compromise of Confidential Information (including Personal Data), or any event materially affecting its confidentiality, integrity or availability.',
              '<strong>"Trade Secret"</strong> means any Confidential Information that derives independent economic value, actual or potential, from not being generally known to, and not being readily ascertainable through proper means by, another person who could obtain economic value from its disclosure or use, and which is the subject of reasonable efforts by the Disclosing Party to keep it secret.'
            ]},
            'The headings in this Agreement are for convenience only and do not affect its construction or interpretation.',
            'Words importing the singular include the plural and vice versa, words importing any gender include any gender, references to a person include any individual, corporation, partnership or unincorporated body, and references to time mean Malaysia time.'
          ]},
          { h: 'Term and Termination', body: [
            'This Agreement commences on the Effective Date and remains in effect for ' + years + ' year' + (years === 1 ? '' : 's') + ', unless terminated earlier under Clause 2.2.',
            'Either Party may terminate this Agreement for convenience by giving the other Party ' + a.terminationNoticeDays + ' days\' written notice. A Party may terminate immediately by written notice if the other Party commits a material breach which, where capable of remedy, is not remedied within ' + a.cureDays + ' days after written notice requiring remedy.',
            'The obligations in this Agreement survive termination for ' + survival + ' years from the date of termination and, in respect of Confidential Information that constitutes a Trade Secret, for so long as it retains its character as a Trade Secret.'
          ]},
          { h: 'Confidentiality', body: [
            '"Confidential Information" means any information, whether oral, written, electronic or in other tangible form, including patents and patent applications, trade secrets, proprietary and confidential information, ideas, techniques, designs (including sketches, drawings, digital renders, digital graphics, website and application designs), works of authorship, models, inventions, know-how, pricing, costs, processes, apparatus, equipment, algorithms, software (including source code and related documents), data sets and formulae, and any other non-public information relating to the Parties\' current, future or proposed products or services, including research and development, technical and engineering data, financial and operational information, customer and supplier lists, investor and employee information, business and contractual relationships, forecasts, market research, sales and merchandising, and business or marketing strategies, whether or not marked confidential at the time of disclosure, and which:',
            { lead: '', items: [
              'is designated as confidential in writing;',
              'is disclosed in circumstances of confidence, including correspondence provided by or entered into with clients of the Parties; and/or',
              'would be understood by the Parties, exercising reasonable business judgement, to be confidential.'
            ]},
            '"Confidential Obligation" refers to each Party\'s acknowledgement that the Confidential Information provided is disclosed on terms of strict confidentiality, and its undertaking to keep it confidential and prevent its disclosure during the term of this Agreement.',
            { lead: 'The Receiving Party agrees to:', items: [
              'use the highest care and discretion to avoid disclosure, publication or dissemination of the Confidential Information, protecting it with at least the same degree of care it uses for its own confidential information, and in no case less than reasonable care;',
              'use the Confidential Information only for the Permitted Purpose for which it was disclosed;',
              'establish and maintain proper security measures to safeguard the Disclosing Party\'s Confidential Information and prevent unauthorised access, use, copying or disclosure;',
              'establish and maintain proper computer and internet usage policies to mitigate possible data breaches; and',
              'immediately notify the Disclosing Party of any suspected or actual breach of the confidentiality undertakings in this Agreement.'
            ]},
            { lead: 'Without limiting the above, the Receiving Party must not, and must ensure its Representatives do not, directly or indirectly use the Disclosing Party\'s Confidential Information, whether or not it is disclosed to any third party, for any purpose other than the Permitted Purpose, including to:', items: [
              'obtain any commercial, competitive, financial or strategic advantage for itself or a third party outside the Permitted Purpose;',
              'develop, improve, procure, tender for, test, manufacture, market, sell or commercialise any product or service that competes with, is substitutable for, or materially overlaps with the Disclosing Party\'s products or services, to the extent that activity uses, relies on or is informed by the Confidential Information; and/or',
              'solicit, approach or deal with the Disclosing Party\'s customers, suppliers, bidders, investors, partners or personnel using the Disclosing Party\'s Confidential Information.'
            ]},
            'This obligation applies even where the use involves no disclosure, and survives termination or expiry of this Agreement.',
            { lead: 'Where the Receiving Party reasonably needs to disclose Confidential Information to a sub-supplier or sub-contractor to fulfil the Permitted Purpose, it may do so on a need-to-know basis, provided that:', items: [
              'the sub-supplier or sub-contractor is bound by written confidentiality obligations no less restrictive than those in this Agreement;',
              'the Receiving Party has used reasonable due diligence to verify the sub-supplier\'s or sub-contractor\'s ability to comply with those obligations; and',
              'the Receiving Party remains fully liable to the Disclosing Party for any breach of this Agreement by the sub-supplier or sub-contractor.'
            ]},
            { lead: 'Otherwise, the Receiving Party must not disclose Confidential Information to any person unless required by law or a court or government agency of competent jurisdiction, provided that:', items: [
              'the Receiving Party gives the Disclosing Party reasonable prior written notice of the request for disclosure;',
              'the Receiving Party makes a reasonable effort to obtain, or to help the Disclosing Party obtain, a protective order limiting the disclosure or restricting its use; and',
              'the Receiving Party discloses only the portion strictly required, and immediately informs the Disclosing Party once disclosure has been made.'
            ]},
            'Confidential Information shall not be reproduced except as required to accomplish the Permitted Purpose. Any reproduction remains the property of the Disclosing Party and carries any confidentiality notices that appear on the original, unless the Disclosing Party authorises otherwise in writing.',
            { lead: 'The Receiving Party shall implement appropriate technical and organisational measures to protect Confidential Information, and in particular shall not, other than with the Disclosing Party\'s prior written consent:', items: [
              'forward Confidential Information to personal email accounts or other personal electronic storage;',
              'screenshot, record or save Confidential Information to a personal device, other than in connection with the Permitted Purpose; or',
              'install the Parties\' applications, or download Confidential Information, on a personal device.'
            ]},
            'The Receiving Party may disclose Confidential Information only to Affiliates and Representatives with a genuine need to know it for the Permitted Purpose and who are bound by confidentiality obligations no less strict than this Agreement, and remains responsible for their compliance. At minimum its measures include need-to-know access approvals and least-privilege permissions, access revocation when no longer required, secure storage, encryption in transit and, where appropriate, at rest, multi-factor authentication for remote or privileged access, and secure disposal when the information is no longer required.',
            'Unless the Parties agree otherwise, on expiry or termination of this Agreement, or on the Disclosing Party\'s written request, the Receiving Party shall promptly return to the Disclosing Party all documents and tangible materials relating to the Confidential Information, destroy all remaining materials containing it no later than ' + a.destructionDays + ' days from the date of the request, and provide written confirmation signed by an authorised representative that it has done so. On completion of the Permitted Purpose the Receiving Party undertakes to destroy all such Confidential Information with immediate effect, whether held electronically or in hard copy.',
            'The confidentiality and non-use obligations in this Agreement continue to apply to both Parties after termination and after completion of the Permitted Purpose.'
          ]},
          { h: 'No Commitment and Warranty', body: [
            'Nothing in this Agreement, any disclosure of Confidential Information, or any discussion between the Parties obliges either Party to proceed with the Permitted Purpose, creates any duty of good faith, or gives rise to any implied contract, estoppel or binding agreement. Either Party may end discussions at any time without liability, save for its confidentiality obligations, and no binding agreement arises until a definitive written agreement is signed by both Parties.',
            'The Confidential Information is provided "as is". The Disclosing Party gives no representation or warranty, express or implied, as to its accuracy, completeness or reliability. Each Receiving Party agrees it shall not rely on Confidential Information as a representation or warranty and shall make its own independent assessment. Nothing in this Clause limits liability for fraud.'
          ]},
          { h: 'Exclusions', body: [
            { lead: 'The obligations in this Agreement do not apply to information that:', items: [
              'was already known to the Receiving Party before disclosure, as shown by written records;',
              'is or becomes publicly known through no wrongful act of the Receiving Party;',
              'is rightfully received from a third party without restriction and without breach of this Agreement;',
              'is independently developed by the Receiving Party without reference to the Disclosing Party\'s Confidential Information, as shown by written records; or',
              'is approved for release by the Disclosing Party\'s written authorisation.'
            ]}
          ]}
        ];

        if (nc) {
          clauses.push({ h: 'Non-Circumvention', body: [
            'The Receiving Party shall not use Confidential Information to circumvent the Disclosing Party, including by contacting or dealing directly with any supplier, manufacturer, customer or commercial contact of the Disclosing Party identified through the Confidential Information, for any purpose outside the Permitted Purpose.'
          ]});
        }

        var pd = nc ? '7' : '6';
        clauses.push(
          { h: 'Personal Data', body: [
            '"Personal Data" has the meaning given to that term in the Personal Data Protection Act 2010 (as amended by the Personal Data Protection (Amendment) Act 2024) and its applicable regulations and guidelines, being any information relating directly or indirectly to a data subject who is identified or identifiable from that information or from other information in the data user\'s possession, and includes names, addresses, identification numbers and sensitive personal data.',
            'To the extent Confidential Information includes Personal Data, each Party must comply with applicable Malaysian data protection law, including the PDPA and any guidelines or circulars issued by the Personal Data Protection Commissioner, and implement security measures and incident handling consistent with Clause ' + pd + '.3.',
            'The Receiving Party must notify the Disclosing Party promptly, and in any event within ' + a.breachNoticeHours + ' hours of becoming aware of any actual or reasonably suspected Security Incident, provide reasonable detail as it becomes available, take reasonable steps to mitigate its effect, and cooperate with the Disclosing Party\'s reasonable requests on containment, investigation, remediation and compliance. The Receiving Party shall not notify any regulator or data subject about a Security Incident unless required by law or instructed in writing by the Disclosing Party.',
            'Where a Security Incident affects, or is reasonably suspected to affect, Personal Data comprised in the Disclosing Party\'s Confidential Information, the Receiving Party must additionally take all reasonable steps to contain, investigate, remediate and prevent recurrence, and provide reasonable detail including the categories of Personal Data affected, the approximate number of data subjects or records affected, likely consequences, and steps taken or proposed.',
            'Where a Security Incident constitutes a personal data breach under Malaysian law, the Party acting as data controller must comply with the PDPA\'s notification requirements, including notifying the Commissioner as soon as practicable and, where the breach is likely to cause significant harm, notifying affected data subjects without unnecessary delay.',
            'Where Confidential Information includes Personal Data and is to be transferred to, accessed from, or stored in a location outside Malaysia, the transferring Party shall ensure the transfer complies with applicable Malaysian law governing cross-border transfers of personal data.'
          ]},
          { h: 'Remedies', body: (function () {
            var body = [
              'Each Party acknowledges that a breach of this Agreement may cause irreparable harm for which monetary damages alone would be inadequate, and the non-breaching Party is entitled to seek injunctive relief in addition to any other remedy available at law or in equity.',
              'The breaching Party shall indemnify the non-breaching Party against all losses, damages, liabilities, penalties, claims and reasonable legal costs, on a solicitor-client basis, arising out of or in connection with any breach of this Agreement by the breaching Party or its Representatives, including any unauthorised use or disclosure of Confidential Information.'
            ];
            if (lqd) body.push('Without prejudice to any other right or remedy, if the Receiving Party breaches Clause 3, it shall pay the Disclosing Party ' + rm(a.liquidatedDamagesAmount) + ' as liquidated damages and not as a penalty, being a genuine pre-estimate of the loss the Disclosing Party would likely suffer, assessed at the date of this Agreement. This does not limit the Disclosing Party\'s right to injunctive relief or indemnification above. Under section 75 of the Contracts Act 1950, the court is not bound by this stipulated sum and will award what it considers reasonable compensation, so the amount should be proportionate to the loss that could reasonably be anticipated.');
            return body;
          })() }
        );

        if (cap) {
          clauses.push({ h: 'Limitation of Liability', body: [
            'Subject to the indemnity above, the aggregate liability of either Party under or in connection with this Agreement, whether in contract, tort (including negligence), breach of statutory duty or otherwise, shall not exceed ' + (a.liabilityCapAmount ? rm(a.liabilityCapAmount) : 'the total fees or consideration paid or payable between the Parties in connection with the Permitted Purpose') + '. This clause caps the amount that may be claimed; it does not exclude the right to claim, since a clause that absolutely restricts a party from enforcing its legal rights risks being void under section 29 of the Contracts Act 1950.'
          ]});
        }

        clauses.push(
          { h: 'Announcements', body: [
            'The existence and terms of this Agreement are confidential and shall not be disclosed to any third party without the other Party\'s prior written consent. No Party shall make any public announcement or issue any circular about this Agreement without the other Party\'s prior written approval, save as required by law or a competent authority.',
            'The Receiving Party shall not, without the Disclosing Party\'s prior written consent, reveal that the Permitted Purpose is or was under consideration, that negotiations or discussions are or were taking place, their status or progress, or that Confidential Information has been provided, save as required by law or a competent authority.'
          ]},
          { h: 'General', body: [
            { lead: 'Each Party represents and warrants to the other that:', items: [
              'it has the power to execute, deliver and perform its obligations under this Agreement;',
              'this Agreement is its valid and legally binding obligation, enforceable in accordance with its terms; and',
              'executing, delivering and performing this Agreement will not contravene any law, regulation or authorisation to which it is subject.'
            ]},
            'This Agreement creates no right enforceable by anyone who is not a party to it.',
            'Each provision of this Agreement is severable. If any provision becomes invalid, illegal or unenforceable, the validity, legality and enforceability of the remaining provisions is not affected.',
            'All notices must be in writing and in English, delivered personally, by post, or by email to the address or email recorded for the Party, or as later updated. The primary mode of communication shall be by ' + blank(a.commsMode, 'email') + '.',
            'This Agreement may be signed in counterparts, including by electronic signature where permitted by law, and all counterparts together constitute one instrument.',
            'All Confidential Information relating to the Permitted Purpose remains the property of the Disclosing Party at all times. The Receiving Party acknowledges that neither it nor its Affiliates or Representatives acquire any right, title, interest or licence in the Confidential Information, or in any intellectual property embodied in it, by implication or otherwise.',
            'No licence, express or implied, in the Confidential Information is granted other than as authorised by this Agreement.',
            'Nothing in this Agreement creates or implies a partnership, joint venture, fiduciary relationship or agency between the Parties, nor authorises either Party to bind the other.',
            'Neither this Agreement nor its benefit may be assigned, in whole or in part, without the other Party\'s prior written consent, not to be unreasonably withheld or delayed.',
            'Each Party bears its own costs of preparing, executing and implementing this Agreement, and stamp duty is borne equally by both Parties. This Agreement should be stamped within 30 days of execution: under section 52 of the Stamp Act 1949, an unstamped instrument may be inadmissible in evidence.',
            'This Agreement contains all the terms, representations and warranties between the Parties on the matters it deals with, and supersedes all prior discussions and agreements on the same subject matter.'
          ]}
        );

        var disputeBody = [
          'This Agreement is governed by, and construed in accordance with, the laws of Malaysia.',
          'Any dispute arising out of or connected with this Agreement, including any question about its existence, validity or termination, is subject to the exclusive jurisdiction of the Malaysian courts, without prejudice to the Parties\' ability to agree in writing to refer a dispute to arbitration, mediation or another form of alternative dispute resolution.'
        ];
        if (arb) {
          disputeBody.push('Any dispute arising out of or connected with this Agreement shall instead be referred to and finally resolved by arbitration administered by the Asian International Arbitration Centre (AIAC) under the AIAC Arbitration Rules in force at the time. The seat of arbitration is Kuala Lumpur, Malaysia, the tribunal is a sole arbitrator, the language of the arbitration is ' + blank(a.arbitrationLanguage, 'English') + ', and the award is final and binding.');
        }
        disputeBody.push('Nothing in this Agreement prevents either Party from seeking interim or injunctive relief from a court of competent jurisdiction at any time, and doing so is not a waiver of the right to arbitrate or to pursue any other agreed form of dispute resolution.');
        clauses.push({ h: 'Governing Law and Dispute Resolution', body: disputeBody });

        return agreement({
          title: 'Supplier Non-Disclosure Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>' + (a.p1RegNo ? ' (No. ' + esc(a.p1RegNo) + ')' : '') + ', ' + blank(a.p1Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType1 + ' at ' + blank(a.p1Address) + ' ("Party 1"); and',
            '<strong>' + blank(a.p2Name) + '</strong>' + (a.p2RegNo ? ' (No. ' + esc(a.p2RegNo) + ')' : '') + ', ' + blank(a.p2Entity, 'a company incorporated in Malaysia') + ', with a ' + addrType2 + ' at ' + blank(a.p2Address) + ' ("Party 2"),',
            '(collectively, the "Parties" and each, a "Party").'
          ],
          recitals: [
            blank(a.p1Business),
            blank(a.p2Business),
            'The Parties ' + (ongoing ? 'are engaged in' : 'wish to enter into') + ' a supplier relationship in connection with ' + blank(a.purpose) + ' (the "Permitted Purpose"), during which each Party may disclose Confidential Information to the other for purposes including evaluation, negotiation, implementation or performance of the supply of goods and/or services, procurement, quality assurance, logistics, or technical integration.',
            'In connection with the Permitted Purpose, each Party may disclose Confidential Information to the other. Each Party is a "Disclosing Party" in respect of Confidential Information it discloses, and a "Receiving Party" in respect of Confidential Information it receives.',
            'The Parties agree to protect each other\'s Confidential Information on the terms of this Agreement. Each Party acknowledges that it receives good and valuable consideration under this Agreement, being the other Party\'s agreement to disclose its Confidential Information and to be bound by the mutual obligations in it, and acknowledges the sufficiency of that consideration.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'Authorised signatory, Party 1' },
            { name: blank(a.p2Name), role: 'Authorised signatory, Party 2' }
          ]
        });
      }
    },

    /* ====================================================== unilateral NDA == */
    'nda-unilateral': {
      title: 'Unilateral NDA',
      description: 'One-way NDA where only one side shares confidential information, for example before handing a prospective contractor, adviser or buyer your documents. Shorter than the mutual form: no liquidated damages, liability cap or arbitration clause.',
      steps: [
        { title: 'Disclosing Party', fields: [
          { key: 'p1Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p1RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p1Address', label: 'Principal place of business', type: 'textarea', required: true },
          { key: 'p1Business', label: 'What the Disclosing Party does', type: 'textarea', required: true, placeholder: 'e.g. Party 1 is a real estate investment holding company. Its core business is to acquire, develop and manage properties at prime locations in Malaysia.' }
        ]},
        { title: 'Receiving Party', fields: [
          { key: 'p2Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p2RegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'p2Address', label: 'Principal place of business', type: 'textarea', required: true },
          { key: 'p2Business', label: 'What the Receiving Party does', type: 'textarea', required: true, placeholder: 'e.g. Party 2 is a trading and construction company. Its core business is to provide construction services, including industrial projects.' }
        ]},
        { title: 'The relationship', fields: [
          { key: 'purpose', label: 'What the potential business relationship is (the Permitted Purpose)', type: 'textarea', required: true, placeholder: 'e.g. a joint venture for the development of industrial properties' },
          { key: 'businessDayCity', label: 'City used to define a Business Day', type: 'text', value: 'Kuala Lumpur' },
          { key: 'effectiveDate', label: 'Effective date of this Agreement', type: 'date', required: true },
          { key: 'commsMode', label: 'Primary mode of communication for notices', type: 'select', options: [['email', 'Email'], ['post', 'Post'], ['personal delivery', 'Personal delivery']], value: 'email' }
        ]},
        { title: 'Term and survival', fields: [
          { key: 'termYears', label: 'Term of the Agreement', type: 'select', options: [['1', '1 year'], ['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '2' },
          { key: 'terminationNoticeDays', label: 'Termination for convenience, notice period', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '7' },
          { key: 'cureDays', label: 'Days to remedy a material breach before termination', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'survivalYears', label: 'Obligations survive termination for', type: 'select', options: [['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3', help: 'Trade secrets stay protected for as long as they remain trade secrets.' },
          { key: 'destructionDays', label: 'Days to destroy materials after a written request', type: 'select', options: [['14', '14 days'], ['30', '30 days']], value: '30' }
        ]},
        { title: 'Personal data and security', fields: [
          { key: 'breachNoticeHours', label: 'Security incident notification window', type: 'select', options: [['24', '24 hours, for highly sensitive personal data'], ['48', '48 hours'], ['72', '72 hours, PDPC\'s recommended default']], value: '72' }
        ]}
      ],
      render: function (a) {
        var years = Number(a.termYears) || 2;
        var survival = Number(a.survivalYears) || 3;

        var clauses = [
          { h: 'Interpretation', body: [
            { lead: 'In this Agreement, unless the subject or context otherwise requires, the following words and expressions shall have the following meanings:', items: [
              '<strong>"Affiliates"</strong> means, in relation to a Party, any entity that directly or indirectly Controls, is Controlled by, or is under common Control with that Party.',
              '<strong>"Business Day"</strong> means a day (other than Saturday, Sunday or public holiday) on which banks are open for business in ' + blank(a.businessDayCity, 'Kuala Lumpur') + '.',
              '<strong>"Confidential Information"</strong> has the meaning given to it in Clause 3.1.',
              '<strong>"Controls"</strong> means the possession, directly or indirectly, of the power to direct or cause the direction of the management or policies of an entity.',
              '<strong>"Disclosing Party"</strong> means the Party identified as such above, being the Party by or on behalf of which Confidential Information is disclosed.',
              '<strong>"Effective Date"</strong> means the date of this Agreement.',
              '<strong>"Permitted Purpose"</strong> has the meaning given in the Background above.',
              '<strong>"Personal Data"</strong> has the meaning given to it in Clause 6.1.',
              '<strong>"Receiving Party"</strong> means the Party identified as such above, being the Party by or on behalf of which Confidential Information is received.',
              '<strong>"Representatives"</strong> means, in relation to a Party, its and its Affiliates\' directors, officers, employees, professional advisers (including legal counsel, accountants and auditors), consultants, contractors and agents who have a strict need to know the Confidential Information for the Permitted Purpose.',
              '<strong>"Security Incident"</strong> means any actual or reasonably suspected unauthorised access, acquisition, disclosure, loss, misuse, alteration, destruction or compromise of Confidential Information (including Personal Data), or any event materially affecting its confidentiality, integrity or availability.'
            ]},
            'The headings in this Agreement are for convenience only and do not affect its construction or interpretation.',
            'Words importing the singular include the plural and vice versa, words importing any gender include any gender, references to a person include any individual, corporation, partnership or unincorporated body, and references to time mean Malaysia time.'
          ]},
          { h: 'Term and Termination', body: [
            'This Agreement commences on the Effective Date and remains in effect for ' + years + ' year' + (years === 1 ? '' : 's') + ', unless terminated earlier under Clause 2.2.',
            'Either Party may terminate this Agreement for convenience by giving the other Party ' + a.terminationNoticeDays + ' days\' written notice. A Party may terminate immediately by written notice if the other Party commits a material breach which, where capable of remedy, is not remedied within ' + a.cureDays + ' days after written notice requiring remedy.',
            'The obligations in this Agreement survive termination for ' + survival + ' years from the date of termination and, in respect of Confidential Information that constitutes a trade secret, for so long as it remains a trade secret.'
          ]},
          { h: 'Confidentiality', body: [
            '"Confidential Information" means any information, whether oral, written, electronic or in other tangible form, including patents and patent applications, trade secrets, proprietary and confidential information, ideas, techniques, designs (including sketches, drawings, digital renders, digital graphics, website and application designs), works of authorship, models, inventions, know-how, processes, apparatus, equipment, algorithms, software (including source code and related documents), data sets and formulae, and any other non-public information relating to the Disclosing Party\'s current, future or proposed products or services, including research and development, technical and engineering data, financial and operational information, customer and supplier lists, investor and employee information, business and contractual relationships, forecasts, market research, sales and merchandising, and business or marketing strategies, whether or not marked confidential at the time of disclosure, and which:',
            { lead: '', items: [
              'is designated as confidential in writing;',
              'is disclosed in circumstances of confidence, including correspondence provided by or entered into with clients of the Disclosing Party; and/or',
              'would be understood by the Parties, exercising reasonable business judgement, to be confidential.'
            ]},
            '"Confidential Obligation" refers to the Receiving Party\'s acknowledgement that the Confidential Information provided is disclosed on terms of strict confidentiality, and its undertaking to keep it confidential and prevent its disclosure during the term of this Agreement.',
            { lead: 'The Receiving Party agrees to:', items: [
              'use the highest care and discretion to avoid disclosure, publication or dissemination of the Confidential Information, protecting it with at least the same degree of care it uses for its own confidential information, and in no case less than reasonable care;',
              'use the Confidential Information only for the Permitted Purpose for which it was disclosed;',
              'establish and maintain proper security measures to safeguard the Disclosing Party\'s Confidential Information and prevent unauthorised access, use, copying or disclosure;',
              'establish and maintain proper computer and internet usage policies to mitigate possible data breaches;',
              'maintain records sufficient to demonstrate its compliance with this Agreement and its handling of the Disclosing Party\'s Confidential Information, including access controls, approvals, and deletion or return actions; and',
              'immediately notify the Disclosing Party of any suspected or actual breach of the confidentiality undertakings in this Agreement.'
            ]},
            { lead: 'Without limiting the above, the Receiving Party must not, and must ensure its Representatives do not, directly or indirectly use the Disclosing Party\'s Confidential Information, whether or not it is disclosed to any third party, for any purpose other than the Permitted Purpose, including to:', items: [
              'obtain any commercial, competitive, financial or strategic advantage for itself or a third party outside the Permitted Purpose;',
              'develop, improve, procure, tender for, test, manufacture, market, sell or commercialise any product or service that competes with, is substitutable for, or materially overlaps with the Disclosing Party\'s products or services, to the extent that activity uses, relies on or is informed by the Confidential Information; and/or',
              'solicit, approach or deal with the Disclosing Party\'s customers, suppliers, bidders, investors, partners or personnel using the Disclosing Party\'s Confidential Information.'
            ]},
            'This obligation applies even where the use involves no disclosure, and survives termination or expiry of this Agreement.',
            { lead: 'The Receiving Party must not disclose Confidential Information to any person unless required by law or a court or government agency of competent jurisdiction, provided that:', items: [
              'the Receiving Party gives the Disclosing Party reasonable prior written notice of the request for disclosure;',
              'the Receiving Party makes a reasonable effort to obtain, or to help the Disclosing Party obtain, a protective order limiting the disclosure or restricting its use; and',
              'the Receiving Party discloses only the portion strictly required, and immediately informs the Disclosing Party once disclosure has been made.'
            ]},
            'Confidential Information shall not be reproduced except as required to accomplish the Permitted Purpose. Any reproduction remains the property of the Disclosing Party and carries any confidentiality notices that appear on the original, unless the Disclosing Party authorises otherwise in writing.',
            { lead: 'The Receiving Party shall implement appropriate technical and organisational measures to protect Confidential Information, and in particular shall not, other than with the Disclosing Party\'s prior written consent:', items: [
              'forward Confidential Information to personal email accounts or other personal electronic storage;',
              'screenshot, record or save Confidential Information to a personal device, other than in connection with the Permitted Purpose; or',
              'install the Disclosing Party\'s applications, or download Confidential Information, on a personal device.'
            ]},
            'The Receiving Party may disclose Confidential Information only to Affiliates and Representatives with a genuine need to know it for the Permitted Purpose and who are bound by confidentiality obligations no less strict than this Agreement, and remains responsible for their compliance. At minimum its measures include need-to-know access approvals and least-privilege permissions, access revocation when no longer required, secure storage, encryption in transit and, where appropriate, at rest, multi-factor authentication for remote or privileged access, and secure disposal when the information is no longer required.',
            'Unless the Parties agree otherwise, on expiry or termination of this Agreement, or on the Disclosing Party\'s written request, the Receiving Party shall promptly return to the Disclosing Party all documents and tangible materials relating to the Confidential Information, destroy all remaining materials containing it no later than ' + a.destructionDays + ' days from the date of the request, and provide written confirmation signed by an authorised representative that it has done so. On completion of the Permitted Purpose the Receiving Party undertakes to destroy all such Confidential Information with immediate effect, whether held electronically or in hard copy.',
            'The confidentiality obligations in this Agreement continue to apply after termination and after completion of the Permitted Purpose.'
          ]},
          { h: 'No Commitment and Warranty', body: [
            'No provision of this Agreement, and no disclosure of Confidential Information, obliges either Party to proceed with the Permitted Purpose or any transaction.',
            'The Confidential Information is provided "as is". The Disclosing Party gives no representation or warranty, express or implied, as to its accuracy, completeness or reliability. The Receiving Party agrees it shall not rely on Confidential Information as a representation or warranty and shall make its own independent assessment. Nothing in this Clause limits liability for fraud.'
          ]},
          { h: 'Exclusions', body: [
            { lead: 'The obligations in this Agreement do not apply to information that:', items: [
              'was already known to the Receiving Party before disclosure, as shown by written records;',
              'is or becomes publicly known through no wrongful act of the Receiving Party;',
              'is rightfully received from a third party without restriction and without breach of this Agreement;',
              'is independently developed by the Receiving Party without reference to the Disclosing Party\'s Confidential Information, as shown by written records; or',
              'is approved for release by the Disclosing Party\'s written authorisation.'
            ]}
          ]},
          { h: 'Personal Data', body: [
            '"Personal Data" has the meaning given to that term in the Personal Data Protection Act 2010 (as amended by the Personal Data Protection (Amendment) Act 2024) and its applicable regulations and guidelines, being any information relating directly or indirectly to a data subject who is identified or identifiable from that information or from other information in the data user\'s possession, and includes names, addresses, identification numbers and sensitive personal data.',
            'To the extent Confidential Information includes Personal Data, each Party must comply with applicable Malaysian data protection law, including the PDPA and any guidelines or circulars issued by the Personal Data Protection Commissioner, and implement security measures and incident handling consistent with Clause 6.3.',
            'The Receiving Party must notify the Disclosing Party promptly, and in any event within ' + a.breachNoticeHours + ' hours of becoming aware of any actual or reasonably suspected Security Incident, provide reasonable detail as it becomes available, take all reasonable steps to mitigate its effect, and cooperate with the Disclosing Party\'s reasonable requests on containment, investigation, remediation and compliance, including any regulatory or data subject notifications required by law.',
            'Where a Security Incident affects, or is reasonably suspected to affect, Personal Data comprised in the Disclosing Party\'s Confidential Information, the Receiving Party must additionally take all reasonable steps to contain, investigate, remediate and prevent recurrence, and provide reasonable detail including the categories of Personal Data affected, the approximate number of data subjects or records affected, likely consequences, and steps taken or proposed.',
            'Where a Security Incident constitutes a personal data breach under Malaysian law, the Party acting as data controller must comply with the PDPA\'s notification requirements, including notifying the Commissioner as soon as practicable and, where the breach is likely to cause significant harm, notifying affected data subjects without unnecessary delay.'
          ]},
          { h: 'Remedies', body: [
            'Each Party acknowledges that a breach of this Agreement may cause irreparable harm for which monetary damages alone would be inadequate, and the non-breaching Party is entitled to seek injunctive relief in addition to any other remedy available at law or in equity.'
          ]},
          { h: 'General', body: [
            { lead: 'Each Party represents and warrants to the other that:', items: [
              'it has the power to execute, deliver and perform its obligations under this Agreement;',
              'this Agreement is its valid and legally binding obligation, enforceable in accordance with its terms; and',
              'executing, delivering and performing this Agreement will not contravene any law, regulation or authorisation to which it is subject.'
            ]},
            'Each provision of this Agreement is severable. If any provision becomes invalid, illegal or unenforceable, the validity, legality and enforceability of the remaining provisions is not affected.',
            'All notices must be in writing and in English, delivered personally, by post, or by email to the address or email recorded for the Party, or as later updated. The primary mode of communication shall be by ' + blank(a.commsMode, 'email') + '.',
            'This Agreement may be signed in any number of counterparts, and all counterparts together constitute one instrument.',
            'All Confidential Information relating to the Permitted Purpose remains the property of the Disclosing Party at all times. The Receiving Party acknowledges that neither it nor its Affiliates or Representatives acquire any right, title, interest or licence in the Confidential Information, or in any intellectual property embodied in it, by implication or otherwise.',
            'No licence, express or implied, in the Confidential Information is granted other than as authorised by this Agreement.',
            'Neither this Agreement nor its benefit may be assigned, in whole or in part, without the other Party\'s prior written consent, not to be unreasonably withheld or delayed.',
            'This Agreement contains all the terms, representations and warranties between the Disclosing Party and the Receiving Party on the matters it deals with, and supersedes all prior discussions and agreements on the same subject matter.'
          ]},
          { h: 'Governing Law and Dispute Resolution', body: [
            'This Agreement is governed by, and construed in accordance with, the laws of Malaysia.',
            'Any dispute arising out of or connected with this Agreement, including any question about its existence, validity or termination, is subject to the exclusive jurisdiction of the Malaysian courts.'
          ]}
        ];

        return agreement({
          title: 'Unilateral Non-Disclosure Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>' + (a.p1RegNo ? ' (No. ' + esc(a.p1RegNo) + ')' : '') + ', with a principal place of business at ' + blank(a.p1Address) + ' (the "Disclosing Party"); and',
            '<strong>' + blank(a.p2Name) + '</strong>' + (a.p2RegNo ? ' (No. ' + esc(a.p2RegNo) + ')' : '') + ', with a principal place of business at ' + blank(a.p2Address) + ' (the "Receiving Party"),',
            '(collectively, the "Parties" and each, a "Party").'
          ],
          recitals: [
            blank(a.p1Business),
            blank(a.p2Business),
            'The Parties wish to explore a potential business relationship concerning ' + blank(a.purpose) + ' (the "Permitted Purpose").',
            'In connection with the Permitted Purpose, the Disclosing Party may disclose Confidential Information to the Receiving Party, and the Receiving Party agrees to protect that Confidential Information on the terms of this Agreement.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'Authorised signatory, Disclosing Party' },
            { name: blank(a.p2Name), role: 'Authorised signatory, Receiving Party' }
          ]
        });
      }
    },

    /* ================================================ service agreement == */
    'service-agreement': {
      title: 'Service Agreement',
      description: 'Scope, payment, IP, termination, and a liability cap that protects you.',
      steps: [
        { title: 'The provider', fields: [
          { key: 'providerName', label: 'Provider name / company', type: 'text', required: true },
          { key: 'providerRegNo', label: 'Registration no.', type: 'text' },
          { key: 'providerAddress', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'The client', fields: [
          { key: 'clientName', label: 'Client name / company', type: 'text', required: true },
          { key: 'clientRegNo', label: 'Registration no.', type: 'text' },
          { key: 'clientAddress', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'Scope of work', fields: [
          { key: 'services', label: 'Services to be provided', type: 'textarea', required: true, placeholder: 'Describe deliverables, not activities, e.g. “design and deliver five responsive page templates, two revision rounds each”.', help: 'Anything outside this list is a paid variation.' },
          { key: 'startDate', label: 'Start date', type: 'date', required: true },
          { key: 'revisionRounds', label: 'Revision rounds included', type: 'select', options: [['1', 'One'], ['2', 'Two'], ['3', 'Three']], value: '2' }
        ]},
        { title: 'Fees & payment', fields: [
          { key: 'feeBasis', label: 'Fee structure', type: 'select', options: [['fixed', 'Fixed fee for the scope'], ['monthly', 'Monthly retainer'], ['hourly', 'Hourly rate']], value: 'fixed' },
          { key: 'feeAmount', label: 'Amount (RM)', type: 'number', required: true },
          { key: 'paymentDays', label: 'Invoices payable within', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'deposit', label: 'Upfront deposit (%)', type: 'select', options: [['0', 'None'], ['30', '30%'], ['50', '50%']], value: '50' }
        ]},
        { title: 'Protections', fields: [
          { key: 'ipOwner', label: 'Who owns the deliverables?', type: 'select', options: [['client', 'Client, on full payment'], ['provider', 'Provider, client gets a licence']], value: 'client', help: 'Under the Copyright Act 1987 the creator owns commissioned work unless assigned in writing.' },
          { key: 'liabilityCap', label: 'Liability cap', type: 'select', options: [['paid', 'Total fees paid'], ['12m', 'Fees paid in the last 12 months']], value: 'paid' },
          { key: 'noticeDays', label: 'Termination notice', type: 'select', options: [['14', '14 days'], ['30', '30 days']], value: '30' }
        ]}
      ],
      render: function (a) {
        var basis = { fixed: 'a fixed fee of ' + rm(a.feeAmount) + ' for the Services',
                      monthly: 'a monthly retainer of ' + rm(a.feeAmount),
                      hourly: 'an hourly rate of ' + rm(a.feeAmount) }[a.feeBasis || 'fixed'];
        var deposit = Number(a.deposit) || 0;
        var payClauses = [
          'The Client shall pay the Provider ' + basis + '. All amounts are exclusive of any applicable taxes, which are payable in addition.',
          'Invoices are payable within ' + (Number(a.paymentDays) || 14) + ' days of the invoice date. Overdue amounts bear simple interest at 8% per year from the due date until payment.'
        ];
        if (deposit > 0) payClauses.splice(1, 0,
          'A deposit of ' + deposit + '% of the fee is payable on signing and the Provider is not obliged to commence work before it is received. The deposit is applied against the final invoice.');

        return agreement({
          title: 'Service Agreement',
          dated: fmtDate(a.startDate),
          parties: [
            '<strong>' + blank(a.providerName) + '</strong>' + (a.providerRegNo ? ' (No. ' + esc(a.providerRegNo) + ')' : '') + ', of ' + blank(a.providerAddress) + ' (the “Provider”); and',
            '<strong>' + blank(a.clientName) + '</strong>' + (a.clientRegNo ? ' (No. ' + esc(a.clientRegNo) + ')' : '') + ', of ' + blank(a.clientAddress) + ' (the “Client”).'
          ],
          clauses: [
            { h: 'Services', body: [
              'The Provider shall provide the following services (the “Services”), commencing on ' + fmtDate(a.startDate) + ': ' + blank(a.services) + '.',
              'The Services include ' + ({ 1: 'one round', 2: 'two rounds', 3: 'three rounds' }[Number(a.revisionRounds)] || 'two rounds') + ' of revisions per deliverable. Work outside the Services is a variation, to be scoped and priced in writing before it begins.'
            ]},
            { h: 'Fees and payment', body: payClauses },
            { h: 'Client obligations', body: [
              'The Client shall provide the information, materials, decisions, and approvals reasonably needed for the Services without undue delay. Time lost to the Client’s delay extends affected deadlines accordingly.'
            ]},
            { h: 'Intellectual property', body: a.ipOwner === 'provider' ? [
              'The Provider retains all intellectual property rights in the deliverables. On full payment, the Provider grants the Client a perpetual, non-exclusive licence to use the deliverables for the Client’s business purposes.',
              'Each party retains its pre-existing materials; the Provider may reuse general know-how, techniques, and tools.'
            ] : [
              'On receipt of full payment, the Provider assigns to the Client all intellectual property rights in the deliverables created specifically for the Client under this Agreement.',
              'The Provider retains its pre-existing materials and general know-how, and grants the Client a licence to use any pre-existing materials embedded in the deliverables.'
            ]},
            { h: 'Confidentiality', body: [
              'Each party shall keep the other’s non-public information confidential and use it only for this Agreement. This obligation survives termination.'
            ]},
            { h: 'Liability', body: [
              'Neither party is liable for indirect or consequential loss, or loss of profit, revenue, or data.',
              'Each party’s total liability under this Agreement is capped at ' + (a.liabilityCap === '12m' ? 'the fees paid by the Client in the twelve (12) months before the claim arose' : 'the total fees paid by the Client under this Agreement') + '. Nothing limits liability for fraud or any liability that cannot be limited by law.'
            ]},
            { h: 'Termination', body: [
              'Either party may terminate this Agreement on ' + (Number(a.noticeDays) || 30) + ' days’ written notice, or immediately if the other party materially breaches this Agreement and fails to remedy the breach within fourteen (14) days of written notice.',
              'On termination the Client shall pay for all Services performed to the date of termination, and clauses which by their nature survive (including confidentiality, IP, and liability) continue.'
            ]},
            { h: 'General', body: [
              'This Agreement is the entire agreement on its subject matter. Variations must be in writing. Neither party may assign it without the other’s consent, not to be unreasonably withheld.'
            ]},
            { h: 'Governing law and disputes', body: [
              'This Agreement is governed by the laws of Malaysia. The parties shall first attempt in good faith to resolve any dispute by negotiation between senior representatives, failing which the Malaysian courts have jurisdiction.'
            ]}
          ],
          signatures: [
            { name: blank(a.providerName), role: 'The Provider' },
            { name: blank(a.clientName), role: 'The Client' }
          ]
        });
      }
    },

    /* ================================================ letter of demand == */
    'letter-of-demand': {
      title: 'Letter of Demand',
      description: 'A formal pre-litigation demand that preserves your position.',
      steps: [
        { title: 'You (the creditor)', fields: [
          { key: 'senderName', label: 'Your name / company', type: 'text', required: true },
          { key: 'senderAddress', label: 'Your address', type: 'textarea', required: true },
          { key: 'signatoryName', label: 'Signatory name', type: 'text', required: true },
          { key: 'signatoryTitle', label: 'Signatory title', type: 'text', placeholder: 'e.g. Director' }
        ]},
        { title: 'The debtor', fields: [
          { key: 'debtorName', label: 'Debtor name / company', type: 'text', required: true },
          { key: 'debtorAddress', label: 'Debtor address', type: 'textarea', required: true }
        ]},
        { title: 'The debt', fields: [
          { key: 'amount', label: 'Amount owed (RM)', type: 'number', required: true },
          { key: 'basis', label: 'What is the debt for?', type: 'textarea', required: true, placeholder: 'e.g. goods sold and delivered under invoices INV-1041 and INV-1052 dated 3 May 2026 and 21 May 2026' },
          { key: 'dueDate', label: 'Original due date', type: 'date', required: true },
          { key: 'letterDate', label: 'Date of this letter', type: 'date', required: true },
          { key: 'deadlineDays', label: 'Deadline to pay', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['21', '21 days']], value: '14' }
        ]}
      ],
      render: function (a) {
        var days = Number(a.deadlineDays) || 14;
        return '<div class="doc doc--letter">' +
          '<p class="doc__from">' + blank(a.senderName) + '<br>' + blank(a.senderAddress).replace(/\n/g, '<br>') + '</p>' +
          '<p class="doc__dated" style="text-align:left">' + fmtDate(a.letterDate) + '</p>' +
          '<p>' + blank(a.debtorName) + '<br>' + blank(a.debtorAddress).replace(/\n/g, '<br>') + '</p>' +
          '<p><strong>BY HAND / REGISTERED POST / EMAIL</strong></p>' +
          '<h1 class="doc__re">RE: LETTER OF DEMAND, OUTSTANDING SUM OF ' + rm(a.amount).toUpperCase() + '</h1>' +
          '<p>We refer to the above matter.</p>' +
          '<p>The sum of <strong>' + rm(a.amount) + '</strong> is due and owing from you to ' + blank(a.senderName) + ' in respect of ' + blank(a.basis) + '. Payment fell due on ' + fmtDate(a.dueDate) + '. Despite reminders, the sum remains unpaid.</p>' +
          '<p><strong>TAKE NOTICE</strong> that we hereby demand payment of the sum of ' + rm(a.amount) + ' in full within <strong>' + days + ' (' + ({7:'seven',14:'fourteen',21:'twenty-one'}[days] || days) + ') days</strong> of the date of this letter.</p>' +
          '<p>If payment in full is not received within the stipulated period, we shall commence legal proceedings against you for recovery of the sum, together with interest and costs, without further reference to you. All our rights are expressly reserved.</p>' +
          '<p>Payment should be made to ' + blank(a.senderName) + '. If you dispute the sum claimed, state your grounds in writing within the same period.</p>' +
          '<p>Yours faithfully,</p>' +
          '<div class="doc__sig" style="max-width:280px"><div class="doc__sig-line"></div>' +
          '<p><strong>' + blank(a.signatoryName) + '</strong><br>' + blank(a.signatoryTitle, '') + '<br>' + blank(a.senderName) + '</p></div>' +
          '<p class="doc__notice">Generated with Lawgistics. This template reflects common Malaysian practice but is not legal advice, have it reviewed before sending if the stakes are high.</p>' +
          '</div>';
      }
    },

    /* ===================================================== offer letter == */
    'offer-letter': {
      title: 'Offer Letter',
      description: 'A conditional offer of employment, the contract follows once accepted.',
      steps: [
        { title: 'The company', fields: [
          { key: 'companyName', label: 'Company name', type: 'text', required: true },
          { key: 'companyAddress', label: 'Company address', type: 'textarea', required: true },
          { key: 'signatoryName', label: 'Signatory name', type: 'text', required: true },
          { key: 'signatoryTitle', label: 'Signatory title', type: 'text', placeholder: 'e.g. Director' }
        ]},
        { title: 'The candidate', fields: [
          { key: 'candidateName', label: 'Candidate name', type: 'text', required: true },
          { key: 'candidateAddress', label: 'Candidate address', type: 'textarea', required: true }
        ]},
        { title: 'The offer', fields: [
          { key: 'jobTitle', label: 'Job title', type: 'text', required: true },
          { key: 'monthlySalary', label: 'Monthly salary (RM)', type: 'number', required: true },
          { key: 'startDate', label: 'Proposed start date', type: 'date', required: true },
          { key: 'probationMonths', label: 'Probation period', type: 'select', options: [['0', 'No probation'], ['3', '3 months'], ['6', '6 months']], value: '3' },
          { key: 'conditions', label: 'Offer conditional on', type: 'select', options: [['none', 'Nothing, unconditional'], ['references', 'Satisfactory references'], ['checks', 'References and background checks']], value: 'references' },
          { key: 'letterDate', label: 'Date of this letter', type: 'date', required: true },
          { key: 'expiryDays', label: 'Offer open for', type: 'select', options: [['3', '3 days'], ['7', '7 days'], ['14', '14 days']], value: '7' }
        ]}
      ],
      render: function (a) {
        var cond = { none: '', references: 'This offer is conditional on the Company receiving references satisfactory to it.',
                     checks: 'This offer is conditional on satisfactory references and completion of background checks.' }[a.conditions || 'none'];
        var probation = Number(a.probationMonths) || 0;
        return '<div class="doc doc--letter">' +
          '<p class="doc__from">' + blank(a.companyName) + '<br>' + blank(a.companyAddress).replace(/\n/g, '<br>') + '</p>' +
          '<p class="doc__dated" style="text-align:left">' + fmtDate(a.letterDate) + '</p>' +
          '<p>' + blank(a.candidateName) + '<br>' + blank(a.candidateAddress).replace(/\n/g, '<br>') + '</p>' +
          '<p><strong>PRIVATE &amp; CONFIDENTIAL</strong></p>' +
          '<h1 class="doc__re">RE: OFFER OF EMPLOYMENT, ' + blank(a.jobTitle).toUpperCase() + '</h1>' +
          '<p>Dear ' + blank(a.candidateName) + ',</p>' +
          '<p>We are pleased to offer you employment with ' + blank(a.companyName) + ' as <strong>' + blank(a.jobTitle) + '</strong>, on the following principal terms:</p>' +
          '<p>1. <strong>Commencement.</strong> Your employment will commence on ' + fmtDate(a.startDate) + '.</p>' +
          '<p>2. <strong>Salary.</strong> Your salary will be ' + rm(a.monthlySalary) + ' per month, subject to statutory contributions and deductions (EPF, SOCSO, EIS, and PCB).</p>' +
          (probation > 0 ? '<p>3. <strong>Probation.</strong> The first ' + probation + ' months are a probationary period.</p>' : '') +
          '<p>' + (probation > 0 ? '4' : '3') + '. <strong>Full terms.</strong> The detailed terms of employment will be set out in an employment contract to be signed on or before your start date. If there is any inconsistency, the employment contract prevails.</p>' +
          (cond ? '<p>' + (probation > 0 ? '5' : '4') + '. <strong>Conditions.</strong> ' + cond + '</p>' : '') +
          '<p>This offer remains open for ' + (Number(a.expiryDays) || 7) + ' days from the date of this letter, after which it lapses automatically. To accept, sign and return the acknowledgement below.</p>' +
          '<p>We look forward to welcoming you to the team.</p>' +
          '<p>Yours sincerely,</p>' +
          '<div class="doc__sig" style="max-width:280px"><div class="doc__sig-line"></div>' +
          '<p><strong>' + blank(a.signatoryName) + '</strong><br>' + blank(a.signatoryTitle, '') + '<br>' + blank(a.companyName) + '</p></div>' +
          '<h2 style="margin-top:36px">Acceptance</h2>' +
          '<p>I, ' + blank(a.candidateName) + ', accept the offer of employment on the terms set out above.</p>' +
          '<div class="doc__sig" style="max-width:280px"><div class="doc__sig-line"></div>' +
          '<p><strong>' + blank(a.candidateName) + '</strong><br>Date: ____________</p></div>' +
          '<p class="doc__notice">Generated with Lawgistics. This template reflects common Malaysian practice but is not legal advice, have it reviewed before signing if the stakes are high.</p>' +
          '</div>';
      }
    },

    /* ==================================================== one-way NDA == */
    'nda-one-way': {
      title: 'Non-Disclosure Agreement (One-Way)',
      description: 'Protects information you disclose to a contractor, employee, or investor.',
      steps: [
        { title: 'The discloser', fields: [
          { key: 'dName', label: 'Your name / company', type: 'text', required: true },
          { key: 'dRegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'dAddress', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'The recipient', fields: [
          { key: 'rName', label: 'Recipient name / company', type: 'text', required: true },
          { key: 'rRegNo', label: 'Registration / NRIC no.', type: 'text' },
          { key: 'rAddress', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'The disclosure', fields: [
          { key: 'purpose', label: 'Purpose of the disclosure', type: 'textarea', required: true, placeholder: 'e.g. evaluating whether to engage the Recipient to develop our ordering app' },
          { key: 'effectiveDate', label: 'Effective date', type: 'date', required: true },
          { key: 'termYears', label: 'Confidentiality period', type: 'select', options: [['1', '1 year'], ['2', '2 years'], ['3', '3 years'], ['5', '5 years']], value: '3' }
        ]}
      ],
      render: function (a) {
        var years = Number(a.termYears) || 3;
        return agreement({
          title: 'Non-Disclosure Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.dName) + '</strong>' + (a.dRegNo ? ' (No. ' + esc(a.dRegNo) + ')' : '') + ', of ' + blank(a.dAddress) + ' (the “Discloser”); and',
            '<strong>' + blank(a.rName) + '</strong>' + (a.rRegNo ? ' (No. ' + esc(a.rRegNo) + ')' : '') + ', of ' + blank(a.rAddress) + ' (the “Recipient”).'
          ],
          recitals: [
            'The Discloser intends to disclose confidential information to the Recipient for the purpose of: ' + blank(a.purpose) + ' (the “Purpose”).'
          ],
          clauses: [
            { h: 'Confidential Information', body: [
              '“Confidential Information” means any non-public information disclosed by the Discloser to the Recipient in connection with the Purpose, whether written, oral, electronic, or observed, and includes business plans, financials, customer information, pricing, know-how, and technical material.',
              'Confidential Information does not include information that: (a) is or becomes public other than through the Recipient’s breach; (b) the Recipient already lawfully held without restriction; (c) is lawfully received from a third party free of restriction; or (d) the Recipient develops independently without using the Discloser’s information.'
            ]},
            { h: 'Obligations', body: [
              'The Recipient shall keep the Confidential Information confidential, protect it with no less than reasonable care, and use it only for the Purpose.',
              'The Recipient may disclose Confidential Information to its directors, employees, and professional advisers who need it for the Purpose and are bound by obligations of confidence no less strict than this Agreement, and remains responsible for their compliance.',
              'If disclosure is required by law or a regulator, the Recipient may disclose the minimum required, and shall (where lawful) give the Discloser prompt notice.'
            ]},
            { h: 'Term', body: [
              'This Agreement takes effect on ' + fmtDate(a.effectiveDate) + ' and the obligations of confidence continue for ' + years + ' year' + (years === 1 ? '' : 's') + ' from the date of each disclosure, and indefinitely for trade secrets.'
            ]},
            { h: 'Return or destruction', body: [
              'On the Discloser’s written request, the Recipient shall promptly return or destroy all Confidential Information and certify it has done so, save for copies required by law, which remain subject to this Agreement.'
            ]},
            { h: 'No licence; remedies', body: [
              'No licence or other right is granted beyond the limited right to use the Confidential Information for the Purpose.',
              'The Recipient acknowledges that damages may not adequately compensate a breach, and the Discloser may seek injunctive relief in addition to any other remedy.'
            ]},
            { h: 'Governing law', body: [
              'This Agreement is governed by the laws of Malaysia, and the parties submit to the jurisdiction of the Malaysian courts.'
            ]}
          ],
          signatures: [
            { name: blank(a.dName), role: 'The Discloser' },
            { name: blank(a.rName), role: 'The Recipient' }
          ]
        });
      }
    },

    /* ============================================================= MOU == */
    'mou': {
      title: 'Memorandum of Understanding',
      description: 'Records the shape of a deal before the definitive agreements are signed.',
      steps: [
        { title: 'First party', fields: [
          { key: 'p1Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p1Address', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'Second party', fields: [
          { key: 'p2Name', label: 'Name / company', type: 'text', required: true },
          { key: 'p2Address', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'The collaboration', fields: [
          { key: 'purpose', label: 'What are you exploring together?', type: 'textarea', required: true, placeholder: 'e.g. a joint distribution arrangement for the Klang Valley' },
          { key: 'keyTerms', label: 'Key commercial terms agreed so far', type: 'textarea', required: true, placeholder: 'One per line, revenue split, territories, who does what…' },
          { key: 'effectiveDate', label: 'Effective date', type: 'date', required: true },
          { key: 'termMonths', label: 'MOU expires after', type: 'select', options: [['6', '6 months'], ['12', '12 months'], ['24', '24 months']], value: '12' },
          { key: 'exclusive', label: 'Exclusive negotiations?', type: 'select', options: [['no', 'No, either side may talk to others'], ['yes', 'Yes, exclusive while this MOU runs']], value: 'no' }
        ]}
      ],
      render: function (a) {
        var months = Number(a.termMonths) || 12;
        var clauses = [
          { h: 'Purpose', body: [
            'The parties wish to explore: ' + blank(a.purpose) + ' (the “Proposed Collaboration”), and record in this MOU their current understanding.'
          ]},
          { h: 'Key terms', body: String(a.keyTerms || '').split('\n').filter(function (l) { return l.trim(); })
              .map(function (l) { return esc(l.trim()); })
              .concat(['The detailed terms will be set out in definitive agreements to be negotiated in good faith.']) },
          { h: 'Status of this MOU', body: [
            'This MOU records intentions only and is not legally binding, except for this clause and the clauses headed Confidentiality' + (a.exclusive === 'yes' ? ', Exclusivity' : '') + ', Costs, and Governing law, which are binding.',
            'Neither party is obliged to enter into any definitive agreement.'
          ]},
          { h: 'Confidentiality', body: [
            'Each party shall keep the existence and contents of the discussions, and any information exchanged, confidential and use them only to evaluate and progress the Proposed Collaboration. This obligation survives the end of this MOU for three (3) years.'
          ]},
          a.exclusive === 'yes' ? { h: 'Exclusivity', body: [
            'While this MOU is in force, neither party shall solicit or negotiate a substantially similar collaboration with any third party.'
          ] } : null,
          { h: 'Term', body: [
            'This MOU takes effect on ' + fmtDate(a.effectiveDate) + ' and ends ' + months + ' months later, or earlier on signature of definitive agreements or on fourteen (14) days’ written notice by either party.'
          ]},
          { h: 'Costs', body: [
            'Each party bears its own costs of the discussions and of preparing this MOU and any definitive agreements.'
          ]},
          { h: 'Governing law', body: [
            'This MOU is governed by the laws of Malaysia.'
          ]}
        ].filter(Boolean);
        return agreement({
          title: 'Memorandum of Understanding',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>, of ' + blank(a.p1Address) + '; and',
            '<strong>' + blank(a.p2Name) + '</strong>, of ' + blank(a.p2Address) + '.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'First party' },
            { name: blank(a.p2Name), role: 'Second party' }
          ]
        });
      }
    },

    /* ========================================== shareholders' agreement == */
    'shareholders-agreement': {
      title: 'Shareholders’ Agreement',
      description: 'What happens when the founders disagree, decided while everyone still agrees.',
      steps: [
        { title: 'The company', fields: [
          { key: 'companyName', label: 'Company name', type: 'text', required: true },
          { key: 'companyRegNo', label: 'Registration no. (SSM)', type: 'text' },
          { key: 'companyAddress', label: 'Registered address', type: 'textarea', required: true }
        ]},
        { title: 'Shareholders', fields: [
          { key: 's1Name', label: 'First shareholder', type: 'text', required: true },
          { key: 's1Pct', label: 'First shareholder %', type: 'number', required: true, half: false },
          { key: 's2Name', label: 'Second shareholder', type: 'text', required: true },
          { key: 's2Pct', label: 'Second shareholder %', type: 'number', required: true }
        ]},
        { title: 'Governance', fields: [
          { key: 'boardSeats', label: 'Board composition', type: 'select', options: [['each', 'Each shareholder appoints one director'], ['prop', 'Directors in proportion to shareholding']], value: 'each' },
          { key: 'reservedThreshold', label: 'Reserved matters need', type: 'select', options: [['75', '75% shareholder approval'], ['100', 'Unanimous approval']], value: '75' },
          { key: 'dragPct', label: 'Drag-along threshold', type: 'select', options: [['75', '75%'], ['90', '90%']], value: '75', help: 'Holders above this level can require the rest to join a sale of the whole company.' },
          { key: 'deadlock', label: 'Deadlock resolution', type: 'select', options: [['buyout', 'Mediation, then buy-out offer mechanism'], ['windup', 'Mediation, then voluntary winding up']], value: 'buyout' },
          { key: 'effectiveDate', label: 'Effective date', type: 'date', required: true }
        ]}
      ],
      render: function (a) {
        var th = a.reservedThreshold === '100' ? 'the unanimous approval of the shareholders' : 'the approval of shareholders holding at least seventy-five per cent (75%) of the shares';
        return agreement({
          title: 'Shareholders’ Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.s1Name) + '</strong> (holding ' + blank(a.s1Pct, '__') + '% of the shares); and',
            '<strong>' + blank(a.s2Name) + '</strong> (holding ' + blank(a.s2Pct, '__') + '% of the shares),',
            'together the shareholders of <strong>' + blank(a.companyName) + '</strong>' + (a.companyRegNo ? ' (Company No. ' + esc(a.companyRegNo) + ')' : '') + ', of ' + blank(a.companyAddress) + ' (the “Company”).'
          ],
          recitals: [
            'The shareholders wish to regulate their relationship as members of the Company and the conduct of its affairs, supplementing the Companies Act 2016 and the Company’s constitution (if any).'
          ],
          clauses: [
            { h: 'Board and management', body: [
              a.boardSeats === 'prop'
                ? 'Directors shall be appointed in proportion to shareholding, with each shareholder entitled to appoint and remove its proportionate number of directors by written notice.'
                : 'Each shareholder is entitled to appoint one (1) director, and to remove and replace that director by written notice to the Company.',
              'The business of the Company shall be managed by the board, subject to the reserved matters below. Board meetings require at least seven (7) days’ notice and a quorum including one director appointed by each shareholder.'
            ]},
            { h: 'Reserved matters', body: [
              'None of the following may occur without ' + th + ': (a) amending the constitution; (b) issuing or reorganising shares; (c) borrowing above RM100,000 in aggregate; (d) selling or encumbering the whole or a substantial part of the business or assets; (e) entering any transaction with a shareholder or a person connected to a shareholder; (f) declaring dividends otherwise than under this Agreement; (g) appointing or removing the auditor; and (h) winding up the Company voluntarily.'
            ]},
            { h: 'Transfers and pre-emption', body: [
              'No shareholder may transfer shares except under this Agreement. A shareholder wishing to sell shall first offer them to the other shareholders in proportion to their holdings, at the price offered by a bona fide third-party purchaser or as agreed, and the offer shall remain open for thirty (30) days.',
              'Any transfer requires the transferee to sign a deed of adherence to this Agreement.'
            ]},
            { h: 'Drag-along and tag-along', body: [
              'If shareholders holding at least ' + (a.dragPct === '90' ? 'ninety per cent (90%)' : 'seventy-five per cent (75%)') + ' of the shares accept a bona fide offer for the entire issued share capital, they may require the remaining shareholders to sell on the same terms.',
              'If a shareholder sells shares carrying more than fifty per cent (50%) of the total shares, the remaining shareholders may require the purchaser to buy their shares on the same terms.'
            ]},
            { h: 'Dividends', body: [
              'Subject to the solvency requirements of the Companies Act 2016 and the reasonable working-capital needs of the business, the board shall consider a distribution of available profits after each financial year.'
            ]},
            { h: 'Deadlock', body: [
              'A deadlock arises where a reserved matter or board resolution fails on two consecutive occasions over at least thirty (30) days. The shareholders shall first refer the deadlock to mediation.',
              a.deadlock === 'windup'
                ? 'If mediation fails within sixty (60) days, the shareholders shall procure the voluntary winding up of the Company and distribution of its assets.'
                : 'If mediation fails within sixty (60) days, either shareholder may serve a notice offering to buy the other’s shares at a stated price; the recipient must, within thirty (30) days, either accept the offer or buy the offeror’s shares at the same price per share.'
            ]},
            { h: 'Confidentiality and protection of the business', body: [
              'Each shareholder shall keep the Company’s affairs confidential, and while a shareholder and for twelve (12) months after ceasing to be one shall not solicit the Company’s customers, suppliers, or employees.'
            ]},
            { h: 'Relationship with the constitution', body: [
              'As between the shareholders, this Agreement prevails over the constitution, and the shareholders shall exercise their votes to give effect to it, including by amending the constitution where necessary.'
            ]},
            { h: 'Term', body: [
              'This Agreement continues until the shareholders agree in writing to end it, the Company is wound up, or one shareholder comes to hold all the shares.'
            ]},
            { h: 'Governing law', body: [
              'This Agreement is governed by the laws of Malaysia, and the parties submit to the jurisdiction of the Malaysian courts.'
            ]}
          ],
          signatures: [
            { name: blank(a.s1Name), role: 'Shareholder' },
            { name: blank(a.s2Name), role: 'Shareholder' }
          ]
        });
      }
    },

    /* ================================================ board resolution == */
    'board-resolution': {
      title: 'Board Resolution',
      description: 'A directors’ circular resolution, signed, no meeting required.',
      steps: [
        { title: 'The company', fields: [
          { key: 'companyName', label: 'Company name', type: 'text', required: true },
          { key: 'companyRegNo', label: 'Registration no. (SSM)', type: 'text', required: true }
        ]},
        { title: 'The resolution', fields: [
          { key: 'resolutionType', label: 'Resolution type', type: 'select', options: [
            ['bank', 'Open a bank account'],
            ['director', 'Appoint a director'],
            ['agreement', 'Approve entry into an agreement'],
            ['custom', 'Custom resolution']], value: 'bank' },
          { key: 'details', label: 'Details', type: 'textarea', required: true, placeholder: 'Bank: name the bank and authorised signatories. Director: name and NRIC. Agreement: describe the agreement and counterparty. Custom: full text of the resolution.' },
          { key: 'resolutionDate', label: 'Date of resolution', type: 'date', required: true },
          { key: 'director1', label: 'Director 1 (name)', type: 'text', required: true },
          { key: 'director2', label: 'Director 2 (name)', type: 'text', help: 'Leave blank for a sole-director company.' }
        ]}
      ],
      render: function (a) {
        var intro = {
          bank: 'a bank account be opened in the name of the Company, on the terms set out below, and that the bank be furnished with certified copies of this resolution:',
          director: 'the person named below be and is hereby appointed a director of the Company with effect from the date of this resolution:',
          agreement: 'the Company be and is hereby authorised to enter into the agreement described below, and that any director be authorised to sign it and all documents ancillary to it for and on behalf of the Company:',
          custom: 'the following be and is hereby resolved:'
        }[a.resolutionType || 'custom'];
        var sigs = '';
        [a.director1, a.director2].forEach(function (d) {
          if (!String(d || '').trim()) return;
          sigs += '<div class="doc__sig"><div class="doc__sig-line"></div><p><strong>' + esc(d) + '</strong><br>Director<br>Date: ____________</p></div>';
        });
        return '<div class="doc">' +
          '<h1 class="doc__title">Directors’ Circular Resolution</h1>' +
          '<p class="doc__dated">' + blank(a.companyName) + (a.companyRegNo ? ' (Company No. ' + esc(a.companyRegNo) + ')' : '') + '</p>' +
          '<p>Circular resolution in writing of the directors of the Company, passed pursuant to the Companies Act 2016 and the Company’s constitution (if any) on ' + fmtDate(a.resolutionDate) + '.</p>' +
          '<h2>IT WAS RESOLVED THAT:</h2>' +
          '<p>' + esc(intro) + '</p>' +
          paras(a.details) +
          '<p>This resolution may be signed in any number of counterparts, each of which is an original, and takes effect when signed by all the directors.</p>' +
          '<div class="doc__sig-grid">' + (sigs || '<div class="doc__sig"><div class="doc__sig-line"></div><p><strong>____________</strong><br>Director</p></div>') + '</div>' +
          '<p class="doc__notice">Generated with Lawgistics. This template reflects common Malaysian practice but is not legal advice, have it reviewed before signing if the stakes are high.</p>' +
          '</div>';
      }
    },

    /* =============================================== tenancy agreement == */
    'tenancy-agreement': {
      title: 'Tenancy Agreement',
      description: 'Residential or commercial tenancy with deposits and repairs set out clearly.',
      steps: [
        { title: 'The landlord', fields: [
          { key: 'landlordName', label: 'Landlord name', type: 'text', required: true },
          { key: 'landlordId', label: 'NRIC / registration no.', type: 'text' },
          { key: 'landlordAddress', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'The tenant', fields: [
          { key: 'tenantName', label: 'Tenant name', type: 'text', required: true },
          { key: 'tenantId', label: 'NRIC / registration no.', type: 'text' },
          { key: 'tenantAddress', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'The premises', fields: [
          { key: 'propertyAddress', label: 'Property address', type: 'textarea', required: true },
          { key: 'use', label: 'Permitted use', type: 'select', options: [['residential', 'Residential'], ['commercial', 'Commercial']], value: 'residential' }
        ]},
        { title: 'The terms', fields: [
          { key: 'termMonths', label: 'Term', type: 'select', options: [['12', '12 months'], ['24', '24 months'], ['36', '36 months']], value: '12' },
          { key: 'monthlyRent', label: 'Monthly rent (RM)', type: 'number', required: true },
          { key: 'startDate', label: 'Commencement date', type: 'date', required: true },
          { key: 'securityMonths', label: 'Security deposit', type: 'select', options: [['2', '2 months’ rent'], ['3', '3 months’ rent']], value: '2' },
          { key: 'utilityDeposit', label: 'Utilities deposit', type: 'select', options: [['0.5', 'Half a month’s rent'], ['1', 'One month’s rent']], value: '0.5' },
          { key: 'renewal', label: 'Option to renew?', type: 'select', options: [['yes', 'Yes, one further term at market rent'], ['no', 'No']], value: 'yes' }
        ]}
      ],
      render: function (a) {
        var months = Number(a.termMonths) || 12;
        var rent = Number(a.monthlyRent) || 0;
        var sec = (Number(a.securityMonths) || 2) * rent;
        var util = (Number(a.utilityDeposit) || 0.5) * rent;
        var clauses = [
          { h: 'Letting', body: [
            'The Landlord lets and the Tenant takes the premises at ' + blank(a.propertyAddress) + ' (the “Premises”) for ' + (a.use === 'commercial' ? 'commercial' : 'residential') + ' use only.'
          ]},
          { h: 'Term', body: [
            'The tenancy is for a fixed term of ' + months + ' months commencing on ' + fmtDate(a.startDate) + '.'
          ]},
          { h: 'Rent', body: [
            'The rent is ' + rm(a.monthlyRent) + ' per month, payable in advance by the seventh (7th) day of each calendar month.',
            'Rent unpaid for fourteen (14) days after its due date bears interest at 8% per year until paid, without prejudice to the Landlord’s other rights.'
          ]},
          { h: 'Deposits', body: [
            'On signing, the Tenant shall pay a security deposit of ' + rm(sec) + ' and a utilities deposit of ' + rm(util) + '.',
            'The deposits are not rent. The Landlord shall refund them within thirty (30) days after the tenancy ends, less any sums properly deducted for unpaid rent, unpaid utilities, or damage beyond fair wear and tear.'
          ]},
          { h: 'Tenant’s obligations', body: [
            'The Tenant shall pay all utilities and service charges for the Premises, keep the interior in good and tenantable repair (fair wear and tear excepted), and promptly report defects to the Landlord.',
            'The Tenant shall not make structural alterations, sublet, or part with possession of the Premises without the Landlord’s prior written consent, and shall not use the Premises for any unlawful purpose.'
          ]},
          { h: 'Landlord’s obligations', body: [
            'The Landlord shall keep the structure, roof, and external walls in good repair, pay the quit rent and assessment, and allow the Tenant quiet enjoyment of the Premises while the Tenant performs this Agreement.'
          ]},
          { h: 'Default and termination', body: [
            'If the rent is unpaid for twenty-one (21) days after its due date, or the Tenant materially breaches this Agreement and fails to remedy the breach within fourteen (14) days of written notice, the Landlord may re-enter the Premises and this tenancy ends, without prejudice to accrued rights.',
            'If the Premises are destroyed or made unfit for use other than by the Tenant’s fault, either party may end the tenancy by written notice and the deposits (less proper deductions) and prepaid rent shall be refunded.'
          ]},
          a.renewal === 'yes' ? { h: 'Option to renew', body: [
            'If the Tenant has performed this Agreement, the Tenant may, by not less than two (2) months’ written notice before the term ends, renew the tenancy for one further term of ' + months + ' months at the prevailing market rent, on the same terms except this option.'
          ] } : null,
          { h: 'Stamping', body: [
            'This Agreement shall be stamped in accordance with the Stamp Act 1949. The stamp duty and one copy are customarily borne by the Tenant, unless the parties agree otherwise.'
          ]},
          { h: 'Governing law', body: [
            'This Agreement is governed by the laws of Malaysia.'
          ]}
        ].filter(Boolean);
        return agreement({
          title: 'Tenancy Agreement',
          dated: fmtDate(a.startDate),
          parties: [
            '<strong>' + blank(a.landlordName) + '</strong>' + (a.landlordId ? ' (No. ' + esc(a.landlordId) + ')' : '') + ', of ' + blank(a.landlordAddress) + ' (the “Landlord”); and',
            '<strong>' + blank(a.tenantName) + '</strong>' + (a.tenantId ? ' (No. ' + esc(a.tenantId) + ')' : '') + ', of ' + blank(a.tenantAddress) + ' (the “Tenant”).'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.landlordName), role: 'The Landlord' },
            { name: blank(a.tenantName), role: 'The Tenant' }
          ]
        });
      }
    },

    /* ============================================ settlement agreement == */
    'settlement-agreement': {
      title: 'Settlement Agreement',
      description: 'Full and final settlement, the dispute ends when the money moves.',
      steps: [
        { title: 'First party', fields: [
          { key: 'p1Name', label: 'Name / company (receiving payment)', type: 'text', required: true },
          { key: 'p1Address', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'Second party', fields: [
          { key: 'p2Name', label: 'Name / company (paying)', type: 'text', required: true },
          { key: 'p2Address', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'The settlement', fields: [
          { key: 'dispute', label: 'What is the dispute about?', type: 'textarea', required: true, placeholder: 'e.g. unpaid invoices INV-1041 and INV-1052 for goods delivered in May 2026' },
          { key: 'sum', label: 'Settlement sum (RM)', type: 'number', required: true },
          { key: 'structure', label: 'Payment structure', type: 'select', options: [['lump', 'One lump sum'], ['2', 'Two equal monthly instalments'], ['3', 'Three equal monthly instalments']], value: 'lump' },
          { key: 'firstPayment', label: 'First payment due', type: 'date', required: true },
          { key: 'confidential', label: 'Keep the settlement confidential?', type: 'select', options: [['yes', 'Yes'], ['no', 'No']], value: 'yes' },
          { key: 'effectiveDate', label: 'Date of agreement', type: 'date', required: true }
        ]}
      ],
      render: function (a) {
        var n = a.structure === '2' ? 2 : a.structure === '3' ? 3 : 1;
        var sum = Number(a.sum) || 0;
        var pay = n === 1
          ? 'The Payer shall pay the Recipient the settlement sum of ' + rm(a.sum) + ' in one payment on or before ' + fmtDate(a.firstPayment) + '.'
          : 'The Payer shall pay the Recipient the settlement sum of ' + rm(a.sum) + ' in ' + n + ' equal monthly instalments of ' + rm(sum / n) + ', the first on or before ' + fmtDate(a.firstPayment) + ' and each subsequent instalment on the same day of each following month.';
        var clauses = [
          { h: 'Settlement payment', body: [ pay,
            'Payment shall be made to the account nominated in writing by the Recipient, and time is of the essence.'
          ]},
          { h: 'Full and final settlement', body: [
            'On receipt of the settlement sum in full, the parties release each other from all claims, demands, and liabilities arising out of or connected with the Dispute, whether known or unknown at the date of this Agreement.',
            'This Agreement may be pleaded as a complete bar to any proceedings concerning the Dispute.'
          ]},
          { h: 'No admission', body: [
            'This Agreement is entered into to compromise a disputed claim and is not an admission of liability by either party.'
          ]},
          { h: 'Default', body: [
            'If any payment is not made within seven (7) days of its due date, the entire unpaid balance becomes immediately due, and the release above does not take effect until it is paid in full.'
          ]},
          a.confidential === 'yes' ? { h: 'Confidentiality', body: [
            'The parties shall keep the terms of this Agreement confidential, save for disclosures to professional advisers, as required by law, or to enforce this Agreement.'
          ] } : null,
          { h: 'Costs', body: [
            'Each party bears its own legal costs in connection with the Dispute and this Agreement.'
          ]},
          { h: 'Governing law', body: [
            'This Agreement is governed by the laws of Malaysia, and the parties submit to the jurisdiction of the Malaysian courts.'
          ]}
        ].filter(Boolean);
        return agreement({
          title: 'Settlement Agreement',
          dated: fmtDate(a.effectiveDate),
          parties: [
            '<strong>' + blank(a.p1Name) + '</strong>, of ' + blank(a.p1Address) + ' (the “Recipient”); and',
            '<strong>' + blank(a.p2Name) + '</strong>, of ' + blank(a.p2Address) + ' (the “Payer”).'
          ],
          recitals: [
            'A dispute has arisen between the parties concerning: ' + blank(a.dispute) + ' (the “Dispute”). The parties have agreed to settle the Dispute on the terms of this Agreement.'
          ],
          clauses: clauses,
          signatures: [
            { name: blank(a.p1Name), role: 'The Recipient' },
            { name: blank(a.p2Name), role: 'The Payer' }
          ]
        });
      }
    },

    /* ================================================= website terms == */
    'website-terms': {
      title: 'Website Terms & Conditions',
      description: 'Terms of use for a Malaysian business website, no signature needed.',
      steps: [
        { title: 'The business', fields: [
          { key: 'companyName', label: 'Business name', type: 'text', required: true },
          { key: 'regNo', label: 'Registration no.', type: 'text' },
          { key: 'websiteUrl', label: 'Website address', type: 'text', required: true, placeholder: 'https://…' },
          { key: 'contactEmail', label: 'Contact email', type: 'text', required: true }
        ]},
        { title: 'The site', fields: [
          { key: 'offering', label: 'What does the site do?', type: 'select', options: [
            ['info', 'Information / marketing only'],
            ['services', 'Sells services'],
            ['goods', 'Sells physical goods']], value: 'services' },
          { key: 'refundDays', label: 'Refund window (goods/services)', type: 'select', options: [['none', 'No returns unless faulty'], ['7', '7 days'], ['14', '14 days']], value: '7' },
          { key: 'effectiveDate', label: 'Effective date', type: 'date', required: true }
        ]}
      ],
      render: function (a) {
        var sells = a.offering === 'goods' || a.offering === 'services';
        var refund = a.refundDays === 'none'
          ? 'We do not accept returns or cancellations except where the goods or services are faulty or not as described, in which case your statutory rights under the Consumer Protection Act 1999 apply.'
          : 'You may cancel and request a refund within ' + esc(a.refundDays) + ' days of purchase, provided any goods are returned unused and in their original condition. Your statutory rights under the Consumer Protection Act 1999 are unaffected.';
        var s = 0;
        function h(t) { s++; return '<h2>' + s + '. ' + esc(t) + '</h2>'; }
        return '<div class="doc">' +
          '<h1 class="doc__title">Website Terms &amp; Conditions</h1>' +
          '<p class="doc__dated">' + blank(a.websiteUrl) + ', effective ' + fmtDate(a.effectiveDate) + '</p>' +
          h('Who we are') +
          '<p>This website is operated by ' + blank(a.companyName) + (a.regNo ? ' (Registration No. ' + esc(a.regNo) + ')' : '') + ' (“we”, “us”). You can contact us at ' + blank(a.contactEmail) + '.</p>' +
          h('Acceptance of these terms') +
          '<p>By using this site you agree to these terms. If you do not agree, do not use the site. We may update these terms from time to time; the version published on the site applies.</p>' +
          h('Use of the site') +
          '<p>You agree not to misuse the site, including by attempting unauthorised access, scraping at scale, introducing malicious code, or using the site for unlawful purposes. We may suspend access for misuse.</p>' +
          (sells ? h('Orders and payment') +
            '<p>All orders are offers to purchase which we may accept or decline. Prices are in Ringgit Malaysia and, where applicable, inclusive of service tax. A contract forms when we confirm your order. Obvious pricing errors do not bind us.</p>' +
            h('Cancellations and refunds') + '<p>' + refund + '</p>' : '') +
          h('Intellectual property') +
          '<p>The content of this site, text, graphics, logos, and design, belongs to us or our licensors. You may view and print content for your own use, but may not reproduce or exploit it commercially without our written consent.</p>' +
          h('Third-party links') +
          '<p>Links to third-party sites are provided for convenience. We do not control and are not responsible for their content or practices.</p>' +
          h('Disclaimer and limitation of liability') +
          '<p>The site and its content are provided on an “as is” basis. To the fullest extent permitted by law, we exclude liability for indirect or consequential loss, and our total liability in connection with the site' + (sells ? ' or any purchase' : '') + ' is limited to the amounts you paid us in the twelve (12) months before the claim arose. Nothing limits liability that cannot lawfully be limited.</p>' +
          h('Personal data') +
          '<p>We process personal data in accordance with our Privacy Notice, issued under the Personal Data Protection Act 2010, available on this site.</p>' +
          h('Governing law') +
          '<p>These terms are governed by the laws of Malaysia, and the Malaysian courts have exclusive jurisdiction.</p>' +
          '<p class="doc__notice">Generated with Lawgistics. This template reflects common Malaysian practice but is not legal advice, have it reviewed before publishing if the stakes are high.</p>' +
          '</div>';
      }
    },

    /* ============================================ PDPA privacy notice == */
    'pdpa-privacy-notice': {
      title: 'PDPA Privacy Notice',
      description: 'The privacy notice the Personal Data Protection Act 2010 requires.',
      steps: [
        { title: 'The business', fields: [
          { key: 'companyName', label: 'Business name', type: 'text', required: true },
          { key: 'regNo', label: 'Registration no.', type: 'text' },
          { key: 'contactEmail', label: 'Privacy contact email', type: 'text', required: true },
          { key: 'contactAddress', label: 'Business address', type: 'textarea', required: true }
        ]},
        { title: 'The data', fields: [
          { key: 'dataTypes', label: 'Personal data you collect', type: 'textarea', required: true, value: 'Name and contact details\nBilling and payment information\nOrder and transaction history\nTechnical data such as IP address and browser type' },
          { key: 'purposes', label: 'What you use it for', type: 'textarea', required: true, value: 'Processing orders and delivering our products and services\nBilling, receipts, and account management\nResponding to enquiries and providing support\nSending service updates and, with consent, marketing\nComplying with legal and regulatory obligations' },
          { key: 'thirdParties', label: 'Who you share it with', type: 'textarea', required: true, value: 'Payment processors\nDelivery and logistics providers\nIT and hosting service providers acting on our instructions' },
          { key: 'effectiveDate', label: 'Effective date', type: 'date', required: true }
        ]}
      ],
      render: function (a) {
        function list(v) {
          var items = String(v || '').split('\n').filter(function (l) { return l.trim(); });
          return '<ul>' + items.map(function (l) { return '<li>' + esc(l.trim()) + '</li>'; }).join('') + '</ul>';
        }
        var s = 0;
        function h(t) { s++; return '<h2>' + s + '. ' + esc(t) + '</h2>'; }
        return '<div class="doc">' +
          '<h1 class="doc__title">Privacy Notice</h1>' +
          '<p class="doc__dated">' + blank(a.companyName) + ', effective ' + fmtDate(a.effectiveDate) + '</p>' +
          '<p>This notice is issued by ' + blank(a.companyName) + (a.regNo ? ' (Registration No. ' + esc(a.regNo) + ')' : '') + ' of ' + blank(a.contactAddress) + ' under the Personal Data Protection Act 2010 (“PDPA”), and explains how we handle personal data in commercial transactions.</p>' +
          h('Personal data we collect') + list(a.dataTypes) +
          h('How we use it') + list(a.purposes) +
          h('Who we disclose it to') + list(a.thirdParties) +
          '<p>We do not sell personal data. Disclosure otherwise occurs only where required by law.</p>' +
          h('Retention and security') +
          '<p>We keep personal data only as long as needed for the purposes above or as required by law, and protect it with practical security measures appropriate to its sensitivity.</p>' +
          h('Your rights') +
          '<p>Under the PDPA you may request access to and correction of your personal data, limit its processing, and withdraw consent to direct marketing at any time, by writing to ' + blank(a.contactEmail) + '. We may charge a modest fee for access requests as permitted by the PDPA.</p>' +
          h('Contact') +
          '<p>Questions about this notice go to ' + blank(a.contactEmail) + '.</p>' +
          '<h2>Notis Privasi (Ringkasan Bahasa Malaysia)</h2>' +
          '<p>Notis ini dikeluarkan oleh ' + blank(a.companyName) + ' di bawah Akta Perlindungan Data Peribadi 2010. Kami mengumpul data peribadi anda (seperti nama, butiran hubungan, dan maklumat pembayaran) untuk memproses transaksi, memberikan perkhidmatan, dan mematuhi undang-undang. Anda berhak mengakses dan membetulkan data peribadi anda, dan menarik balik persetujuan untuk pemasaran langsung, dengan menghubungi ' + blank(a.contactEmail) + '. Versi penuh dalam Bahasa Malaysia boleh didapati atas permintaan.</p>' +
          '<p class="doc__notice">Generated with Lawgistics. Section 7 PDPA requires this notice in both English and Bahasa Malaysia, a summary in BM is included; obtain a full BM version before relying on it. Not legal advice.</p>' +
          '</div>';
      }
    },

    /* ========================================== contractor agreement == */
    'contractor-agreement': {
      title: 'Freelancer / Contractor Agreement',
      description: 'Engages an independent contractor without creating an employment relationship.',
      steps: [
        { title: 'The client', fields: [
          { key: 'clientName', label: 'Client name / company', type: 'text', required: true },
          { key: 'clientRegNo', label: 'Registration no.', type: 'text' },
          { key: 'clientAddress', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'The contractor', fields: [
          { key: 'contractorName', label: 'Contractor name / company', type: 'text', required: true },
          { key: 'contractorId', label: 'NRIC / registration no.', type: 'text' },
          { key: 'contractorAddress', label: 'Address', type: 'textarea', required: true }
        ]},
        { title: 'The engagement', fields: [
          { key: 'services', label: 'Services / deliverables', type: 'textarea', required: true, placeholder: 'Describe deliverables, not hours, e.g. “design and deliver brand identity: logo, palette, and brand guide”.' },
          { key: 'startDate', label: 'Start date', type: 'date', required: true },
          { key: 'feeBasis', label: 'Fee structure', type: 'select', options: [['fixed', 'Fixed fee'], ['monthly', 'Monthly'], ['hourly', 'Hourly rate']], value: 'fixed' },
          { key: 'feeAmount', label: 'Amount (RM)', type: 'number', required: true },
          { key: 'invoiceDays', label: 'Invoices payable within', type: 'select', options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']], value: '14' },
          { key: 'noticeDays', label: 'Termination notice', type: 'select', options: [['14', '14 days'], ['30', '30 days']], value: '14' }
        ]}
      ],
      render: function (a) {
        var basis = { fixed: 'a fixed fee of ' + rm(a.feeAmount),
                      monthly: 'a monthly fee of ' + rm(a.feeAmount),
                      hourly: 'an hourly rate of ' + rm(a.feeAmount) }[a.feeBasis || 'fixed'];
        return agreement({
          title: 'Independent Contractor Agreement',
          dated: fmtDate(a.startDate),
          parties: [
            '<strong>' + blank(a.clientName) + '</strong>' + (a.clientRegNo ? ' (No. ' + esc(a.clientRegNo) + ')' : '') + ', of ' + blank(a.clientAddress) + ' (the “Client”); and',
            '<strong>' + blank(a.contractorName) + '</strong>' + (a.contractorId ? ' (No. ' + esc(a.contractorId) + ')' : '') + ', of ' + blank(a.contractorAddress) + ' (the “Contractor”).'
          ],
          clauses: [
            { h: 'Engagement', body: [
              'The Client engages the Contractor as an independent contractor to provide, commencing on ' + fmtDate(a.startDate) + ': ' + blank(a.services) + ' (the “Services”).'
            ]},
            { h: 'Fees and invoicing', body: [
              'The Client shall pay the Contractor ' + basis + '. Invoices are payable within ' + (Number(a.invoiceDays) || 14) + ' days of the invoice date.',
              'The fees are inclusive of all of the Contractor’s costs unless agreed otherwise in writing.'
            ]},
            { h: 'Relationship of the parties', body: [
              'The Contractor is an independent contractor, and nothing in this Agreement creates an employment, agency, or partnership relationship. The Contractor has no authority to bind the Client.',
              'The Contractor is solely responsible for its own income tax and, where applicable, its own EPF and SOCSO arrangements, and shall indemnify the Client against any claim that statutory employer contributions were payable in respect of the Contractor.'
            ]},
            { h: 'Manner of performance', body: [
              'The Contractor controls the manner, method, and hours of performing the Services, provided the Services meet the agreed specifications and deadlines, and shall use its own equipment unless agreed otherwise.',
              'The Contractor may not subcontract or delegate the Services without the Client’s prior written consent.'
            ]},
            { h: 'Intellectual property', body: [
              'On receipt of full payment, the Contractor assigns to the Client all intellectual property rights in the deliverables created specifically for the Client under this Agreement.',
              'The Contractor retains its pre-existing materials and general know-how, and grants the Client a licence to use any pre-existing materials embedded in the deliverables.'
            ]},
            { h: 'Confidentiality', body: [
              'The Contractor shall keep the Client’s non-public information confidential, use it only to perform the Services, and return or destroy it when the engagement ends. This obligation survives termination.'
            ]},
            { h: 'Termination', body: [
              'Either party may terminate this Agreement on ' + (Number(a.noticeDays) || 14) + ' days’ written notice, or immediately for material breach not remedied within seven (7) days of written notice.',
              'On termination the Client shall pay for Services properly performed to the date of termination.'
            ]},
            { h: 'Liability', body: [
              'Neither party is liable for indirect or consequential loss. Each party’s total liability under this Agreement is capped at the total fees paid or payable in the twelve (12) months before the claim arose.'
            ]},
            { h: 'Governing law', body: [
              'This Agreement is governed by the laws of Malaysia, and the parties submit to the jurisdiction of the Malaysian courts.'
            ]}
          ],
          signatures: [
            { name: blank(a.clientName), role: 'The Client' },
            { name: blank(a.contractorName), role: 'The Contractor' }
          ]
        });
      }
    }
  };

  global.LG_DOC_HELPERS = { fmtDate: fmtDate, rm: rm };

})(window);
