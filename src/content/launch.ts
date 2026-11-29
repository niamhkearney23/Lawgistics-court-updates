import { people, testimonials, activities } from "@/content/proof";
import { screenshots } from "@/content/os";
import { site } from "@/content/site";

/**
 * Everything that has to be supplied, decided or confirmed before this site goes live.
 *
 * Shown at /admin/launch and printed by `npm run launch:check`. An item is done either because the fact
 * now exists in the content files, or because someone has confirmed it below.
 *
 * To confirm an item, change its entry in `confirmed` to true and deploy. That is deliberately a code
 * change: each one is a decision someone should be able to point to.
 */

export const confirmed = {
  offerApproved: false,
  sitePromisesApproved: false,
  toolStacksConfirmed: false,
  privacyNoticeReviewed: false,
  bahasaMalaysiaNotice: false,
  regulatoryPositionChecked: false,
  osWordingApproved: false,
  inboxesMonitored: false,
  otherServicesStillAccurate: false,
  pricingApproved: false,
  domainDecided: false,
  notificationsDecided: false,
  analyticsDecided: false,
} as const;

export interface LaunchItem {
  id: string;
  title: string;
  /** What exactly is needed, and where it goes. */
  detail: string;
  /** True when the site should not go live without it. */
  blocking: boolean;
  done: boolean;
}

