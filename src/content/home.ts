import type { Status } from "@/components/status-tag";
import { cloakCaveat, courtUpdatesCaveat, otherServices } from "@/content/proof";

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
 *
 * Two tools carry a safety caveat wherever they are named at any length: Cloak (it will miss things) and Court
 * Updates (AI-drafted, pending lawyer verification). The sentences are written once in src/content/proof.ts and
 * built into the strings below, so the home page and About cannot drift apart. tests/content.test.ts checks it.
 */

export const hero = {
  /** Matches the page title and the share image, so a firm of nine reads itself into the first screen. */
  kicker: "Infrastructure for independent lawyers and small firms in Malaysia",
  headline: "The future of independent legal practice.",
  /** The same sentence, broken where the display type breaks it. Joined with spaces it must equal `headline`. */
  headlineLines: ["The future of", "independent", "legal practice."],
  subhead: ["Build your practice.", "Run it better.", "Stay independent."],
  /** The last clause is Lawgistics' own line from lawgistics.my/for-lawyers. */
  body: "We build the systems, tools and training underneath an independent practice, so the only thing you have to be good at is the law.",
  secondary: { label: "See what you can buy today", href: "#pilot" },
} as const;

export interface PracticeStage {
  id: "enquiry" | "matter" | "correspondence" | "billing" | "growth";
  name: string;
  /** What happens at this point in any practice. */
  happens: string;
  /** What Lawgistics offers there today, and its true status. `short` is the few words printed under the room. */
  today: { offer: string; short: string; detail: string; status: Status; label: string; link?: { label: string; href: string } };
  /** What Lawgistics OS does there. Never "now": the software is not available to firms. */
  os: { short: string; detail: string; status: Exclude<Status, "now">; label: string };
}

/** The drawing's own heading and prompt. */
export const planCopy = {
  title: "How a practice runs",
  hint: "Choose a room",
  today: "Today",
  os: "Lawgistics OS",
  /**
   * One line under the key. Cloak sits on the solid "available today" line, so the caveat travels with it before anyone
   * has chosen the Correspondence room. It repeats the first half of cloakCaveat and no more.
   */
  betaNote: "Cloak is in beta and will miss things.",
} as const;

/** How a practice runs, end to end, and where Lawgistics sits at each point. */
export const practiceStages: readonly PracticeStage[] = [
  {
    id: "enquiry",
    name: "Enquiry",
    happens: "A prospective client makes contact.",
    today: {
      offer: "Practice Operations Pilot",
      short: "Pilot",
      detail: "One register, one conflict-check log, one way of opening a file.",
      status: "now",
      label: "Available today",
      link: { label: "The pilot", href: "/pilot" },
    },
    os: {
      short: "OS: in testing",
      detail: "Enquiry capture, conflict search and the principal's decision.",
      status: "testing",
      label: "Built, in testing",
    },
  },
  {
    id: "matter",
    name: "Matter",
    happens: "The file is opened and the work is organised.",
    today: {
      offer: "Practice Operations Pilot",
      short: "Pilot",
      detail: "Folder structure, naming convention, file-opening checklist, first tasks.",
      status: "now",
      label: "Available today",
      link: { label: "The pilot", href: "/pilot" },
    },
    os: {
      short: "OS: in testing",
      detail: "A matter workspace with documents, tasks and deadlines.",
      status: "testing",
      label: "Built, in testing",
    },
  },
  {
    id: "correspondence",
    name: "Correspondence",
    happens: "Letters, emails and documents pile up and have to be found again.",
    today: {
      offer: "Cloak",
      short: "Cloak, in beta",
      detail: `Takes client-identifying details out of a document, on your own machine. ${cloakCaveat}`,
      status: "now",
      label: "Available, in beta",
      link: { label: "About Cloak, on lawgistics.my", href: "https://lawgistics.my/cloak" },
    },
    os: {
      short: "OS: part built",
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
      short: "Pilot option",
      detail: "If that is where your practice leaks, the pilot can take getting time recorded so it can be billed as its one workflow.",
      status: "now",
      label: "Available today",
      link: { label: "The pilot", href: "/pilot" },
    },
    os: {
      short: "OS: in testing",
      detail: "Time recording and invoicing. Client account money is not supported.",
      status: "testing",
      label: "Built, in testing",
    },
  },
  {
    id: "growth",
    name: "Growth",
    happens: "The practice takes on more without losing its grip.",
    // Only the pilot is bought today, so this room is drawn and labelled "by conversation", not "available today".
    // Court Updates and the Litigation Academy are not here: each keeps one status, in the services section and on About.
    today: {
      offer: "Monthly support",
      short: "On request",
      detail: "Optional, after the pilot: check-ins, new staff, a second workflow. It is not a packaged service yet.",
      status: "planned",
      label: "By conversation",
      link: { label: "What happens after the pilot", href: "/pilot" },
    },
    // Nothing in src/content/os.ts is planned for this point in a practice, so the room says so rather than invent a roadmap.
    os: { short: "OS: not yet", detail: "Nothing is built or planned here yet.", status: "planned", label: "Not started" },
  },
];

