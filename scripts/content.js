import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Seed content.
 *
 * LIBRARY EXPLAINERS (scripts/library-explainers.json) are public explainers about real decisions.
 * Each was drafted by software from one page of the Lawgistics case library (lawgistics.my/court-updates),
 * using only what that page says, and was then checked against the page by two independent checkers.
 * The library pages themselves were prepared from the judgments and reviewed by a lawyer.
 * These explainers are still drafts: a person must read each against the judgment before it is published.
 *
 * SAMPLE_EXPLAINERS and SAMPLE_WORKSHOPS are placeholders for previewing the design. They are
 * marked as sample content, are visible only in preview mode, and have not been legally reviewed.
 */

const here = path.dirname(fileURLToPath(import.meta.url));

/** Returns [{ article, sources, flags, verification }] or [] if the file is absent. */
export function loadLibraryExplainers() {
  const file = path.join(here, 'library-explainers.json');
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')).map((x) => ({
    article: x.article,
    photo: x.photo || null,
    verification: x.verification || null,
    sources: [
      {
        source_type: 'own_summary',
        title: `Lawgistics case summary: ${x.article.case_name}`,
        url: x.library_url,
        note: 'The library summary this explainer was drafted from. It was prepared from the full judgment and reviewed by a lawyer.',
      },
    ],
    flags: [
      { flag_type: 'other', note: 'Drafted by software from the library summary only. Read it against the judgment itself, correct anything that differs, and add the judgment as a source.' },
      { flag_type: 'uncertain_status', note: 'The library summary does not say whether this decision has been appealed. Check before publishing, and update the stage and the limits.' },
      ...(x.verification && !x.verification.pass
        ? [{ flag_type: 'other', note: `An independent check raised points to resolve: ${[...(x.verification.unsupported || []), ...(x.verification.misleading || [])].join(' | ') || x.verification.note}` }]
        : []),
    ],
  }));
}

