/**
 * The Lawgistics Practice Operations Pilot: the one thing this site sells.
 *
 * This file is the single source for the offer. The home page, the offer page, the proposal draft in the
 * pipeline and the sales documents all describe the pilot in these words, so a change here changes all of them.
 *
 * STATUS: PROPOSED. The scope, timings and responsibilities below were drafted for the owner's approval.
 * They are commitments once published, so they sit on the launch checklist until confirmed.
 *
 * No price appears here on purpose: no approved commercial terms exist yet.
 */

/**
 * When the fee reaches the customer, in one string. The hero, the fee section, the FAQ, the "what happens next" route on
 * the enquiry form and the proposal all say it this way, so the timing cannot drift between them. The sequence it
 * describes is the one the site already shows: a reply, a first call, then a written proposal.
 */
const feeTiming = "in writing after the first conversation";

export const pilot = {
  name: "Practice Operations Pilot",
  fullName: "Lawgistics Practice Operations Pilot",

  /** The operational problem the pilot addresses, in one sentence. */
  problem:
    "Enquiries reach a small practice by WhatsApp, email, phone and referral, and whether each one is recorded, conflict-checked, engaged and opened as a file can depend on who remembers.",

  /**
   * What the pilot aims for, in one sentence. It is an intent, never a promise: the four weeks in use are there to
   * test it. src/lib/drafts.ts lower-cases the first letter to set it inside a sentence of the proposal.
   */
  outcome:
    "The aim is one dependable way of turning an enquiry into an open matter, set up in the Microsoft 365 or Google Workspace account you already use and followed by your team without us.",

  duration: "About six weeks",
  durationDetail: "Two weeks to review and set up, four weeks in use",
  feeBasis: `A fixed fee, quoted ${feeTiming}`,
  tools: "The Microsoft 365 or Google Workspace account you already use",
  defaultWorkflow: "first enquiry to open matter",
} as const;

/** Who the pilot is for. */
export const customers = [
  {
    id: "setting-up",
    label: "Lawyers about to open their own practice",
    detail: "You are leaving a firm in the next six months and want intake and file opening settled before the first client arrives.",
  },
  {
    id: "small-firm",
    label: "Owners of small firms",
    detail: "You run a firm of up to about 15 people on email, WhatsApp, Word and shared folders, and the way work comes in has never been written down.",
  },
] as const;

/**
 * What a working week can look like without a system. These are hypotheses to test in each review and in
 * customer interviews, which is why the site introduces them as patterns to check, never as findings.
 */
export const patterns = [
  {
    lead: "Enquiries arrive everywhere.",
    body: "WhatsApp, a personal inbox, a call taken in the car, a referral over lunch. Each is recorded somewhere different, or only in someone's head.",
  },
  {
    lead: "Opening a file depends on memory.",
    body: "The conflict check, the engagement letter and the new folder happen when someone remembers them, in whatever order suits that day.",
  },
  {
    lead: "A matter lives in several places.",
    body: "Part in an inbox, part on a shared drive, part on a phone. Finding the current position means asking whoever touched it last.",
  },
  {
    lead: "Lawyers do the administration.",
    body: "There is nobody to hand it to, or no written way of doing it that would let you hand it over.",
  },
  {
    lead: "Each tool fixed one thing.",
    body: "A form here, a spreadsheet there, a practice system nobody finished setting up. None of them is connected to the others.",
  },
] as const;

export interface Deliverable {
  id: string;
  /** Short form, used in lists and in the proposal. */
  title: string;
  /** What we do. */
  work: string;
  /** What the customer is left holding. */
  keep: string;
}

