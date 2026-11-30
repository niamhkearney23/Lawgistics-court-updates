import { afterwards, customers, deliverables, faqs, outOfScope, pilot, responsibilities, timelineNote, whereYouAre } from "./pilot";
import { otherServices } from "./proof";
import type { Status } from "@/components/status-tag";

/**
 * The page for a lawyer who is about to open their own practice (/start), and how Lawgistics can help them.
 *
 * It introduces nothing that the offer page does not already say. Every statement about what we do is quoted from, or
 * pulled out of, pilot.ts and proof.ts, so a change to the offer changes this page too, and tests/content.test.ts
 * fails if a "what you keep" line stops matching the deliverable it describes. What is new here is only the framing:
 * the five decisions a new practice has to make, and where each is answered.
 *
 * It says nothing about registering a firm, practising certificates, trust accounts or Bar Council rules. Those are not
 * ours to describe, and the pilot excludes them (see "Where the pilot stops").
 */

const newPractice = customers.find((customer) => customer.id === "setting-up");
if (!newPractice) throw new Error("pilot.ts has no customer called setting-up");

export const start = {
  name: "Starting your own practice",
  /** The label above the headline. */
  kicker: "For lawyers about to open their own practice",
  /** The Practice Operations Pilot is the one thing that is available for this; the chip says so. */
  status: "now" as Status,
  lede: "The first client tests everything around the law: how their enquiry is recorded, checked for conflicts, engaged and opened as a file. We work that path out with you, and set it up before they arrive.",
  /** Who this is for, from the offer's own description of the customer, said about them and not to them. */
  forYou: newPractice.detail.replace(/^You are /, "This is for lawyers who are "),
  /** Under the enquiry button. The offer's own sentence for someone who is not open yet. */
  hint: whereYouAre,
  more: { label: "What the pilot covers", href: "/pilot" },
  glance: [
    { term: "Takes", value: pilot.duration, detail: pilot.durationDetail },
    { term: "Fee basis", value: pilot.feeBasis },
    { term: "Runs in", value: "Your own Microsoft 365 or Google Workspace account" },
  ],
} as const;

export interface PathStep {
  id: string;
  /** What the step is, as a short imperative. */
  step: string;
  /** What the lawyer has to settle. A question, never a claim. */
  question: string;
  /** What the pilot leaves them holding for this step. */
  keep: string;
  /**
   * Phrases that must appear word for word in pilot.ts (the deliverables or the responsibilities), so that "what you keep"
   * can never promise something the offer does not. tests/content.test.ts checks every one.
   */
  quotes: readonly string[];
}

export const pathHeading = "Five decisions before the first client.";

export const pathIntro =
  "Each step is a question to settle once and write down. The pilot settles them with you for one workflow, from first enquiry to open matter, and builds the answers in your own account.";

export const pathSteps: readonly PathStep[] = [
  {
    id: "capture",
    step: "Capture the enquiry",
    question: "Where is an enquiry recorded when it comes in by WhatsApp, by a call taken in the car, or by a referral over lunch?",
    keep: "An enquiry form and an enquiry register, in your own account.",
    quotes: ["an enquiry form, an enquiry register"],
  },
  {
    id: "conflicts",
    step: "Check for conflicts",
    question: "Who checks, against what, and where is the result recorded?",
    keep: "A conflict-check log, and a step in the workflow that says when it happens. The decision stays yours.",
    quotes: ["a conflict-check log", "an owner, a trigger and a record", "conflict decisions"],
  },
  {
    id: "engage",
    step: "Engage the client",
    question: "What has to be in place before work starts, and who sends it?",
    keep: "An engagement checklist. The engagement terms themselves stay yours.",
    quotes: ["an engagement checklist", "The engagement terms themselves stay yours"],
  },
  {
    id: "open",
    step: "Open the file",
    question: "What is the file called, where does it live, and what is done first?",
    keep: "A matter folder structure with a naming convention, and a file-opening checklist.",
    quotes: ["a matter folder structure with a naming convention", "a file-opening checklist"],
  },
  {
    id: "write",
    step: "Write it down for the next person",
    question: "Could a new member of staff follow this on their first day?",
    keep: "A procedure of a few pages, and a one-page quick reference for each desk.",
    quotes: ["a new member of staff could follow on their first day", "A one-page quick reference for each desk"],
  },
];