/** The key to the plan: solid is available today, dashed is Lawgistics OS, dotted is by conversation. */
export const practiceLegend = { today: "Available today", os: "Lawgistics OS, in development", byConversation: "By conversation" } as const;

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
  // A practice "can" run on memory: there is no count of practices behind a "most", so none is claimed.
  headline: "A practice can run on memory.",
  headlineLines: ["A practice can", "run on memory."],
  body: "An enquiry on one phone. The engagement letter in someone's sent items. The file opened when somebody remembers. Nothing is lost, exactly, and nothing is anywhere you can count on.",
  resolution: "One path. Every enquiry takes it.",
  /** The first part is set in the accent: it is the route. */
  resolutionParts: ["One path.", "Every enquiry takes it."],
  smallPrint: "An illustration of what we expect to find. The pilot starts by checking what is true of your practice.",
} as const;

/** One status chip: a status and the words on it. */
export interface ServiceChip {
  status: Status;
  label: string;
}

export interface ServiceArea {
  id: "starting" | "improving" | "technology" | "training" | "growth";
  name: string;
  /** The area's own status. It decides the tier (only "now" sits with what can be bought) and the rule above the row. */
  status: Status;
  label: string;
  /**
   * More chips, for an area whose parts stand at different stages. Each names the product it is about, so Court Updates,
   * the Litigation Academy, Cloak and Lawgistics OS each carry their own true status next to the others.
   */
  also?: readonly ServiceChip[];
  line: string;
  detail: string;
  link?: { label: string; href: string };
}

/** A chip for one of the products Lawgistics runs, in the words and status its About entry already carries (src/content/proof.ts). */
function productChip(name: string): ServiceChip {
  const product = otherServices.find((service) => service.name === name);
  if (!product) throw new Error(`proof.ts has no product called ${name}`);
  return { status: product.status, label: `${product.name}: ${product.label}` };
}

