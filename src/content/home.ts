import type { Status } from "@/components/status-tag";

/**
 * The words on the home page.
 *
 * The positioning is the owner's own: Lawgistics is building the infrastructure for the next generation of
 * independent lawyers in Malaysia, through technology, operational systems, training and business support.
 *
 * Every line here is held to the same rules as the rest of src/content: nothing is claimed that is not true
 * today, each service carries its real status, Lawgistics OS is never presented as available, and no price,
 * client, statistic or guarantee appears. The fragments in the "problem" section are an illustration of a
 * pattern to be checked in each practice, and the page says so.
 */

export const hero = {
  kicker: "Infrastructure for independent lawyers in Malaysia",
  headline: "The future of independent legal practice.",
  subhead: ["Build your practice.", "Run it better.", "Stay independent."],
  /** The last clause is Lawgistics' own line from lawgistics.my/for-lawyers. */
  body: "We build the systems, tools and training underneath an independent practice, so the only thing you have to be good at is the law.",
  secondary: { label: "See what you can buy today", href: "#pilot" },
} as const;

export interface PracticeStage {
  id: string;
  name: string;
  /** What happens at this point in any practice. */
  happens: string;
  /** What Lawgistics offers there today, and its true status. */
  today: { offer: string; detail: string; status: Status; label: string; href?: string };
  /** What Lawgistics OS does there. Never "now": the software is not available to firms. */
  os: { detail: string; status: Exclude<Status, "now">; label: string };
}

/** How a practice runs, end to end, and where Lawgistics sits at each point. */
export const practiceStages: readonly PracticeStage[] = [
  {
    id: "enquiry",
    name: "Enquiry",
    happens: "A prospective client makes contact.",
    today: {
      offer: "Practice Operations Pilot",
      detail: "One register, one conflict check, one way of opening a file.",
      status: "now",
      label: "Available today",
      href: "/pilot",
    },
    os: { detail: "Enquiry capture, conflict search and the principal's decision.", status: "testing", label: "Built, in testing" },
  },
  {
    id: "matter",
    name: "Matter",
    happens: "The file is opened and the work is organised.",
    today: {
      offer: "Practice Operations Pilot",
      detail: "Folder structure, naming convention, file-opening checklist, first tasks.",
      status: "now",
      label: "Available today",
      href: "/pilot",
    },
    os: { detail: "A matter workspace with documents, tasks and deadlines.", status: "testing", label: "Built, in testing" },
  },
  {
    id: "correspondence",
    name: "Correspondence",
    happens: "Letters, emails and documents pile up and have to be found again.",
    today: {
      offer: "Cloak",
      detail: "Takes client-identifying details out of a document, on your own machine.",
      status: "now",
      label: "Available, in beta",
      href: "https://lawgistics.my/cloak",
    },
    os: {
      detail: "Documents with versions and search are built. Filing email from Outlook is still in development.",
      status: "testing",
      label: "Partly built",
    },
  },
  {
    id: "billing",
    name: "Billing",
    happens: "Time is recorded, invoices go out, payment comes in.",
    today: {
      offer: "Practice Operations Pilot",
      detail: "The pilot can take time-to-invoice as its one workflow, if that is where your practice leaks.",
      status: "now",
      label: "Available today",
      href: "/pilot",
    },
    os: { detail: "Time recording and invoicing. Client account money is not supported.", status: "testing", label: "Built, in testing" },
  },
  {
    id: "growth",
    name: "Growth",
    happens: "The practice takes on more without losing its grip.",
    today: {
      offer: "Support and training",
      detail: "Optional monthly support after the pilot. Court Updates. The Litigation Academy, in preview.",
      status: "now",
      label: "Available today",
      href: "/about",
    },
    os: { detail: "Reporting across the practice.", status: "planned", label: "Planned" },
  },
];

export const practiceLegend = { today: "Available today", os: "Lawgistics OS, in development" } as const;

export type FragmentKind = "message" | "email" | "document" | "spreadsheet" | "note" | "call" | "task";

export interface Fragment {
  id: string;
  kind: FragmentKind;
  /** The small label on the object, e.g. the app or file type. */
  label: string;
  text: string;
  /** Which step of the organised workflow this piece ends up belonging to (index into workflowSteps). */
  settles: number;
}

/** The scattered pieces of an enquiry in a practice that runs on memory. Illustrative. */
export const fragments: readonly Fragment[] = [
  { id: "whatsapp", kind: "message", label: "WhatsApp", text: "Can you act for us? Need advice by Friday.", settles: 0 },
  { id: "call", kind: "call", label: "Phone", text: "Missed call, 6.42 pm", settles: 0 },
  { id: "email", kind: "email", label: "Email", text: "Fwd: Fwd: tenancy dispute, urgent", settles: 1 },
  { id: "note", kind: "note", label: "Note", text: "Call back re tenancy. Who took this?", settles: 1 },
  { id: "letter", kind: "document", label: "Word", text: "Engagement letter FINAL v3.docx", settles: 2 },
  { id: "sheet", kind: "spreadsheet", label: "Excel", text: "Matters 2026 (copy).xlsx", settles: 3 },
  { id: "task", kind: "task", label: "To do", text: "Open file??", settles: 4 },
];

export const workflowSteps = ["Enquiry recorded", "Conflict checked", "Engagement sent", "File opened", "First tasks assigned"] as const;

