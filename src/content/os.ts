import type { Status } from "@/components/status-tag";

/**
 * What this site says about Lawgistics OS.
 *
 * Every capability below was checked against the Lawgistics OS source code on 29 November 2026. The
 * software has not yet been used by a firm, so nothing here is labelled "available": a capability is
 * either built and in testing on sample data, or planned.
 *
 * Rules for editing this file:
 *  - Do not move anything to "now" until a firm is using it on live work.
 *  - Never describe security in terms of certification, compliance or guarantees. None has been verified.
 *  - Do not name pilot firms or design partners without their written permission.
 */

export const os = {
  name: "Lawgistics OS",
  summary:
    "A practice operations platform for independent lawyers and small firms: enquiries, conflict checks, matters, documents, tasks, time and billing in one place.",
  standing: ["Built, and tested on sample data.", "Not yet used on live client work.", "Not yet available to firms."],
  /**
   * The pilot is sold on its own merits and must never be presented as a route into the software. Keep these two
   * lines free of any "prepares for", "same ground" or "commit" wording, and say "If", never "When", about
   * availability: nothing here promises that the software will be offered.
   */
  relationToPilot: [
    "The pilot does not include the software and does not depend on it.",
    "If the software is made available to firms, this page will say so.",
  ],
} as const;

export interface Capability {
  title: string;
  detail: string;
  status: Status;
  /** Overrides the default label for the status, where a more exact word exists. */
  label?: string;
}

export const built: readonly Capability[] = [
  {
    title: "Capturing and reviewing an enquiry",
    detail:
      "Paste an email, a message or your call notes. The enquiry is kept exactly as it arrived, and the names, dates and gaps the system picks out are shown for a person to confirm or correct.",
    status: "testing",
  },
  {
    title: "A conflict check before anything opens",
    detail:
      "Client and party names are searched across the firm's records. Only the principal can clear a conflict or decline the enquiry, and the reason is recorded.",
    status: "testing",
  },
  {
    title: "Opening the matter",
    detail:
      "Once the conflict decision is made, the matter is opened with its number, team, folders, first tasks and checklist prepared from a playbook the firm can change.",
    status: "testing",
  },
  {
    title: "The whole matter in one place",
    detail: "An overview, timeline, documents, tasks, deadlines, people, time and notes for each matter, with in-app reminders for deadlines.",
    status: "testing",
  },
  {
    title: "Documents",
    detail: "Numbered versions, check-out, search across document text, and a malware scan before any uploaded file can be opened.",
    status: "testing",
  },
  {
    title: "Drafting from the firm's own templates",
    detail:
      "A Word template is filled from the matter's details. Anything the matter cannot supply is marked as needing instructions. No AI is involved.",
    status: "testing",
  },
  {
    title: "Time and billing",
    detail:
      "A timer and time entries, rates, and invoices that are drafted, approved and then issued, with payments and credit notes. Client account money is not supported.",
    status: "testing",
  },
  {
    title: "Access and audit",
    detail:
      "Sign-in through Microsoft 365 with multi-factor authentication, roles for principal, paralegal and secretary, restricted matters, and a record of who did what.",
    status: "testing",
  },
];

export const planned: readonly Capability[] = [
  { title: "Filing emails to a matter from Outlook", detail: "Not switched on.", status: "planned", label: "In development" },
  { title: "Importing from existing folders and drives", detail: "So a firm does not start from an empty system.", status: "planned" },
  { title: "Court bundles and chronologies", detail: "Ordering, paginating, indexing and exporting a bundle from the matter.", status: "planned" },
  { title: "Calendar and hearing dates", detail: "Hearing records and calendar access, including from a phone.", status: "planned" },
  { title: "Client account, service tax and e-invoicing", detail: "The Malaysian billing requirements beyond a basic invoice.", status: "planned" },
  { title: "A client portal", detail: "Nothing is built yet.", status: "planned" },
  {
    title: "AI assistance",
    detail: "Planned last, optional, and switched off until its controls are complete. The core of the software works without it.",
    status: "planned",
  },
];

/**
 * The security fact, in one phrasing. It closes the hero's list of where the software stands, and opens the first of
 * the limits ("What we cannot tell you yet"). The same sentence is the start of `osDemo.plainly` on the home page.
 */
export const securityFact = "It has not had an independent security review.";

/** Said plainly, because a lawyer will ask and the honest answer builds more trust than a vague one. */
export const notYetTrue = [
  `${securityFact} No real client data goes into it until it has passed one.`,
  "It holds no certification of any kind.",
  "It has not been used by a firm on live work. If it is used by a firm on live work, this page will say so.",
] as const;

/**
 * The stations the pilot and the software both pass through, drawn as two separate routes. Kept as its own list so
 * the drawing never has to parse prose.
 */
export const sequence = ["Enquiry", "Conflict check", "Client", "Matter"] as const;

/**
 * Said beside the security features, under "Access and audit", so that list never reads as an assurance. "None of this"
 * has a referent only there, so it is not used anywhere else.
 */
export const securityCaveat = "None of this has had an independent security review.";

export interface Screenshot {
  /** Path under /public. */
  src: string;
  width: number;
  height: number;
  /** Describes only what is on screen. */
  alt: string;
  caption: string;
}

/**
 * Real screenshots of the software running on sample data. Empty until the owner has approved specific
 * images for publication: the software is unreleased, and this repository is public.
 */
export const screenshots: readonly Screenshot[] = [];
