import { confirmed } from "@/content/launch";
import { site } from "@/content/site";

/**
 * The privacy notice for this site, and the consent wording on the enquiry form.
 *
 * STATUS: DRAFT, NOT LEGALLY REVIEWED. It describes what this site actually does with an enquiry. It must be
 * reviewed by a Malaysian lawyer against the Personal Data Protection Act 2010 as amended before launch,
 * including the data protection officer position, the wording on storage outside Malaysia (the consent line on
 * the form does not itself name it) and whether a Bahasa Malaysia version is required. Every statement here must
 * stay true to how the code behaves: if the code changes, change this.
 *
 * The notice does NOT say a Bahasa Malaysia version exists, because none does. The sentence comes back, and the
 * last heading goes back to "Changes and other languages", when `confirmed.bahasaMalaysiaNotice` in
 * src/content/launch.ts is set to true. Flip that flag only when the Bahasa Malaysia notice has been prepared,
 * reviewed and published.
 *
 * Bump `version` whenever the wording changes. The version in force is stored with each enquiry.
 *   2026-11-draft-2: removed the Bahasa Malaysia sentence; described the campaign details kept with an enquiry,
 *   the real life of rate-limit counts, what is required on the form, and storage outside Malaysia without
 *   saying the visitor "agrees" to it.
 *   2026-11-draft-3: says that a record of the consent is kept (when, the wording seen, this version), retitles
 *   "Keeping it safe" as "Security" and says who can read enquiries in our own system without implying nobody else
 *   holds them; names the registration number and registered address once they are set in site.ts.
 *
 * The word "draft" comes out of the version, and this paragraph of status goes, only when a Malaysian lawyer has
 * reviewed the notice (launch item "privacy-review" in src/content/launch.ts).
 */

export const privacy = {
  version: "2026-11-draft-3",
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

/**
 * The registration number and registered address, as sentences, for the "Who we are" section. Each appears only once
 * the owner has set it in src/content/site.ts, so nothing is ever published as a blank or a placeholder.
 */
export function controllerDetails(): string[] {
  return [
    ...(site.registrationNumber ? [`Our registration number is ${site.registrationNumber}.`] : []),
    ...(site.registeredAddress ? [`Our registered address is ${site.registeredAddress}.`] : []),
  ];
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
 *  - rate-limit counters hold a keyed hash of the network address, and a count more than two days old is deleted
 *    only when a later submission happens to run the clean-up (a 2% chance each time a counter is touched, so
 *    it is not on a fixed schedule) (src/lib/ratelimit.ts);
 *  - where a visitor arrived from (utm_source, utm_medium, utm_campaign or from in the address) is read in the
 *    browser, so only with JavaScript, and up to 200 characters of it are kept with the enquiry
 *    (src/app/(site)/discuss/enquiry-form.tsx, src/lib/intake.ts);
 *  - every question on the form is required unless it says "optional": phone, the tools ticked and the tools
 *    typed are optional, and the consent box is required (src/app/(site)/discuss/enquiry-form.tsx);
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
        ...controllerDetails(),
        `For anything about your personal data, write to ${site.privacyEmail}.`,
      ],
    },
    {
      id: "collect",
      heading: "What we collect",
      paragraphs: ["From the enquiry form we collect:"],
      items: [
        "your name, and the name of your firm or proposed practice;",
        "your email address, and a phone number if you choose to give one;",
        "the size of your team, and the tools you use if you choose to tell us;",
        "what you tell us about the problem you want solved, and when you would like to start.",
      ],
    },
    {
      id: "collect-more",
      heading: "What else is recorded",
      paragraphs: [
        "If you arrive from a link that carries campaign details (such as utm_source), we keep those details with your enquiry.",
        "If we go on to work with you, we keep the records of that work: notes of our conversations, the proposal, and what was agreed and paid.",
        "Our hosting provider keeps standard server logs, which include network addresses, for security and troubleshooting.",
        "To limit automated submissions we keep a count of recent submissions against a scrambled value derived from your network address. It cannot be turned back into your address. Counts more than two days old are deleted when a later submission runs the clean-up, which is not on a fixed schedule, so a count can stay longer on a quiet site.",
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
        "You give us these details voluntarily, and we ask for your consent when you send the form. Every question is required unless it says optional. The form cannot be sent without the required answers, and without your email address we cannot reply.",
        "We keep a record that you agreed: the date and time, the wording you saw and the version of this notice.",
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
        "Enquiries are stored with our hosting provider, whose systems may be located outside Malaysia.",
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
      heading: "Security",
      paragraphs: [
        "The form is sent to us over an encrypted connection. In our own system, enquiries can be read only by signed-in Lawgistics staff. Our hosting provider holds the database, as described under Who sees it.",
        "No way of storing information is perfectly secure, and we do not promise that ours is.",
      ],
    },
    {
      id: "changes",
      // The Bahasa Malaysia sentence is true only once a version exists. See the header of this file.
      heading: confirmed.bahasaMalaysiaNotice ? "Changes and other languages" : "Changes",
      paragraphs: [
        "We will update this page when what we do changes. The date at the top shows the last change.",
        ...(confirmed.bahasaMalaysiaNotice ? ["A Bahasa Malaysia version of this notice is available on request."] : []),
      ],
    },
  ];
}
