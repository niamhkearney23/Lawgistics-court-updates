import { site } from "@/content/site";

/**
 * The privacy notice for this site, and the consent wording on the enquiry form.
 *
 * STATUS: DRAFT, NOT LEGALLY REVIEWED. It describes what this site actually does with an enquiry. It must be
 * reviewed by a Malaysian lawyer against the Personal Data Protection Act 2010 as amended before launch,
 * including the Bahasa Malaysia version, the data protection officer position and the wording on storage
 * outside Malaysia. Every statement here must stay true to how the code behaves: if the code changes,
 * change this.
 *
 * Bump `version` whenever the wording changes. The version in force is stored with each enquiry.
 */

export const privacy = {
  version: "2026-11-draft-1",
  lastUpdated: "29 November 2026",

  /** Kept with each enquiry exactly as the person saw it. */
  consentWording:
    "I agree that Lawgistics may keep the details I have given here and use them to reply to me and to discuss the Practice Operations Pilot, as described in the privacy notice.",

  /**
   * How long an enquiry that goes nowhere is kept. lawgistics.my/privacy-policy already commits to deleting
   * such enquiries "after twenty-four months". The pipeline flags enquiries past this age for deletion.
   */
  retentionMonths: 24,

  /** lawgistics.my/privacy-policy: "We respond within twenty-one days." */
  responseDays: 21,

  /** Where enquiry data is held. Update if hosting changes. */
  hosting: {
    provider: "Netlify",
    purpose: "hosts this website and the database that holds enquiries",
    outsideMalaysia: true,
  },
} as const;

export function controllerName(): string {
  return site.legalEntity ?? `${site.name}, the operator of this site and of lawgistics.my`;
}

export interface NoticeSection {
  id: string;
  heading: string;
  paragraphs: readonly string[];
  /** Rendered as a ruled list under the paragraphs. */
  items?: readonly string[];
}

/**
 * The notice itself. Each statement describes what this codebase does:
 *  - the form collects exactly the fields listed (src/lib/validation.ts, publicEnquirySchema);
 *  - nothing is sent to a mailing list or an advertiser, and no analytics is installed;
 *  - rate-limit counters hold a keyed hash of the network address, cleared on a rolling basis (src/lib/ratelimit.ts);
 *  - the only cookie is the staff session cookie (src/lib/auth/session.ts);
 *  - fonts are served from this site (src/app/layout.tsx).
 */
export function noticeSections(): NoticeSection[] {
  return [
    {
      id: "who",
      heading: "Who we are",
      paragraphs: [
        `${controllerName()} ("Lawgistics", "we") runs this website and decides how the personal data collected through it is used.`,
        `For anything about your personal data, write to ${site.privacyEmail}.`,
      ],
    },
    {
      id: "collect",
      heading: "What we collect",
      paragraphs: ["We collect only what you give us in the enquiry form:"],
      items: [
        "your name, and the name of your firm or proposed practice;",
        "your email address, and a phone number if you choose to give one;",
        "the size of your team and the tools you use;",
        "what you tell us about the problem you want solved, and when you would like to start.",
      ],
    },
    {
      id: "collect-more",
      heading: "What else is recorded",
      paragraphs: [
        "If we go on to work with you, we keep the records of that work: notes of our conversations, the proposal, and what was agreed and paid.",
        "Our hosting provider keeps standard server logs, which include network addresses, for security and troubleshooting.",
        "To limit automated submissions we keep a count of recent submissions against a scrambled value derived from your network address. It cannot be turned back into your address, and it is cleared on a rolling basis within a few days.",
      ],
    },
    {
      id: "use",
      heading: "What we use it for",
      paragraphs: [
        "To reply to you, to understand whether the Practice Operations Pilot suits your practice, to prepare a proposal if you ask for one, and to deliver and invoice the work if you go ahead.",
        "We do not use your details for advertising, and sending the form does not add you to a mailing list.",
      ],
    },
    {
      id: "consent",
      heading: "Your consent",
      paragraphs: [
        "You give us these details voluntarily, and we ask for your consent when you send the form. Without the details marked as required, we cannot reply to your enquiry.",
        "You may withdraw your consent at any time by writing to us. We will then stop using your details and delete them, unless the law requires us to keep a record.",
      ],
    },
    {
      id: "who-sees",
      heading: "Who sees it",
      paragraphs: [
        "The people at Lawgistics who handle enquiries and deliver the pilot.",
        `${privacy.hosting.provider}, which ${privacy.hosting.purpose} on our behalf.`,
        "We do not sell personal data or share it for anyone else's marketing. We may disclose it where the law requires us to.",
      ],
    },
    {
      id: "where",
      heading: "Where it is kept",
      paragraphs: [
        "Enquiries are stored with our hosting provider, whose systems may be located outside Malaysia. By sending the form you agree to your details being stored and processed there.",
      ],
    },
    {
      id: "how-long",
      heading: "How long we keep it",
      paragraphs: [
        `If your enquiry does not lead to an engagement, we delete it within ${privacy.retentionMonths} months.`,
        "If you become a client, we keep the records of the engagement for as long as the law requires business and accounting records to be kept.",
      ],
    },
    {
      id: "rights",
      heading: "Your rights",
      paragraphs: [
        "You may ask to see the personal data we hold about you, ask us to correct it, ask us to limit how we use it, withdraw your consent, or ask us to delete it.",
        `Write to ${site.privacyEmail}. We respond within ${privacy.responseDays} days.`,
      ],
    },
    {
      id: "cookies",
      heading: "Cookies and tracking",
      paragraphs: [
        "This website sets no advertising or analytics cookies and loads nothing from third-party trackers. Its fonts are served from this site.",
        "The only cookie is one that keeps Lawgistics staff signed in to our internal system. Visitors never receive it.",
      ],
    },
    {
      id: "security",
      heading: "Keeping it safe",
      paragraphs: [
        "The form is sent to us over an encrypted connection, and enquiries are held in a database that only signed-in Lawgistics staff can read.",
        "No way of storing information is perfectly secure, and we do not promise that ours is.",
      ],
    },
    {
      id: "changes",
      heading: "Changes and other languages",
      paragraphs: [
        "We will update this page when what we do changes. The date at the top shows the last change.",
        "A Bahasa Malaysia version of this notice is available on request.",
      ],
    },
  ];
}
