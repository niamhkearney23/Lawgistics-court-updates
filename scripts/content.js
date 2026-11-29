/**
 * Seed content.
 *
 * EXAMPLE is a worked court update about a real Federal Court decision. It was drafted from
 * secondary commentary only: the drafter could not open the judgment or the commentary pages
 * themselves. It must be checked against the judgment by a person before it is published.
 *
 * SAMPLE_EXPLAINERS and SAMPLE_WORKSHOPS are placeholders for previewing the design. They are
 * marked as sample content, are visible only in preview mode, and have not been legally reviewed.
 */

export const EXAMPLE = {
  article: {
    kind: 'court_update',
    slug: 'late-handover-clock-starts-at-booking-fee',
    topic: 'renting-property',
    hook: 'They paid a booking fee. The keys came late.',
    title: 'Late handover? Count from the booking fee.',
    dek: 'The Federal Court ruled in 2021 that where a developer took a booking fee, the time allowed for handing over a new home runs from that payment, not from the date on the sale and purchase agreement.',
    court: 'Federal Court',
    court_place: 'Putrajaya',
    jurisdiction: 'Malaysia (Peninsular)',
    case_name: 'PJD Regency Sdn Bhd v Tribunal Tuntutan Pembeli Rumah & Anor and other appeals',
    case_ref: '[2021] 2 MLJ 60',
    decision_date: '2021-01-19',
    procedural_stage: 'final',
    what_happened: `When you buy a home from a licensed developer in Peninsular Malaysia, the sale and purchase agreement is a standard form set by regulation: Schedule G for landed homes and Schedule H for strata units. The form fixes how long the developer has to hand over the property, known as delivering vacant possession. If the developer is late, the buyer is owed liquidated damages for the delay.

The dispute was about when that period starts. Buyers had paid a booking fee before signing their agreements. When their homes were delivered late, they said the delay should be counted from the day the booking fee was paid. The developers said the period only began on the date of the signed agreement, which came later.

The Court of Appeal had reached conflicting answers in different cases. Seven appeals, arising from three sets of cases, went to the Federal Court to settle the point.`,
    decision: `On 19 January 2021 the Federal Court ruled for the buyers. Where a developer has collected a booking fee, the period for delivering vacant possession runs from the date the booking fee was paid, not from the date of the sale and purchase agreement. Damages for late delivery are calculated from the same starting point.

The court began with the purpose of the housing laws. It treated the Housing Development (Control and Licensing) Act 1966 and its regulations as social legislation meant to protect homebuyers. The regulations prohibit developers from collecting booking fees, so a developer that took one could not rely on the later date printed in the agreement to give itself more time. The court followed earlier Supreme Court decisions that had taken the same approach.

In two of the appeals the court also held that the certification referred to in the handover clause of Schedule H means the certificate of completion and compliance, not a certificate of practical completion.`,
    record: `Argument: The buyers said the delivery period began on the date they paid the booking fee.
Argument: The developers said it began on the date of the signed sale and purchase agreement.
Law: The Housing Development (Control and Licensing) Regulations 1989 prohibit developers from collecting booking fees.
Finding: Where a booking fee was paid, the time for delivering vacant possession runs from the date of that payment.
Finding: The housing legislation is social legislation, to be read in a way that protects buyers.
Unknown: How far the ruling reaches back to disputes that were decided or settled before January 2021.`,
    why_it_matters: `The gap between paying a booking fee and signing the agreement can be weeks or months. Under this ruling, that gap counts. A home that looks as if it was delivered on time when measured from the agreement date may turn out to be late when measured from the booking fee. A home that was already late may be later still, and because damages build up over the period of delay, an earlier starting date can mean a larger sum.

It also matters for evidence. If you paid a booking fee, the receipt or bank record showing the date of payment is the document that fixes the starting point. Keep it with your agreement.`,
    limits: `- This decision is about homes bought from licensed developers under the statutory sale agreements in Peninsular Malaysia. Sabah and Sarawak have their own housing laws, and buying from a previous owner is a different situation.
- It applies where a booking fee was actually paid before the agreement was signed. If you paid nothing before signing, the question does not arise.
- How much anyone is owed depends on the purchase price, the length of the delay and the terms of the agreement.
- Time limits apply to claims, both in the Tribunal for Homebuyer Claims and in court. This article cannot tell you whether a particular claim is still in time.
- Commentators have disagreed about how far the ruling reaches back to disputes decided or settled before it was given.
- The decision dates from 2021. Later cases may have refined it.`,
    next_step_kind: 'workshop',
    next_step_text: 'We are planning a practical session for homebuyers on late delivery and defects. Tell us if you would come.',
  },
  sources: [
    {
      source_type: 'secondary_commentary',
      title: 'Federal Court: Time for delivery of vacant possession runs from date of payment of booking fee (Mondaq)',
      url: 'https://www.mondaq.com/contracts-and-commercial-law/1039970/federal-court-time-for-delivery-of-vacant-possession-runs-from-date-of-payment-of-booking-fee',
      note: 'Seen as a search summary only. Open and read before marking as checked.',
    },
    {
      source_type: 'secondary_commentary',
      title: 'Federal Court holds date of calculation of liquidated agreed damages begins from date of payment of booking fee (Rahmat Lim & Partners)',
      url: 'https://rahmatlim.com/publication/articles/17822/federal-court-holds-date-of-calculation-of-liquidated-agreed-damages-begins-from-date-of-payment-of-booking-fee',
      note: 'Seen as a search summary only. Open and read before marking as checked.',
    },
    {
      source_type: 'secondary_commentary',
      title: 'Housing developers beware: aftermath of PJD (Lexology)',
      url: 'https://www.lexology.com/library/detail.aspx?g=61541225-5de3-4473-a290-28e04449f494',
      note: 'Seen as a search summary only. Source for the note on disagreement about earlier disputes.',
    },
    {
      source_type: 'secondary_news',
      title: "LAD to be calculated from collection of 'booking fee': Federal Court (EdgeProp)",
      url: 'https://www.edgeprop.my/content/1790141/lad-be-calculated-collection-%E2%80%98booking-fee%E2%80%99-%E2%80%94-federal-court',
      note: 'Seen as a search summary only.',
    },
  ],
  flags: [
    {
      flag_type: 'other',
      note: 'The judgment itself has not been read. Obtain [2021] 2 MLJ 60 (or the grounds from the judiciary) and add it as a source. Confirm against it: the decision date, the number of appeals, the panel, the exact holding on booking fees, the Schedule H certificate point, and which Supreme Court cases were followed.',
    },
    {
      flag_type: 'other',
      note: 'Check for later developments since 2021 (Federal Court or Court of Appeal decisions, or amendments to the 1989 Regulations) and update "limits" accordingly.',
    },
  ],
};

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