/** What Lawgistics does, and how far along each part is. Five areas at five different stages of readiness. */
export const serviceAreas: readonly ServiceArea[] = [
  {
    id: "starting",
    name: "Starting an independent practice",
    status: "now",
    label: "Available today",
    line: "Open with your first workflow already in place.",
    detail: "We design your enquiry-to-matter workflow and set it up before your first client. It covers that workflow and nothing else about opening a firm.",
    link: { label: "The pilot, for a new practice", href: "/pilot" },
  },
  {
    id: "improving",
    name: "Improving an existing practice",
    status: "now",
    label: "Available today",
    line: "One workflow, set up properly.",
    detail: "For a firm of up to about 15 people. We review how work comes in, set up one workflow, train the team, and check how it went.",
    link: { label: "The pilot, for a firm", href: "/pilot" },
  },
  {
    id: "technology",
    name: "Technology and automation",
    status: "testing",
    label: "Lawgistics OS: In development",
    also: [productChip("Cloak")],
    line: "Lawgistics OS, and Cloak.",
    detail:
      `Lawgistics OS puts enquiries, matters, documents, time and billing in one place. It is built and in testing, and not yet available to firms. Cloak, a desktop redaction tool, is in beta now. ${cloakCaveat}`,
    link: { label: "Where the software stands", href: "/os" },
  },
  {
    id: "training",
    name: "Training and professional development",
    status: "testing",
    label: productChip("Litigation Academy").label,
    also: [productChip("Court Updates")],
    line: "For you, and for your team.",
    detail: `Court Updates are published now. They are ${courtUpdatesCaveat} The Litigation Academy is in preview. Every pilot includes training for your own team.`,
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

/**
 * The words drawn into the five service drawings. Each drawing carries meaning: solid linework is available
 * now, dashed is in development, dotted is by conversation, and the accent is the live route.
 */
export const serviceDrawings = {
  starting: {
    alt: "Plan of an empty room. One route runs in from outside through the door, from a first client who has not yet arrived to an enquiry and then a matter. The route is set out before anything else is in the room.",
    client: "First client",
    enquiry: "Enquiry",
    matter: "Matter",
    dimension: "In place before the first client",
  },
  improving: {
    alt: "Plan of a working office with fifteen desks. A tangled dotted path wanders between them. One straight route is drawn through, with four stops: review, fix, train, check.",
    stops: ["Review", "Fix", "Train", "Check"],
  },
  technology: {
    alt: `Two drawings. First, five layers drawn in dashed outline and stacked into one: enquiries, matters, documents, time and billing, labelled Lawgistics OS, in testing. Second, drawn solid, a page with lines blacked out, labelled Cloak, in beta. ${cloakCaveat}`,
    layers: ["Enquiries", "Matters", "Documents", "Time", "Billing"],
    os: "Lawgistics OS, in testing",
    cloak: "Cloak, in beta",
  },
  training: {
    alt: "Seating plan of a lecture room with three arcs of seats facing a lectern. The back arc, drawn solid: Court Updates, published now, AI-drafted and pending lawyer verification. The middle arc, drawn dashed: the Litigation Academy, in preview. A few seats at the front: your own team, in every pilot.",
    courtUpdates: "Court Updates",
    academy: "Academy, in preview",
    team: "Your own team",
  },
  growth: {
    alt: "A route drawn solid for the end of the pilot, then branching into four dotted routes that end in open circles: check-ins, new staff, a second workflow, and a branch still to be agreed with each practice.",
    start: "End of the pilot",
    branches: ["Check-ins", "New staff", "A second workflow", "To be agreed"],
  },
} as const;

/**
 * The six things a practice keeps from the pilot, placed at the week they arrive. Each row's `id` is the id of the
 * deliverable in pilot.ts it describes, in the same order; tests/content.test.ts fails if the two lists drift apart.
 */
export const pilotArtifacts = [
  { id: "review", week: 1, name: "Map of the current path", form: "One page" },
  { id: "workflow", week: 2, name: "Agreed workflow", form: "One page" },
  { id: "tools", week: 2, name: "Enquiry form, register and folder structure", form: "In your accounts" },
  { id: "templates", week: 2, name: "Templates and a written procedure", form: "A few pages" },
  { id: "training", week: 2, name: "Quick reference", form: "One for each desk" },
  { id: "run", week: 6, name: "Written review", form: "With your next step" },
] as const;

export const pilotHome = {
  kicker: "What you can buy today",
  title: "The Practice Operations Pilot",
  titleLines: ["The Practice", "Operations Pilot"],
  statusLabel: "Available today",
  /** The four facts share one treatment. The first is the pilot's own duration (pilot.duration), hedged the same way. */
  facts: ["About six weeks.", "One workflow.", "A fixed fee, quoted in writing.", "Runs in the Microsoft 365 or Google Workspace account you already use."],
  journeyKey: "What you keep, placed at the week it arrives",
  checkIn: "Check-in",
  meantToChangeHeading: "What it is meant to change",
  /** Intent, never a promise. The honesty line must always accompany it. */
  meantToChange: ["Every enquiry recorded once, in one place.", "Every file opened the same way.", "A process the team follows without you."],
  honesty: "That is the intent. The four weeks in use are there to test it.",
  isNotHeading: "What it is not",
  isNot: ["Legal advice.", "Lawgistics OS.", "New software to buy."],
  more: { label: "Read the full scope", href: "/pilot" },
} as const;

/** How the software really handles an enquiry, step by step. Shown as a labelled illustration, never as a screenshot. */
export const osDemo = {
  label: "Illustration of the workflow. Not a screenshot.",
  sampleNote: "Sample data throughout",
  replay: "Replay the illustration",
  kicker: "In development",
  lanes: { person: "A person", software: "The software" },
  steps: [
    { id: "captured", lane: "person", title: "Captured", detail: "The enquiry is pasted in exactly as it arrived." },
    { id: "reviewed", lane: "software", title: "Reviewed", detail: "Names, dates and gaps are picked out for a person to confirm." },
    { id: "conflict", lane: "software", title: "Conflict search", detail: "Client and party names are searched across the firm's records." },
    { id: "decision", lane: "person", title: "Decision", detail: "The principal decides, and the reason is recorded." },
    { id: "opened", lane: "software", title: "Matter opened", detail: "It opens with its number, team, folders and first tasks." },
  ],
  /** Obviously sample data, for the illustration only. */
  sample: {
    client: "Sample client",
    company: "Example Trading Sdn Bhd",
    counterparty: "Sample Holdings Sdn Bhd",
    date: "3 March",
    enquiry: "Good morning. We are Example Trading Sdn Bhd. Our landlord, Sample Holdings Sdn Bhd, served a notice on 3 March. Can you act for us?",
    gap: "Reply deadline not given",
    matter: "SAMPLE-0001",
    principal: "Sample principal",
    folders: "Sample client / Tenancy",
    task: "Send engagement letter",
    reason: "Sample reason, recorded with the decision.",
    register: "Searched against a sample register",
  },
  /** The small words on the drawn sheets. */
  words: {
    asReceived: "Sample enquiry, as received",
    toConfirm: "Picked out. To confirm",
    search: "Conflict search",
    decision: "Decision of the principal",
    opened: "Matter opened",
    name: "Name",
    date: "Date",
    gap: "Gap",
    noMatch: "No match",
    accept: "Accept",
    decline: "Decline",
    reason: "Reason",
    team: "Team",
    folders: "Folders",
    tasks: "Tasks",
  },
  plainly: "It has not had an independent security review. No real client data goes into it until it has passed one.",
  standingHeading: "Where it stands",
  plainlyHeading: "Plainly",
  more: { label: "What is built and what is planned", href: "/os" },
} as const;

export const essay = {
  kicker: "The independent lawyer",
  headline: "You know how to run a matter. Nobody taught you to run a practice.",
  /** The same sentences, in two weights: the first heavy, the second light. */
  headlineParts: ["You know how to run a matter.", "Nobody taught you to run a practice."],
  paragraphs: [
    // Lawgistics' own line from lawgistics.my/independent.
    "Going out on your own means becoming a marketer, an operations manager and an IT department overnight.",
    "The legal work is the part you trained for. The rest is where enquiries go, how a file is opened, when the invoice leaves, and who does it on the days you are in court.",
    "We think more Malaysian lawyers will choose to practise independently, in small firms they own. Our work is the structure underneath: the systems, the tools and the training that let a small practice run like a well-organised one.",
  ],
  closing: "Independent does not have to mean alone.",
  closingLines: ["Independent does not", "have to mean alone."],
  signed: "Lawgistics",
} as const;

export const closing = {
  headline: "Tell us how your practice runs today.",
  headlineLines: ["Tell us how", "your practice", "runs today."],
  body: "A short form, about three minutes. If you have not opened yet, tell us how you plan to run it. We reply within one business day. If the pilot is not right for you, we will say so.",
} as const;
