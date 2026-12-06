/**
 * Lookup tables have no prototype, so a key such as "constructor" or "toString" from a form or URL
 * never matches. Every table below is read with values that come from requests.
 */
export const lookup = (o) => Object.freeze(Object.assign(Object.create(null), o));

export const TOPICS = [
  { slug: 'work', name: 'Work', blurb: 'Pay, dismissal, contracts and conditions at work.' },
  { slug: 'renting-property', name: 'Renting & property', word: 'Property', blurb: 'Tenancies, home purchases, developers and neighbours.' },
  { slug: 'consumers', name: 'Consumers', blurb: 'Refunds, faulty goods, services and unfair terms.' },
  { slug: 'scams', name: 'Scams', blurb: 'Fraud, mule accounts and getting money back.' },
  { slug: 'family', name: 'Family', blurb: 'Marriage, divorce, children and inheritance.' },
  { slug: 'business', name: 'Business', blurb: 'Small business contracts, debts and disputes.' },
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

/**
 * Procedural stage of a reported case. `open` stages mean nothing final has been decided.
 * The notes here are the Malaysian ones. Use stageNote(key, edition) wherever the edition is known:
 * the note for a final decision names a different court in each edition.
 */
export const STAGES = lookup({
  allegation: { label: 'Allegation or charge', note: 'Nothing has been decided by a court. Allegations are untested.', open: true },
  ongoing: { label: 'Hearing under way', note: 'The court has not given its decision.', open: true },
  decided_first: { label: 'Decided at first instance', note: 'This decision can usually be appealed, and may be changed on appeal.', open: false },
  appeal_pending: { label: 'Decided, appeal pending', note: 'A higher court has been asked to look at this decision. The outcome may change.', open: true },
  appeal_decided: { label: 'Decided on appeal', note: 'An appeal court has ruled. A further appeal may still be possible.', open: false },
  final: { label: 'Final decision', note: 'Decided by the Federal Court, the highest court in Malaysia.', open: false },
  unknown: { label: 'Status not confirmed', note: 'We could not confirm the current stage of this case.', open: true },
});

/** The stage notes that differ by edition. Any stage not listed here uses its note in STAGES. */
export const STAGE_NOTES = lookup({
  MY: lookup({ final: 'Decided by the Federal Court, the highest court in Malaysia.' }),
  AU: lookup({ final: 'Decided by the High Court of Australia, the highest court in Australia.' }),
});

/** The reader's note for a stage in an edition. An unknown edition gets a note that names no court. */
export function stageNote(stageKey, edition) {
  const stage = STAGES[stageKey];
  if (!stage) return '';
  const byEdition = STAGE_NOTES[edition];
  if (byEdition) return byEdition[stageKey] || stage.note;
  return stageKey === 'final' ? 'Decided by the highest court in the country.' : stage.note;
}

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
  // Raised by the legal gate, or by hand.
  suppression_order: 'Possible suppression or non-publication order',
  family_matter: 'Family or matrimonial proceedings',
  child: 'A child is involved',
  sexual_offence: 'Sexual offence: complainant identity',
  criminal_matter: 'Criminal proceedings',
  private_names: 'A private person is named',
  pending_appeal: 'May be appealed, or an appeal is pending',
  protected_person: 'Protected witness, trafficking victim or protected party',
  sensitive_subject: 'Race, religion or royalty (3R) or sedition risk',
  restricted_tribunal: 'Guardianship, mental health, coroner or domestic violence',
  source_permission: 'Source permission not recorded',
  register_match: 'Matches the suppression and restrictions register',
  ai_draft: 'Drafted by AI: read it against the judgment',
  complaint: 'Complaint or legal letter received',
  image_identity: 'The image may identify someone the law protects',
});

/**
 * How serious a finding or flag is. Higher rank is more serious.
 *  - block: the candidate stops and is never sent to AI; on an article, only a lawyer can resolve it.
 *  - lawyer: held for a lawyer; only a lawyer can resolve it.
 *  - redact: drafted without identifying the people concerned, then held for a lawyer.
 *  - warn: an editor can resolve it. It never takes a published article down.
 */
export const SEVERITIES = lookup({
  block: lookup({ label: 'Blocked until a lawyer releases it', rank: 4, lawyerOnly: true }),
  lawyer: lookup({ label: 'Held for a lawyer', rank: 2, lawyerOnly: true }),
  redact: lookup({ label: 'Redact, then a lawyer checks it', rank: 3, lawyerOnly: true }),
  warn: lookup({ label: 'Check before it moves on', rank: 1, lawyerOnly: false }),
});
/** The severities only a lawyer can resolve, and that take a published article down. */
export const LAWYER_SEVERITIES = Object.freeze(['block', 'lawyer', 'redact']);
export const isLawyerSeverity = (severity) => LAWYER_SEVERITIES.includes(severity);
/** The most serious of a list of severities, or null for an empty list. Unknown values count as block. */
export function worstSeverity(list) {
  let worst = null;
  for (const s of list || []) {
    const sev = SEVERITIES[s] ? s : 'block';
    if (!worst || SEVERITIES[sev].rank > SEVERITIES[worst].rank) worst = sev;
  }
  return worst;
}