export const deliverables: readonly Deliverable[] = [
  {
    id: "review",
    title: "A review of how enquiries become matters today",
    work: "A 90-minute working session with the principal, then we trace up to ten recent enquiries you choose from first contact to open file. If you are not open yet, we work through how you intend to run it.",
    keep: "A one-page written map of the current path, with the points where enquiries stall or steps are skipped.",
  },
  {
    id: "workflow",
    title: "One agreed workflow",
    work: "We design the path from first enquiry to open matter with you: capture, conflict check, engagement, file opening and first tasks. Every step gets an owner, a trigger and a record.",
    keep: "A workflow you have signed off, on a single page your whole team can read.",
  },
  {
    id: "tools",
    title: "Tools set up in your own accounts",
    work: "We build an enquiry form, an enquiry register and a matter folder structure with a naming convention, inside the Microsoft 365 or Google Workspace account you already use.",
    keep: "Working tools that you own and control. Nothing sits in an account of ours.",
  },
  {
    id: "templates",
    title: "Templates and a written procedure",
    work: "We write the enquiry record, a conflict-check log, a file-opening checklist and an engagement checklist. The engagement terms themselves stay yours.",
    keep: "The templates, and a procedure of a few pages that a new member of staff could follow on their first day.",
  },
  {
    id: "training",
    title: "Training for your team",
    work: "One live session of up to 90 minutes for everyone who handles an enquiry, using your own workflow and tools.",
    keep: "A one-page quick reference for each desk.",
  },
  {
    id: "run",
    title: "Four weeks in use, then a review",
    work: "Every new enquiry goes through the new process for four weeks. We meet for 30 minutes each week to fix what is not working.",
    keep: "A written review: what was recorded, where steps were skipped, what we changed and what to do next.",
  },
];

export interface Phase {
  /** A real point in the six weeks, never a decorative number. */
  when: string;
  title: string;
  detail: string;
}

export const timeline: readonly Phase[] = [
  {
    when: "Week 1",
    title: "Review",
    detail: "The working session with the principal, and the trace of recent enquiries. You receive the map of the current path.",
  },
  {
    when: "Weeks 1 to 2",
    title: "Design and set up",
    detail: "We agree the workflow with you, build the form, register and folders in your accounts, and write the templates and procedure.",
  },
  {
    when: "End of week 2",
    title: "Train and go live",
    detail: "The team session. From the next working day, every new enquiry follows the new process.",
  },
  {
    when: "Weeks 3 to 6",
    title: "In use",
    detail: "Four weeks of real enquiries, with a 30-minute check-in each week to adjust what is not working.",
  },
  {
    when: "End of week 6",
    title: "Review and next step",
    detail: "The written review, a closing conversation, and your decision about what happens next.",
  },
];

export const timelineNote =
  "Timings are indicative. They depend on how quickly we can meet and on access to your accounts being arranged in the first week.";

/** What the customer has to bring. Stated plainly so nobody is surprised in week two. */
export const responsibilities = [
  "One decision-maker, the principal or a partner, for the opening session and about an hour a week after that.",
  "Someone with administrator access to your Microsoft 365 or Google Workspace account during set-up. We work in your account and you stay in control of who has access.",
  "Up to ten recent enquiries for us to trace. You choose them, and you may remove client names and details first.",
  "Everyone who handles an enquiry attends the training session.",
  "For the four weeks in use, every new enquiry goes through the new process, including the inconvenient ones.",
  "You remain responsible for your professional duties: conflict decisions, engagement terms, client confidentiality and what you are permitted to show us.",
] as const;

export const inScope = [
  "One practice, at one office or working as one team",
  "One workflow, by default first enquiry to open matter",
  "Set-up inside the Microsoft 365 or Google Workspace account you already use",
  "The templates, procedure, training and review described above",
] as const;

export const outOfScope = [
  "Legal advice, or advice on the Legal Profession Act, Bar Council rules or the PDPA",
  "Drafting or reviewing your engagement terms, fee agreements or other legal documents",
  "Migrating, renaming or reorganising historic files",
  "Bookkeeping, client account handling, tax or e-invoicing set-up",
  "Choosing, buying or installing a practice management system",
  "Access to Lawgistics OS, which is not yet available to firms",
  "Software subscriptions, which remain yours to hold and pay for",
  "Marketing, branding or a website",
] as const;

/** Honest fit, both ways. */
export const goodFit = [
  "You are opening your own practice within six months, or you own a firm of up to about 15 people.",
  "You can name a recent enquiry that was lost, answered late or opened without a step you would normally take.",
  "The practice runs on email, WhatsApp, Word and shared folders, with or without a practice system on top.",
  "You already use a Microsoft 365 or Google Workspace account.",
  "The principal or a partner can give this about an hour a week for six weeks.",
] as const;