export function launchItems(): LaunchItem[] {
  return [
    {
      id: "legal-entity",
      title: "Registered business details",
      detail:
        "The registered name of the business that contracts with customers and controls their data, its SSM number and its address. None appears on lawgistics.my or in any repository. Set legalEntity, registrationNumber and registeredAddress in src/content/site.ts. They appear in the footer, the privacy notice and the proposal.",
      blocking: true,
      done: Boolean(site.legalEntity && site.registrationNumber && site.registeredAddress),
    },
    {
      id: "offer",
      title: "Approve the offer as published",
      detail:
        "The scope in src/content/pilot.ts: six deliverables, the six-week timeline, what the customer must provide and what is excluded. Once published these are commitments.",
      blocking: true,
      done: confirmed.offerApproved,
    },
    {
      id: "promises",
      title: "Approve the promises the site makes",
      detail:
        "A reply within one business day; a 30-minute first call; a fixed fee quoted in writing; confidentiality terms agreed before the review; sessions by video call; no share of professional fees. Change the wording in src/content/site.ts and src/content/pilot.ts if any of these cannot be kept.",
      blocking: true,
      done: confirmed.sitePromisesApproved,
    },
    {
      id: "tools",
      title: "Confirm the tools you will set up",
      detail:
        "The site says set-up happens in the customer's Microsoft 365 or Google Workspace account. Confirm you can deliver in both, or narrow the wording in src/content/pilot.ts.",
      blocking: true,
      done: confirmed.toolStacksConfirmed,
    },
    {
      id: "people",
      title: "Who delivers the pilot",
      detail:
        "Names, roles, verified experience and photographs of the people a customer will work with, each with that person's consent. Add them to `people` in src/content/proof.ts. Until then the People section is not shown.",
      blocking: true,
      done: people.length > 0,
    },
    {
      id: "privacy-review",
      title: "Privacy notice reviewed by a Malaysian lawyer",
      detail:
        "src/content/privacy.ts and the /privacy page are a draft describing what the site does. They need review against the PDPA 2010 as amended: the data controller's identity, the data protection officer position, retention, and the statement that data may be held outside Malaysia. The consent line on the enquiry form refers to the notice but does not itself name storage outside Malaysia, so the lawyer should decide whether it must.",
      blocking: true,
      done: confirmed.privacyNoticeReviewed,
    },
    {
      id: "privacy-bm",
      title: "Bahasa Malaysia privacy notice",
      detail:
        "The notice no longer mentions a Bahasa Malaysia version, because none exists. One is still needed: the PDPA is believed to require the notice in both Bahasa Malaysia and English, so \"available on request\" may not be enough even once a version exists. The reviewing lawyer should confirm what is required. Once a version is prepared, reviewed and published, set confirmed.bahasaMalaysiaNotice to true in this file and the notice says so again (the \"Changes and other languages\" heading and the sentence in src/content/privacy.ts), then add a link to the Bahasa Malaysia page.",
      blocking: true,
      done: confirmed.bahasaMalaysiaNotice,
    },
    {
      id: "regulatory",
      title: "Regulatory position checked",
      detail:
        "Confirm with a practitioner that marketing this service to lawyers, the 'not a law firm' wording, and any future testimonials from lawyers sit properly with the Legal Profession Act and Bar Council rules.",
      blocking: true,
      done: confirmed.regulatoryPositionChecked,
    },
    {
      id: "os-wording",
      title: "Approve what the site says about Lawgistics OS",
      detail:
        "src/content/os.ts publicly states that the software is in testing, not yet used on live work, not independently security-reviewed and not yet available. Confirm you are content to say this, and that the list of built and planned features is how you want it described.",
      blocking: true,
      done: confirmed.osWordingApproved,
    },
    {
      id: "inboxes",
      title: "Confirm the published inboxes are monitored",
      detail: `${site.contactEmail} and ${site.privacyEmail} are shown on the site and in the privacy notice. Both must reach a person.`,
      blocking: true,
      done: confirmed.inboxesMonitored,
    },
    {
      id: "domain",
      title: "Decide the address and set SITE_URL",
      detail:
        "Choose where this site lives (for example a subdomain of lawgistics.my), create a new Netlify project for it, and set SITE_URL. Do not connect this branch to the existing lawgistics-court-updates project: it would replace that site.",
      blocking: true,
      done: confirmed.domainDecided,
    },
    {
      id: "pricing",
      title: "Approve pricing before the first proposal",
      detail:
        "The internal pricing draft is unapproved. No price is published on the site. You need an approved fee, payment terms and the service tax position before sending a proposal.",
      blocking: false,
      done: confirmed.pricingApproved,
    },
    {
      id: "os-screenshots",
      title: "Product screenshots",
      detail:
        "Approve specific screenshots of Lawgistics OS on sample data, then add them under public/os and list them in `screenshots` in src/content/os.ts. Until then the software is described in words, and in one illustration of the workflow on sample data that is labelled as an illustration and is not a screenshot.",
      blocking: false,
      done: screenshots.length > 0,
    },
    {
      id: "testimonials",
      title: "Client stories",
      detail: "None exist yet. Add one to `testimonials` in src/content/proof.ts only with the client's written permission and its date.",
      blocking: false,
      done: testimonials.length > 0,
    },
    {
      id: "activities",
      title: "Training, events and community activity",
      detail: "Real events with dates, for the About page. Add them to `activities` in src/content/proof.ts.",
      blocking: false,
      done: activities.length > 0,
    },
    {
      id: "other-services",
      title: "Check the other Lawgistics services listed on About",
      detail: "Cloak, Court Updates and the Litigation Academy are described as lawgistics.my described them in September 2026. Confirm each is still accurate.",
      blocking: false,
      done: confirmed.otherServicesStillAccurate,
    },
    {
      id: "phone",
      title: "A phone or WhatsApp number, if you want one shown",
      detail: "Optional. Set `phone` in src/content/site.ts.",
      blocking: false,
      done: Boolean(site.phone),
    },
    {
      id: "notifications",
      title: "Decide how you hear about a new enquiry",
      detail:
        "Not connected. Set ENQUIRY_WEBHOOK_URL to a Teams, Slack or automation webhook to get a ping for each new enquiry (it carries the reference only, never the person's details), or decide to check the pipeline daily.",
      blocking: false,
      done: confirmed.notificationsDecided,
    },
    {
      id: "analytics",
      title: "Decide on visitor analytics",
      detail: "None is installed, and the privacy notice says so. If you add any, update the notice first.",
      blocking: false,
      done: confirmed.analyticsDecided,
    },
  ];
}
