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
 *
 * Each item is written as a question to the owner, with what to do with the answer. An item is blocking and open when
 * `blocking && !done`; while any is, the public pages ask search engines not to index them (src/app/release.ts).
 * Nothing here is ever published: the questions are for the owner, and an answer is added to the public copy only
 * by the owner's decision.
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
  accessAndRiskAnswered: false,
  intakeChannelsStated: false,
  deliverableExampleShown: false,
  cloakAccessStated: false,
  newPracticeAccountsStated: false,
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
        "The registered name of the business that contracts with customers and controls their data, its SSM number and its address. None appears on lawgistics.my or in any repository. Set legalEntity, registrationNumber and registeredAddress in src/content/site.ts. The name, number and address then appear in the footer, in the privacy notice (\"Who we are\") and in the proposal draft, and the working-copy reminder that they are missing goes away. Until all three are set the footer and the notice show the name Lawgistics only.",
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
      id: "access-and-risk",
      title: "Administrator access, AI tools and liability: your answers",
      detail:
        "A buyer's first questions are about risk, and the site answers none of them yet. Answer each in a sentence or two, then add them as questions in the FAQ in src/content/pilot.ts. (1) Administrator access: when does it start and end, who at Lawgistics holds it, and is it removed at the end? (2) Is any AI tool used on a firm's sample enquiries or other material: yes or no? (3) If something goes wrong, what is your position on liability and insurance, or is it not yet decided? If an answer is not known yet, the page should say that rather than leave the question out.",
      blocking: true,
      done: confirmed.accessAndRiskAnswered,
    },
    {
      id: "new-practice-accounts",
      title: "What should a lawyer who has not opened yet have in place?",
      detail:
        "The pilot sets everything up in the customer's own Microsoft 365 or Google Workspace account. A lawyer who has not opened may have none, and a firm on Dropbox or a local server has none either. Decide: should they subscribe first, to which plan, will a personal account do, or is the pilot not for a firm with neither? Then replace the one line the FAQ \"We are not open yet\" and the \"Not the right time\" list give today (\"Tell us on the form where you are, and we will say whether the pilot fits at this stage\") in src/content/pilot.ts.",
      blocking: false,
      done: confirmed.newPracticeAccountsStated,
    },
    {
      id: "intake-channels",
      title: "What does the pilot do for WhatsApp, phone and referral enquiries?",
      detail:
        "/pilot describes enquiries arriving by WhatsApp, phone and referral, and what is delivered is a form, a register and a folder structure, so nothing says how a WhatsApp message or a missed call gets into the register. State what the written procedure says (for example, who records them and where), or say that the pilot does not connect WhatsApp to anything. Then add one sentence under \"One agreed workflow\" or \"Templates and a written procedure\" in src/content/pilot.ts.",
      blocking: false,
      done: confirmed.intakeChannelsStated,
    },
    {
      id: "deliverable-example",
      title: "One real deliverable, shown as a worked example",
      detail:
        "A process service is judged on its documents, and /pilot shows none. Choose one real deliverable, for example the column headings of the enquiry register or the items on the file-opening checklist, taken from your own template and filled with sample names only (\"Sample client\", \"SAMPLE-0001\"). It would be drawn on /pilot under \"What you receive\", marked as an example. No invented client, outcome or number.",
      blocking: false,
      done: confirmed.deliverableExampleShown,
    },
    {
      id: "cloak-access",
      title: "How is Cloak obtained, and is it separate from the pilot?",
      detail:
        "The home page and About describe Cloak beside the pilot, and nothing says how it is obtained or that it is not part of the pilot. lawgistics.my/cloak currently offers Windows and Mac downloads, free during beta, with an installer that is not code signed yet. Say whether this site may repeat that, and state that Cloak is separate from the pilot if it is. Add the clause to the Cloak line in src/content/proof.ts.",
      blocking: false,
      done: confirmed.cloakAccessStated,
    },
    {
      id: "people",
      title: "Who delivers the pilot",
      detail:
        "Names, roles, verified experience and photographs of the people a customer will work with, each with that person's consent. Add them to `people` in src/content/proof.ts. Until then the People section is not shown. Once there is one, the first person is also named on the enquiry form (\"Your enquiry is read by NAME, ROLE.\") and beside the fee on /pilot.",
      blocking: true,
      done: people.length > 0,
    },
    {
      id: "privacy-review",
      title: "Privacy notice reviewed by a Malaysian lawyer",
      detail:
        "src/content/privacy.ts and the /privacy page are a draft describing what the site does. They need review against the PDPA 2010 as amended: the data controller's identity, the data protection officer position, retention, and the statement that data may be held outside Malaysia. The notice does not yet name the Personal Data Protection Act 2010, and the consent line on the enquiry form refers to the notice but does not itself name storage outside Malaysia, so the lawyer should decide whether either must. When the review is done, take \"draft\" out of `version` in src/content/privacy.ts: a buyer reads that word as a sign the notice has not been checked.",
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
      detail:
        "Cloak, Court Updates and the Litigation Academy are described as lawgistics.my described them in September 2026. Confirm each is still accurate. In particular: Cloak's \"Runs locally, nothing is uploaded\" is your own wording on lawgistics.my/for-lawyers, kept word for word, and it is an absolute statement about a tool used on confidential documents, so re-confirm it for the release people download now, or take it out. The Academy line (\"not yet checked by a Malaysian-admitted lawyer\") and the Court Updates caveat should change the day they stop being true.",
      blocking: false,
      done: confirmed.otherServicesStillAccurate,
    },
    {
      id: "phone",
      title: "A phone or WhatsApp number, if you want one shown",
      detail:
        "Optional. Set `phone` in src/content/site.ts and it appears as a call link in the footer and on About. Only set it if somebody will answer it. If you would rather not publish a number, leave it empty: nothing else is needed.",
      blocking: false,
      done: Boolean(site.phone),
    },
    {
      id: "notifications",
      title: "Decide how you hear about a new enquiry",
      detail:
        "Not connected. The form promises a reply within one business day, which needs someone to be told an enquiry has arrived. Set ENQUIRY_WEBHOOK_URL to a Teams, Slack or automation webhook to get a ping for each new enquiry (it carries the reference only, never the person's details), or decide to check the pipeline daily and say who does. The enquiry confirmation page tells the visitor that no confirmation email is sent, so the reply is their only follow-up.",
      blocking: true,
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