export const problem = {
  kicker: "The problem",
  headline: "Most practices run on memory.",
  body: "An enquiry on one phone. The engagement letter in someone's sent items. The file opened when somebody remembers. Nothing is lost, exactly, and nothing is anywhere you can count on.",
  resolution: "One path. Every enquiry takes it.",
  smallPrint: "An illustration of what we expect to find. The pilot starts by checking what is true of your practice.",
} as const;

export interface ServiceArea {
  id: "starting" | "improving" | "technology" | "training" | "growth";
  name: string;
  status: Status;
  label: string;
  line: string;
  detail: string;
  link?: { label: string; href: string };
}

/** What Lawgistics does, and how far along each part is. Five areas at five different stages of readiness. */
export const serviceAreas: readonly ServiceArea[] = [
  {
    id: "starting",
    name: "Starting an independent practice",
    status: "now",
    label: "Available now",
    line: "Open with the system already in place.",
    detail: "We design your enquiry-to-matter workflow and set it up before your first client.",
    link: { label: "The pilot, for a new practice", href: "/pilot" },
  },
  {
    id: "improving",
    name: "Improving an existing practice",
    status: "now",
    label: "Available now",
    line: "Fix the workflow everything else depends on.",
    detail: "For a firm of up to about 15 people. We review how work comes in, fix one workflow properly, train the team, and check that it held.",
    link: { label: "The pilot, for a firm", href: "/pilot" },
  },
  {
    id: "technology",
    name: "Technology and automation",
    status: "testing",
    label: "In development",
    line: "Lawgistics OS, and Cloak.",
    detail:
      "Lawgistics OS puts enquiries, matters, documents, time and billing in one place. It is built and in testing, and not yet available to firms. Cloak, a desktop redaction tool, is in beta now.",
    link: { label: "Where the software stands", href: "/os" },
  },
  {
    id: "training",
    name: "Training and professional development",
    status: "testing",
    label: "Preview",
    line: "For you, and for your team.",
    detail: "Court Updates are published now. The Litigation Academy is in preview. Every pilot includes training for your own team.",
    link: { label: "What else we run", href: "/about" },
  },
  {
    id: "growth",
    name: "Business growth",
    status: "planned",
    label: "By conversation",
    line: "What comes after the first workflow.",
    detail:
      "After the pilot, optional monthly support: check-ins, new staff, a second workflow. Beyond that we work it out with each practice. It is not a packaged service yet.",
  },
];

export const servicesHeadline = "What we do, and how far along each part is.";

/** The six things a practice keeps from the pilot, placed at the week they arrive. */
export const pilotArtifacts = [
  { week: 1, name: "Map of the current path", form: "One page" },
  { week: 2, name: "Agreed workflow", form: "One page" },
  { week: 2, name: "Enquiry form, register and folder structure", form: "In your accounts" },
  { week: 2, name: "Templates and a written procedure", form: "A few pages" },
  { week: 2, name: "Quick reference", form: "One for each desk" },
  { week: 6, name: "Written review", form: "With your next step" },
] as const;

export const pilotHome = {
  kicker: "What you can buy today",
  facts: ["Six weeks", "One workflow", "A fixed fee, quoted in writing", "Your own Microsoft 365 or Google Workspace"],
  /** Intent, never a promise. The honesty line must always accompany it. */
  meantToChange: ["Every enquiry recorded once, in one place.", "Every file opened the same way.", "A process the team follows without you."],
  honesty: "That is the intent. The four weeks in use are there to test it.",
  isNot: ["Legal advice", "Lawgistics OS", "New software to buy"],
} as const;

/** How the software really handles an enquiry, step by step. Shown as a labelled illustration, never as a screenshot. */
export const osDemo = {
  label: "Illustration of the workflow. Not a screenshot.",
  steps: [
    { title: "Captured", detail: "The enquiry is pasted in exactly as it arrived." },
    { title: "Reviewed", detail: "Names, dates and gaps are picked out for a person to confirm." },
    { title: "Conflict search", detail: "Client and party names are searched across the firm's records." },
    { title: "Decision", detail: "The principal decides, and the reason is recorded." },
    { title: "Matter opened", detail: "It opens with its number, team, folders and first tasks." },
  ],
  /** Obviously sample data, for the illustration only. */
  sample: { client: "Sample client", company: "Example Trading Sdn Bhd", matter: "MAT-0001" },
  plainly: "It has not had an independent security review. No real client data goes into it until it has passed one.",
} as const;

export const essay = {
  kicker: "The independent lawyer",
  headline: "You know how to run a matter. Nobody taught you to run a practice.",
  paragraphs: [
    // Lawgistics' own line from lawgistics.my/independent.
    "Going out on your own means becoming a marketer, an operations manager and an IT department overnight.",
    "The legal work is the part you trained for. The rest is where enquiries go, how a file is opened, when the invoice leaves, and who does it on the days you are in court.",
    "We think more Malaysian lawyers will choose to practise independently, in small firms they own. Our work is the structure underneath: the systems, the tools and the training that let a small practice run like a well-organised one.",
  ],
  closing: "Independent does not have to mean alone.",
  signed: "Lawgistics",
} as const;

export const closing = {
  headline: "Tell us how your practice runs today.",
  body: "A short form, about three minutes. We reply within one business day. If the pilot is not right for you, we will say so.",
} as const;