export const SAMPLE_EXPLAINERS = [
  {
    article: {
      kind: 'explainer',
      slug: 'can-my-employer-cut-my-pay-without-my-agreement',
      topic: 'work',
      hook: 'A 15 per cent cut, announced at a town hall.',
      title: 'Can my employer cut my pay without my agreement?',
      dek: 'Generally, no. Your pay is a term of your contract, and one side cannot rewrite a contract alone. But what you do next, and how quickly, matters.',
      what_happened: `Aina has worked at a logistics company for four years. At a town hall, management announces that from next month everyone's salary will drop by 15 per cent because of business conditions. Nobody is asked to sign anything. Her next payslip is lower.`,
      decision: `Salary is a term of the employment contract. As a general rule a contract can only be changed if both sides agree, so an employer cannot reduce pay simply by announcing it.

For employees covered by the Employment Act 1955, the Act also limits what may be deducted from wages to a short list of lawful deductions. Other deductions need the employee's written request or official permission.

A significant pay cut imposed without consent can amount to a fundamental breach of the contract. In some cases employees have treated themselves as dismissed, known as constructive dismissal, and brought a claim. That is a serious step with strict conditions, and it can fail.`,
      why_it_matters: `Staying silent can later be read as acceptance. If you keep working on lower pay for months without objecting, it becomes harder to argue that you never agreed.

An objection in writing, made early and politely, protects your position without ending the relationship. It also gives the employer a chance to explain or to negotiate.`,
      limits: `- Your contract or a collective agreement may allow some changes, for example to allowances or bonuses described as discretionary.
- If you agreed to the cut, even by email or message, the position is different.
- A claim that you were dismissed without just cause must generally be filed with the Industrial Relations Department within 60 days of the dismissal.
- Whether leaving counts as constructive dismissal depends heavily on the facts. Get advice before you resign.`,
      next_step_kind: 'newsletter',
      next_step_text: '',
    },
    sources: [
      { source_type: 'legislation', title: 'Employment Act 1955, section 24 (lawful deductions)', url: '', note: 'Sample. Citation to be verified.' },
      { source_type: 'legislation', title: 'Industrial Relations Act 1967, section 20', url: '', note: 'Sample. Citation to be verified.' },
    ],
    photo: { file: 'walkway-pasar-seni.jpg', alt: 'Commuters, seen from behind, crossing a covered walkway to a Kuala Lumpur train station.', credit: 'Slleong, Wikimedia Commons', licence: 'CC0', source: 'https://commons.wikimedia.org/wiki/File:KJ_Line_Pasar_Seni_Entrance_3.jpg' },
  },
  {
    article: {
      kind: 'explainer',
      slug: 'can-my-landlord-change-the-locks-over-late-rent',
      topic: 'renting-property',
      hook: 'Two months behind. A new lock on the door.',
      title: 'Can my landlord change the locks because I am late with rent?',
      dek: 'Not on their own say-so. A landlord in Malaysia generally needs a court order to take back a rented home, even when rent is owed.',
      what_happened: `Farid rents a flat in Petaling Jaya. He loses some shifts and falls two months behind on rent. One evening he comes home to find the lock changed and a note saying his belongings will be returned when he pays.`,
      decision: `Section 7(2) of the Specific Relief Act 1950 says that where a tenancy has ended but the occupier stays on, the person entitled to the property cannot enforce the right to recover it except through the court. In practice a landlord should not evict a tenant by changing locks, removing doors or cutting off utilities. The lawful route is to end the tenancy properly and then apply to court for possession.

Unpaid rent is recovered separately. A landlord can sue for it, or apply to court under the Distress Act 1951 for a warrant allowing certain belongings on the premises to be seized and sold. That also needs a court. A landlord who simply holds on to a tenant's belongings is taking a legal risk.`,
      why_it_matters: `The rule cuts both ways. A tenant who is locked out may have a claim for damages. A landlord who has been patient for months may not realise that self-help can turn a simple claim for rent into a claim against the landlord.`,
      limits: `- The rent is still owed. The rule is about how a landlord recovers the property, not about whether the debt exists.
- A licence to occupy, such as a hotel room or some room-rental arrangements, is not always treated in the same way as a tenancy.
- If you have already moved out and left the place empty, the position is different.
- Much of the relationship is governed by your written agreement, so its terms matter a great deal.`,
      next_step_kind: 'help',
      next_step_text: 'Locked out, or owed months of rent? General information only goes so far.',
    },
    sources: [
      { source_type: 'legislation', title: 'Specific Relief Act 1950, section 7(2)', url: '', note: 'Sample. Citation to be verified.' },
      { source_type: 'legislation', title: 'Distress Act 1951', url: '', note: 'Sample. Citation to be verified.' },
    ],
    photo: { file: 'flat-corridor-gombak.jpg', alt: 'The shared corridor of a walk-up flat, lined with steel grille gates.', credit: 'Wiki Farazi, Wikimedia Commons (cropped)', licence: 'CC0', source: 'https://commons.wikimedia.org/wiki/File:Flat_Taman_Samudera,_Taman_Samudera_20240101_122951.jpg' },
  },
  {
    article: {
      kind: 'explainer',
      slug: 'can-a-shop-refuse-a-refund-because-of-a-no-refunds-sign',
      topic: 'consumers',
      hook: 'It broke in a week. The sign said no returns.',
      title: 'Can a shop refuse a refund because the sign says "no refunds"?',
      dek: 'A sign does not switch off the law. If what you bought is faulty or not as described, the Consumer Protection Act 1999 gives you rights that a notice at the till cannot remove.',
      what_happened: `Mei Ling buys a rice cooker. It stops heating after a week. When she takes it back, the shop points to a sign by the till: "Goods sold are not returnable."`,
      decision: `The Consumer Protection Act 1999 builds guarantees into the supply of goods to consumers, including that the goods are of acceptable quality, fit for their purpose and match their description. The Act says its protections apply despite anything to the contrary in an agreement, so a seller cannot remove them with a sign or a line on a receipt.

If goods fail one of the guarantees, the consumer can ask the supplier to put it right. Depending on how serious the failure is, the remedy may be a repair, a replacement or a refund.`,
      why_it_matters: `Many people give up when they see the sign. For lower-value disputes, the Tribunal for Consumer Claims is designed to be used without a lawyer.`,
      limits: `- A change of mind is different. The guarantees are about faulty or misdescribed goods. A shop is not generally required to refund you because you chose the wrong colour.
- If a defect was specifically pointed out to you before you bought, you may not be able to complain about that defect.
- The Act covers goods and services bought for personal or household use, not purchases made for a business.
- The tribunal has a monetary limit and a time limit for filing. Check both before you rely on it.`,
      next_step_kind: 'newsletter',
      next_step_text: '',
    },
    sources: [{ source_type: 'legislation', title: 'Consumer Protection Act 1999, Part V (guarantees in respect of supply of goods) and section 6', url: '', note: 'Sample. Citation to be verified.' }],
    photo: { file: 'five-foot-way-temoh.jpg', alt: 'A five-foot way under arched shophouses, with folding shutters pulled closed.', credit: 'Slleong, Wikimedia Commons', licence: 'CC0', source: 'https://commons.wikimedia.org/wiki/File:Temoh_14.jpg' },
  },
  {
    article: {
      kind: 'explainer',
      slug: 'can-a-client-refuse-to-pay-because-nothing-was-signed',
      topic: 'business',
      hook: 'Agreed on WhatsApp. Delivered. Unpaid.',
      title: 'Can a client refuse to pay because we never signed a contract?',
      dek: 'Usually not for that reason alone. Most agreements do not have to be in writing to be binding. The hard part is proving what was agreed.',
      what_happened: `Daniel runs a two-person design studio. A café owner asks him over WhatsApp to design a menu and signage for RM4,000. He delivers the work. The café uses the designs, then says there was "no contract" and offers RM1,500.`,
      decision: `Under the Contracts Act 1950 an agreement can be made in writing or by word of mouth. What makes it a contract is an offer, an acceptance, something of value exchanged, and an intention to be bound. A message thread agreeing a job and a price can be evidence of all of these.

Some kinds of agreement do need writing or other formalities under specific laws. An ordinary agreement to supply design work for a fee is not usually one of them.`,
      why_it_matters: `For a small business the practical question is evidence. Messages, emails, invoices, delivery of the work and the client's use of it all help to show that there was an agreement and what its terms were. A one-paragraph confirmation sent before starting work is cheap insurance.`,
      limits: `- If the price or the scope was never actually agreed, a court may have to decide what a reasonable sum would be. That may not be what you invoiced.
- If the client says the work was defective or late, that is a different dispute.
- Claims must be brought within a limitation period. For most contract claims in Peninsular Malaysia it is six years, but do not leave it late.
- For smaller sums there is a simplified small claims procedure in the Magistrates' Court. Check the current limit.`,
      next_step_kind: 'workshop',
      next_step_text: 'Would a practical session on getting paid be useful to you? Tell us.',
    },
    sources: [
      { source_type: 'legislation', title: 'Contracts Act 1950, section 10', url: '', note: 'Sample. Citation to be verified.' },
      { source_type: 'legislation', title: 'Limitation Act 1953, section 6', url: '', note: 'Sample. Citation to be verified.' },
    ],
    photo: { file: 'shoplot-roofs-melaka.jpg', alt: 'Rows of identical three-storey shoplots with red roofs, seen from above.', credit: 'McKay Savage, Wikimedia Commons (cropped)', licence: 'CC BY 2.0', source: 'https://commons.wikimedia.org/wiki/File:Malaysia_-_Malaka_-_22_-_identical_buildings_(6320845486).jpg' },
  },
];

export const SAMPLE_WORKSHOPS = [
  {
    title: 'Can my employer do that? Pay cuts, dismissal and resigning safely',
    summary: 'A 90 minute live session for employees on the three moments when people most often lose rights by accident: a change to pay or duties, a dismissal, and a resignation.',
    description: `What we expect to cover, subject to the presenter:

- What an employer can and cannot change without your agreement
- What to put in writing, and when
- The 60 day window after a dismissal, and what happens at the Industrial Relations Department
- Resigning: notice, final pay and the risks of walking out
- Where free and low-cost help is available

General education, with time for questions. Not advice on individual cases.`,
  },
  {
    title: 'Late keys, leaks and cracks: a homebuyer\'s guide to claiming against a developer',
    summary: 'A 90 minute live session for people who have bought, or are about to buy, a home from a developer.',
    description: `What we expect to cover, subject to the presenter:

- How late delivery damages are worked out, and why the booking fee date can matter
- Defects: what to record, and the defect liability period
- The Tribunal for Homebuyer Claims: who can use it, limits and deadlines
- What to check before you sign

General education, with time for questions. Not advice on individual cases.`,
  },
];