/** The text every `quotes` phrase is looked up in: the deliverables and the customer's responsibilities. */
export const pilotWords = [...deliverables.flatMap((item) => [item.title, item.work, item.keep]), ...responsibilities].join("\n").toLowerCase();

export const opening = {
  heading: "Set up before you open. In use once you do.",
  door: "You open",
  before: {
    label: "Before you open",
    length: "Two weeks",
    lines: [
      "We work through how you intend to run the practice, in place of reviewing one that exists.",
      "We agree the workflow with you, build the form, register and folders in your accounts, and write the templates and procedure.",
      "One live session of up to 90 minutes for everyone who handles an enquiry.",
    ],
  },
  after: {
    label: "Once you open",
    length: "Four weeks",
    lines: [
      "Every new enquiry goes through the new process. We meet for 30 minutes each week to fix what is not working.",
      "At the end, a written review: what was recorded, where steps were skipped, what we changed and what to do next.",
    ],
  },
  /** The offer's own answer for a lawyer who is not open yet, and its own caution about timings. */
  note: "The four weeks in use begin when you open. Set-up takes two weeks, so the total is longer than six weeks if you open later.",
  timings: timelineNote,
} as const;

const ownDuties = responsibilities.find((line) => line.startsWith("You remain responsible"));
if (!ownDuties) throw new Error("pilot.ts has no responsibility that begins 'You remain responsible'");

export const stops = {
  heading: "Where the pilot stops.",
  /** What stays the lawyer's, from the offer's own list of what the customer provides. */
  yours: ownDuties,
  lead: "The pilot does not cover:",
  /** The offer's own exclusions, less the one about historic files, which a practice that has not opened does not have. */
  items: outOfScope.filter((line) => !line.startsWith("Migrating")),
  note: "Lawgistics is not a law firm and does not give legal advice.",
} as const;

export interface AlongsideRow {
  name: string;
  detail: string;
  status: Status;
  label: string;
  href?: string;
  external?: boolean;
}

function product(name: string): AlongsideRow {
  const found = otherServices.find((service) => service.name === name);
  if (!found) throw new Error(`proof.ts has no product called ${name}`);
  return { name: found.name, detail: found.detail, status: found.status, label: found.label, href: found.href, external: true };
}

const support = afterwards.find((item) => item.title === "Add monthly support");
if (!support) throw new Error("pilot.ts has no afterwards item called 'Add monthly support'");

const osAnswer = faqs.find((item) => item.question === "Does the Practice Operations Pilot include Lawgistics OS?");
if (!osAnswer) throw new Error("pilot.ts has no FAQ about Lawgistics OS");

export const alongside = {
  heading: "Alongside the pilot, and how far along each part is.",
  groups: [
    {
      id: "now",
      status: "now" as Status,
      label: "Available today",
      rows: [product("Court Updates"), product("Cloak")],
    },
    {
      id: "testing",
      status: "testing" as Status,
      label: "In preview or in development",
      rows: [
        product("Litigation Academy"),
        {
          name: "Lawgistics OS",
          /** The offer's own answer, without the "No." that answered the question it was written under. */
          detail: (osAnswer.answer[0] ?? "").replace(/^No\.\s*/, ""),
          status: "testing" as Status,
          label: "In development",
          href: "/os",
        },
      ],
    },
    {
      id: "planned",
      status: "planned" as Status,
      label: "By conversation",
      rows: [{ name: "Monthly support", detail: support.detail, status: "planned" as Status, label: "By conversation" }],
    },
  ],
} as const;

/** The questions a lawyer who has not opened yet asks first, taken from the offer's own FAQ, in this order. */
export const faqQuestions = [
  "What does it cost?",
  "We are not open yet. Can we still do this?",
  "Do we need to buy new software?",
  "Will you see our client information?",
  "Is this legal advice, or a compliance review?",
] as const;

export const faqHeading = "What lawyers ask before they open";

export const metaDescription =
  "For lawyers about to open their own practice: the five decisions between a first enquiry and an open matter, what the Practice Operations Pilot sets up before your first client, and where it stops.";