/**
 * The lowest severity a flag raised by hand (or by a complaint) may have, by flag type (amendment A37).
 * The form offers no lower choice. It does not apply to findings of the legal gate, whose severity the
 * rule sets: a bare mention of "the children" is a warn finding of type child, for example.
 * image_identity is held at lawyer level too, because the gate raises it at that level (A28).
 */
const LAWYER_FLOOR = [
  'reporting_restriction', 'anonymisation', 'suppression_order', 'family_matter', 'child', 'sexual_offence',
  'criminal_matter', 'protected_person', 'restricted_tribunal', 'register_match', 'complaint', 'image_identity',
];
export const SEVERITY_FLOOR = lookup(Object.fromEntries(Object.keys(FLAG_TYPES).map((t) => [t, LAWYER_FLOOR.includes(t) ? 'lawyer' : 'warn'])));
/** The severity a hand-raised flag gets: the one chosen, raised to the floor for its type. Unknown values become lawyer. */
export function manualSeverity(flagType, chosen) {
  const floor = SEVERITY_FLOOR[flagType] || 'lawyer';
  const want = SEVERITIES[chosen] ? chosen : 'lawyer';
  return SEVERITIES[want].rank >= SEVERITIES[floor].rank ? want : floor;
}
/** The severities the form offers for a hand-raised flag of this type. */
export const manualSeverityChoices = (flagType) => ((SEVERITY_FLOOR[flagType] || 'lawyer') === 'warn' ? ['warn', 'lawyer'] : ['lawyer']);

/** Editions. This site publishes only SITE_EDITION; other editions can be drafted and reviewed here. */
export const EDITIONS = lookup({
  MY: lookup({ name: 'Malaysia', jurisdiction: 'Malaysia', timeZone: 'Asia/Kuala_Lumpur' }),
  AU: lookup({ name: 'Australia', jurisdiction: 'Australia', timeZone: 'Australia/Sydney' }),
});

/** Roles. Being a lawyer is separate (users.is_lawyer), set by an owner together with a note. */
export const USER_ROLES = lookup({
  owner: 'Owner',
  editor: 'Editor',
});

/** What the owner has recorded about a judgment source. */
export const SOURCE_PERMISSIONS = lookup({
  not_recorded: 'Not recorded',
  auto_allowed: 'Automatic collection allowed',
  person_only: 'A person may enter judgments from it',
  refused: 'Refused',
});

export const CANDIDATE_STATUSES = lookup({
  new: 'New',
  blocked: 'Blocked',
  triaged: 'Triaged',
  drafting: 'Drafting',
  rejected: 'Rejected',
  drafted: 'Drafted',
  dismissed: 'Dismissed',
});

/** Whether the gate read the whole judgment: only 'full' with 2,000 or more characters avoids NO_TEXT. */
export const TEXT_STATUSES = lookup({
  full: 'Full text read',
  none: 'No text',
  truncated: 'Cut off at the read limit',
});

/**
 * Kinds of complaint (amendment A37). For each:
 *  - autoTakedown: logging it takes a published article down at once;
 *  - flagType and severity: the flag it raises on the article (inserted by hand, auto = 0);
 *  - prefillRestriction: the form opens a restrictions entry filled in from it.
 * A takedown request and "other" do not take the article down on their own; the form offers "Take it down now".
 */
export const COMPLAINT_KINDS = lookup({
  court_order: lookup({ label: 'Court order', autoTakedown: true, flagType: 'complaint', severity: 'lawyer', prefillRestriction: true }),
  suppression_or_nonpublication: lookup({ label: 'Suppression or non-publication order', autoTakedown: true, flagType: 'complaint', severity: 'lawyer', prefillRestriction: true }),
  lawyer_letter: lookup({ label: "Lawyer's letter", autoTakedown: true, flagType: 'complaint', severity: 'lawyer', prefillRestriction: true }),
  correction_request: lookup({ label: 'Correction request', autoTakedown: false, flagType: 'other', severity: 'warn', prefillRestriction: false }),
  takedown_request: lookup({ label: 'Takedown request', autoTakedown: false, flagType: 'complaint', severity: 'lawyer', prefillRestriction: false }),
  other: lookup({ label: 'Other', autoTakedown: false, flagType: 'complaint', severity: 'lawyer', prefillRestriction: false }),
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
