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
 * Other things Lawgistics runs for the legal community, as described on lawgistics.my when this was written.
 * Each line repeats that site's own caveats. Confirm they are still accurate before launch.
 */
export const otherServices: readonly Service[] = [
  {
    name: "Cloak",
    detail:
      "A desktop tool that takes client-identifying details out of a document on your own machine, with nothing uploaded. It will miss things, and it does not discharge any professional obligation.",
    status: "now",
    label: "Available, in beta",
    href: "https://lawgistics.my/cloak",
  },
  {
    name: "Court Updates",
    detail:
      "Summaries of recent Malaysian court decisions. They are AI-drafted and pending lawyer verification, so read the judgment before relying on one.",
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
  /** The owner's own description of the business. */
  purpose: "Lawgistics helps lawyers establish, operate and grow their practices through technology, operational support, training and community.",
  /** Lawgistics' published position at lawgistics.my/terms. */
  notALawFirm:
    "Lawgistics is not a law firm. We do not practise law, give legal advice or hold client money. What we provide to lawyers are business and support services.",
  noShare: "We are paid a fee for the support we provide. We do not share in, or take a commission on, any lawyer's professional fees.",
  noTestimonialsYet:
    "The pilot is new, so there are no client stories to show you yet. We will publish them when a client has said them and agreed to their being shown.",
} as const;