export const notYet = [
  "You want a practice management system chosen and installed. That is a different job from this one.",
  "The priority is historic files: migrating, renaming or archiving them.",
  "Nobody with authority to change how the firm works can attend the sessions.",
  "You are looking for legal, tax or accounting advice. We do not give it.",
] as const;

/**
 * For a lawyer who has not opened yet, or whose firm does not run on Microsoft 365 or Google Workspace. It promises
 * only an answer. What such a practice should have in place, and when, is a question for the owner (launch item
 * "new-practice-accounts" in src/content/launch.ts); until it is answered this sentence is all the pages say.
 * Used under "Not the right time" and in the FAQ "We are not open yet".
 */
export const whereYouAre = "Tell us on the form where you are, and we will say whether the pilot fits at this stage.";

/** What happens when the six weeks end. Two clear next steps, chosen by the customer. */
export const afterwards = [
  {
    title: "Run it yourselves",
    detail: "Everything is in your accounts and written down.",
  },
  {
    title: "Add monthly support",
    detail: "Optional monthly support for check-ins, adjustments, inducting new staff and taking on a second workflow. Quoted separately.",
  },
] as const;

export const feeStatement = {
  basis: `The fee is fixed and quoted ${feeTiming}.`,
  /** Already Lawgistics' published position at lawgistics.my/for-lawyers and /terms. */
  noShare: "Lawgistics does not share in, or take a commission on, any lawyer's professional fees.",
  whyNoPrice: "We do not publish a price yet.",
} as const;

export interface Faq {
  question: string;
  answer: readonly string[];
}

export const faqs: readonly Faq[] = [
  {
    question: "What does it cost?",
    answer: [feeStatement.basis, feeStatement.whyNoPrice, feeStatement.noShare],
  },
  {
    question: "Do we need to buy new software?",
    answer: [
      "No, as long as you already have a Microsoft 365 or Google Workspace account. Everything is set up in the account you already use.",
      "If the review suggests you would be better served by something else, we will say so and explain why. The decision, and any subscription, stays with you.",
    ],
  },
  {
    question: "Will you see our client information?",
    answer: [
      "We work on your process. To see how enquiries have moved, we look at a small sample that you choose, and you may remove names and details before we see it.",
      "We agree confidentiality terms with you in writing before the review starts. You remain responsible for your own professional obligations, including deciding what you are permitted to show us.",
    ],
  },
  {
    question: "Is this legal advice, or a compliance review?",
    answer: [
      "No. Lawgistics is not a law firm. We do not advise on the Legal Profession Act, Bar Council rules, the PDPA or how they apply to you.",
      "Where the workflow touches a professional duty, such as a conflict check, you decide the rule and we build the process around your decision.",
    ],
  },
  {
    question: "Does the Practice Operations Pilot include Lawgistics OS?",
    answer: ["No. Lawgistics OS is in development and is not yet available to firms, so the pilot does not depend on it."],
  },
  {
    question: "We are not open yet. Can we still do this?",
    answer: [
      "Yes. We design the workflow with you in place of reviewing an existing one, and set it up before your first client. The four weeks in use begin when you open. Set-up takes two weeks, so the total is longer than six weeks if you open later.",
      whereYouAre,
    ],
  },
  {
    question: "How much of our time will it take?",
    answer: [
      "A 90-minute session at the start, about an hour a week from the principal or a partner, and one training session of up to 90 minutes for the team.",
    ],
  },
  {
    question: "Can the pilot cover a different workflow?",
    answer: [
      "Yes, if it is a single workflow with a clear start and end: closing and archiving a file, for example, or getting time recorded so it can be billed. We agree which one before any work starts.",
    ],
  },
  {
    question: "How are the sessions held?",
    answer: ["By video call unless we agree otherwise. Set-up is done remotely in your accounts, with your administrator present or on hand."],
  },
  {
    question: "What happens when the six weeks end?",
    answer: [
      "You choose. Keep running the process yourselves or add optional monthly support. Whatever you choose, everything we set up stays in your accounts.",
    ],
  },
];
