import type { Status } from "@/components/status-tag";

/**
 * Credibility: people, what clients have said, and what else Lawgistics does.
 *
 * Lawgistics' own rule, from lawgistics.my, applies here: "Nothing goes here until a real client says it,
 * with their permission." The same goes for people, credentials and events. Empty lists are honest;
 * the sections that depend on them simply do not render for the public.
 */

export interface Person {
  name: string;
  role: string;
  /** Verified facts only: qualification, years, what they do on a pilot. */
  bio: string;
  /** Path under /public to a real photograph, used with the person's consent. */
  photo?: { src: string; width: number; height: number };
}

/** Who a customer will actually work with on the pilot. Not yet supplied. */
export const people: readonly Person[] = [];

export interface Testimonial {
  quote: string;
  name: string;
  role: string;
  firm: string;
  /** The date written permission to publish was given. A testimonial without one must not be added. */
  permissionOn: string;
}

export const testimonials: readonly Testimonial[] = [];

export interface Activity {
  title: string;
  detail: string;
  /** e.g. "12 March 2027, Kuala Lumpur". */
  when: string;
}

/** Events, workshops and community activity with real dates. None is recorded anywhere yet. */
export const activities: readonly Activity[] = [];

export interface Service {
  name: string;
  detail: string;
  status: Status;
  label: string;
  href: string;
}

/**
 * The safety caveats on the two tools a lawyer is most likely to rely on without thinking. They are written once,
 * here, and every page that names the tool builds its sentence from these (About, and the home page in
 * src/content/home.ts), so the warning cannot be dropped from one place and kept in another. Both are
 * Lawgistics' own published caveats from lawgistics.my. tests/content.test.ts checks that wherever a longer
 * string names Cloak or Court Updates, the caveat comes with it.
 */
/** A whole sentence about Cloak, which stands on its own after a sentence that says what Cloak does. */
export const cloakCaveat = "It will miss things, and it does not discharge any professional obligation.";
/** Completes "Court Updates are ..." and "They are ...". It ends the sentence. */
export const courtUpdatesCaveat = "AI-drafted and pending lawyer verification, so read the judgment before relying on one.";

/**
 * Other things Lawgistics runs for the legal community, as described on lawgistics.my when this was written.
 * Each line repeats that site's own caveats. Confirm they are still accurate before launch.
 */
export const otherServices: readonly Service[] = [
  {
    name: "Cloak",
    detail: `A desktop tool that takes client-identifying details out of a document on your own machine, with nothing uploaded. ${cloakCaveat}`,
    status: "now",
    label: "Available, in beta",
    href: "https://lawgistics.my/cloak",
  },
  {
    name: "Court Updates",
    detail: `Summaries of recent Malaysian court decisions. They are ${courtUpdatesCaveat}`,
    status: "now",
    label: "Available",
    href: "https://lawgistics.my/court-updates",
  },
  {
    name: "Litigation Academy",
    detail: "Self-paced litigation training. It is a preview: still being written, and not yet checked by a Malaysian-admitted lawyer.",
    status: "testing",
    label: "Preview",
    href: "https://lawgistics.my/academy",
  },
];

export const about = {
  /**
   * The owner's own description of the business, less two parts that cannot yet be supported. "Grow" is left out
   * because business growth is by conversation and is not a packaged service (see serviceAreas in home.ts), and
   * "community" because no event or community activity is recorded (`activities` above is empty). Put either back
   * only when it is true. The About page splits this sentence at " through ", so keep that word.
   */
  purpose: "Lawgistics helps lawyers establish and operate their practices through technology, operational support and training.",
  /** Lawgistics' published position at lawgistics.my/terms. */
  notALawFirm:
    "Lawgistics is not a law firm. We do not practise law, give legal advice or hold client money. What we provide to lawyers are business and support services.",
  /**
   * Lawgistics' published position at lawgistics.my/for-lawyers and /terms (the same sentence as feeStatement.noShare
   * in pilot.ts). An earlier draft began "We are paid a fee for the support we provide". Nothing in these files
   * verifies that anyone has paid, and no firm has completed the pilot, so it was removed.
   */
  noShare: "We do not share in, or take a commission on, any lawyer's professional fees.",
  /** True on the day it was written: no firm has completed the pilot. Change it the day that stops being so. */
  noTestimonialsYet:
    "No firm has completed the pilot yet, so there are no client stories to show. We will publish one when a client has said it and agreed to its being shown.",
} as const;
