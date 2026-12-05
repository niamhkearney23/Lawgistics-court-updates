/**
 * Lookup tables have no prototype, so a key such as "constructor" or "toString" from a form or URL
 * never matches. Every table below is read with values that come from requests.
 */
export const lookup = (o) => Object.freeze(Object.assign(Object.create(null), o));

export const TOPICS = [
  { slug: 'work', name: 'Work', seo: 'Employment law in Malaysia: cases and explainers', blurb: 'Pay, dismissal, contracts and conditions at work.' },
  { slug: 'renting-property', name: 'Renting & property', word: 'Property', seo: 'Tenancy and property in Malaysia: cases and explainers', blurb: 'Tenancies, home purchases, developers and neighbours.' },
  { slug: 'consumers', name: 'Consumers', seo: 'Consumer rights in Malaysia: cases and explainers', blurb: 'Refunds, faulty goods, services and unfair terms.' },
  { slug: 'scams', name: 'Scams', seo: 'Scams and fraud in Malaysia: cases and explainers', blurb: 'Fraud, mule accounts and getting money back.' },
  { slug: 'family', name: 'Family', seo: 'Family law in Malaysia: cases and explainers', blurb: 'Marriage, divorce, children and inheritance.' },
  { slug: 'business', name: 'Business', seo: 'Small business law in Malaysia: cases and explainers', blurb: 'Small business contracts, debts and disputes.' },
];
export const TOPIC_BY_SLUG = lookup(Object.fromEntries(TOPICS.map((t) => [t.slug, t])));

export const KINDS = lookup({
  court_update: { label: 'Court update', path: 'explained' },
  explainer: { label: 'Can they do that?', path: 'can-they-do-that' },
});

export const STATUSES = ['draft', 'source_checked', 'reviewed', 'scheduled', 'published'];
export const STATUS_LABEL = lookup({
  draft: 'Draft',
  source_checked: 'Source checked',
  reviewed: 'Reviewed',
  scheduled: 'Scheduled',
  published: 'Published',
});

/** Procedural stage of a reported case. `open` stages mean nothing final has been decided. */
export const STAGES = lookup({
  allegation: { label: 'Allegation or charge', note: 'Nothing has been decided by a court. Allegations are untested.', open: true },
  ongoing: { label: 'Hearing under way', note: 'The court has not given its decision.', open: true },
  decided_first: { label: 'Decided at first instance', note: 'This decision can usually be appealed, and may be changed on appeal.', open: false },
  appeal_pending: { label: 'Decided, appeal pending', note: 'A higher court has been asked to look at this decision. The outcome may change.', open: true },
  appeal_decided: { label: 'Decided on appeal', note: 'An appeal court has ruled. A further appeal may still be possible.', open: false },
  final: { label: 'Final decision', note: 'Decided by the Federal Court, the highest court in Malaysia.', open: false },
  unknown: { label: 'Status not confirmed', note: 'We could not confirm the current stage of this case.', open: true },
});

export const SOURCE_TYPES = lookup({
  judgment: { label: 'Judgment', primary: true },
  court_release: { label: 'Court release or press summary', primary: true },
  law_report: { label: 'Law report', primary: true },
  legislation: { label: 'Legislation', primary: true },
  official_statement: { label: 'Official statement', primary: true },
  own_summary: { label: 'Lawgistics case summary, checked against the judgment', primary: true },
  secondary_news: { label: 'News report', primary: false },
  secondary_commentary: { label: 'Law firm or academic commentary', primary: false },
  other: { label: 'Other', primary: false },
});

/** Source types that count as reading the decision itself, for court updates. */
export const DECISION_SOURCE_TYPES = ['judgment', 'court_release', 'law_report', 'own_summary'];

export const FLAG_TYPES = lookup({
  reporting_restriction: 'Possible reporting restriction',
  anonymisation: 'Anonymisation needed (children, complainants, protected parties)',
  ongoing_proceedings: 'Ongoing proceedings (sub judice risk)',
  uncertain_status: 'Case status uncertain',
  secondary_only: 'Relies on secondary coverage only',
  other: 'Other check needed',
});

export const RECORD_TYPES = lookup({
  allegation: 'Alleged',
  argument: 'Argued',
  finding: 'Found',
  order: 'Ordered',
  appeal: 'Appeal',
  law: 'The law says',
  unknown: 'Not yet known',
});

/** Who a newsletter subscriber says they are. Optional; used to send lawyers the practitioner edition and to count readers by type. */
export const AUDIENCES = lookup({
  public: 'A member of the public',
  lawyer: 'A lawyer or legal professional',
  student: 'A law student',
  business: 'A business owner, manager or HR',
});

export const NEXT_STEPS = lookup({
  newsletter: 'Invite to newsletter',
  workshop: 'Invite to register workshop interest',
  help: 'Point to the legal help page',
  none: 'No call to action',
});

export const SOCIAL_FORMATS = lookup({
  carousel: 'Instagram carousel',
  reel: 'Reel script',
  caption: 'Caption',
  newsletter: 'Newsletter paragraph',
});
export const LANGS = lookup({ en: 'English', ms: 'Bahasa Malaysia' });

export const PRICE_BANDS = lookup({
  free_only: 'I would only come if it were free',
  up_to_30: 'Up to RM30',
  '30_60': 'RM30 to RM60',
  '60_100': 'RM60 to RM100',
  over_100: 'More than RM100',
  unsure: 'Not sure yet',
});
export const FORMAT_PREFS = lookup({
  online_evening: 'Online, weekday evening',
  online_weekend: 'Online, weekend',
  in_person: 'In person, Klang Valley',
  recording: 'A recording I can watch later',
});
