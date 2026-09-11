/* Legal roles shown on jobs.html.
   Firms post these themselves, so nothing here is scraped and no recruiter
   contact details are stored. Replace the examples below with real openings:
   anything with example:true renders with a placeholder badge and cannot be
   applied to.

   wants[] are the things a student can actually go and do. Nothing here scores
   a person on their university, their school or their name, because a student
   cannot change those and a board that ranks on them is doing harm. */
var LG_JOBS = {
  updated: '2026-08-27',
  roles: [
    { id: 'ex1', example: true,
      firm: 'Example Firm, Kuala Lumpur', title: 'Pupillage, corporate and commercial',
      location: 'Kuala Lumpur', type: 'Pupillage', intake: 'Intake 2027',
      areas: ['Corporate', 'Contract & Commercial'],
      stage: ['final', 'graduated', 'awaiting'],
      wants: ['areaMatch', 'internship', 'drafting', 'bm', 'courtExposure'],
      note: 'This is a placeholder so you can see how a listing looks.' },
    { id: 'ex2', example: true,
      firm: 'Example Firm, Petaling Jaya', title: 'Pupillage, litigation and dispute resolution',
      location: 'Selangor', type: 'Pupillage', intake: 'Intake 2027',
      areas: ['Litigation', 'Civil Procedure'],
      stage: ['final', 'graduated', 'awaiting'],
      wants: ['areaMatch', 'mooting', 'courtExposure', 'bm', 'internship'],
      note: 'This is a placeholder so you can see how a listing looks.' },
    { id: 'ex3', example: true,
      firm: 'Example Firm, Penang', title: 'Legal internship, six weeks',
      location: 'Penang', type: 'Internship', intake: 'December 2026',
      areas: ['Land & Property', 'Contract & Commercial'],
      stage: ['penultimate', 'final'],
      wants: ['areaMatch', 'drafting', 'mandarin'],
      note: 'This is a placeholder so you can see how a listing looks.' },
    { id: 'ex4', example: true, linkOut: true, sourceUrl: '#',
      firm: 'Example Firm, Johor Bahru', title: 'Pupillage, corporate',
      location: 'Johor Bahru', type: 'Pupillage', intake: 'Rolling',
      areas: ['Corporate'],
      stage: ['final', 'graduated', 'awaiting'],
      wants: ['areaMatch', 'internship'],
      note: 'This is the link-out format: the firm keeps its own listing live on its own site, and this card just points to it, so nothing here goes stale.' }
  ]
};

/* What each want means, and where on Lawgistics a student closes that gap.
   A gap with nothing behind it is just a person being told they are not good
   enough, which is the failure mode this whole page exists to avoid. */
var LG_JOB_WANTS = {
  areaMatch:     { label: 'Interest in this area of law',
                   fix: 'Say which areas you want in your profile above.', href: '' },
  mooting:       { label: 'Mooting or advocacy experience',
                   fix: 'Court Updates shows you how arguments actually run.', href: 'court-updates.html' },
  internship:    { label: 'A previous internship or attachment',
                   fix: 'Internships on this board count. Start with a shorter one.', href: 'jobs.html' },
  drafting:      { label: 'Drafting experience',
                   fix: 'Work through the templates to see how clauses are built.', href: 'documents.html' },
  bm:            { label: 'Drafting or reading in Bahasa Malaysia',
                   fix: 'Judgments are bilingual. Read the Bahasa Malaysia ones.', href: 'court-updates.html' },
  mandarin:      { label: 'Mandarin, for client work',
                   fix: 'Worth noting on your profile if you have it.', href: '' },
  courtExposure: { label: 'Time spent in court',
                   fix: 'Follow a matter through Court Updates and sit in on a hearing.', href: 'court-updates.html' },
  publication:   { label: 'Something published or written up',
                   fix: 'A short case note is enough. The daily quiz is a start.', href: 'quiz.html' }
};

/* Training programmes that close a specific gap.

   Two rules are enforced in jobs.js rather than left to good intentions:
   a programme never replaces the free way to close a gap, it only appears
   alongside it, and any programme run by a firm that is commercially
   connected to Lawgistics must carry that connection in `disclosure`. A
   score that quietly routes every gap to something paid stops being a score
   and becomes an advert, and students work that out quickly. */
var LG_PROGRAMMES = [
  { id: 'tp-litigation', example: true,
    name: 'Litigation training programme',
    firm: 'Thomas Philip, Advocates & Solicitors',
    closes: ['mooting', 'courtExposure', 'drafting'],
    href: 'litigation-programme.html',
    disclosure: 'Run by Thomas Philip, who also review the templates on this site.',
    note: 'Placeholder. Confirm the name, dates, cost and Bar Council position before this goes live.' }
];
