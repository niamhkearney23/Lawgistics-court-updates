import { describe, expect, it } from "vitest";
import * as home from "@/content/home";
import { confirmed, launchItems } from "@/content/launch";
import * as osContent from "@/content/os";
import { built, notYetTrue, os, planned, screenshots } from "@/content/os";
import * as pilotContent from "@/content/pilot";
import {
  afterwards,
  customers,
  deliverables,
  faqs,
  feeStatement,
  goodFit,
  inScope,
  notYet,
  outOfScope,
  patterns,
  pilot,
  responsibilities,
  timeline,
  whereYouAre,
} from "@/content/pilot";
import { controllerDetails, noticeSections, privacy } from "@/content/privacy";
import * as proofContent from "@/content/proof";
import { about, activities, enquiryReader, otherServices, people, testimonials, type Person } from "@/content/proof";
import { site, standingDisclaimer } from "@/content/site";
import * as startContent from "@/content/start";
import { alongside, faqQuestions, opening, pathSteps, pilotWords, stops } from "@/content/start";
import * as templatesContent from "@/content/templates";
import { followUpTemplate, proposalTemplate } from "@/content/templates";
import { buildDraft, openItems } from "@/lib/drafts";
import { byUrgency } from "@/lib/summary";

/**
 * Guards on what the site is allowed to say. These fail the build if someone edits the content files in a
 * way that breaks one of the standing rules: no prices, no hype, no claims about the software being available.
 */

const publicCopy: string[] = [
  pilot.problem,
  pilot.outcome,
  pilot.feeBasis,
  pilot.tools,
  ...patterns.flatMap((item) => [item.lead, item.body]),
  ...deliverables.flatMap((item) => [item.title, item.work, item.keep]),
  ...timeline.flatMap((item) => [item.when, item.title, item.detail]),
  ...responsibilities,
  ...inScope,
  ...outOfScope,
  ...goodFit,
  ...notYet,
  ...afterwards.flatMap((item) => [item.title, item.detail]),
  ...faqs.flatMap((item) => [item.question, ...item.answer]),
  os.summary,
  ...os.standing,
  osContent.securityCaveat,
  ...osContent.sequence,
  ...os.relationToPilot,
  ...built.flatMap((item) => [item.title, item.detail]),
  ...planned.flatMap((item) => [item.title, item.detail]),
  ...otherServices.flatMap((item) => [item.name, item.detail, item.label]),
  ...noticeSections().flatMap((section) => [section.heading, ...section.paragraphs, ...(section.items ?? [])]),
  standingDisclaimer,
  ...customers.flatMap((item) => [item.label, item.detail]),
  ...Object.values(feeStatement),
  whereYouAre,
  ...Object.values(about),
  ...stringsIn(startContent),
];

/**
 * The pilot is sold on its own merits. It is never a route into Lawgistics OS, never "the same ground" as the software,
 * and nobody is invited to register interest in, or be considered for, a product that is not available. Written in
 * lower-case alternatives and matched case-insensitively, so it needs no lower-casing of what it reads.
 */
const GROUNDWORK = /same ground|groundwork|if you join later|route into the software|commit you|register interest|considered for lawgistics os|opens to more firms/i;

describe("what the site is allowed to say", () => {
  it("publishes no price", () => {
    for (const line of publicCopy) expect(line, line).not.toMatch(/RM\s?\d|\bMYR\b|ringgit \d/i);
  });

  it("uses none of the phrases the brief rules out, and no em dashes", () => {
    const banned = /revolutionis|transform your|unlock|seamless|empower|cutting-edge|leverage|streamline|game-chang|supercharge|in today's|solutions|robust|journey|ai-powered|guarantee[sd]? (?:confidential|compliance|results)|pdpa[- ]compliant|bar council[- ]compliant|bank-level|award-winning|trusted by|world-class/i;
    for (const line of publicCopy) {
      expect(line, line).not.toMatch(banned);
      expect(line.includes(String.fromCharCode(0x2014)), `em dash in: ${line}`).toBe(false);
      expect(line.includes(String.fromCharCode(0x2013)), `en dash in: ${line}`).toBe(false);
      expect(line, line).not.toMatch(/!/);
      // "Grow" claims that business growth is on offer. It is by conversation, not a packaged service.
      expect(line, line).not.toMatch(/\bgrow(?:s|ing|th)?\b/i);
      // One word for the one status, on every page: "Available today".
      expect(line, line).not.toMatch(/available now/i);
    }
  });

  it("never presents Lawgistics OS as available, and keeps it out of the pilot", () => {
    for (const item of [...built, ...planned]) expect(item.status, item.title).not.toBe("now");
    expect(outOfScope.join(" ")).toMatch(/Lawgistics OS/);
    expect(os.standing.join(" ")).toMatch(/Not yet available/);
    expect(faqs.find((faq) => faq.question.includes("Lawgistics OS"))?.answer.join(" ")).toMatch(/^No\./);
  });

  it("says Lawgistics is not a law firm wherever the pilot is described", () => {
    expect(standingDisclaimer).toMatch(/not a law firm/);
    expect(outOfScope[0]).toMatch(/Legal advice/);
    expect(proposalTemplate.body).toContain("{{disclaimer}}");
  });

  it("shows no people, client stories or screenshots until real ones are supplied", () => {
    // These lists start empty on purpose. If one is filled in, this test is the reminder to check permission.
    for (const person of people) expect(person.bio.length, `${person.name} needs a verified bio`).toBeGreaterThan(20);
    for (const story of testimonials) expect(story.permissionOn, `${story.name}: no permission date`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const shot of screenshots) expect(shot.alt.length, `${shot.src} needs alt text`).toBeGreaterThan(20);
  });

  it("keeps the six deliverables and five phases the proposal relies on", () => {
    expect(deliverables.length).toBe(6);
    expect(timeline.length).toBe(5);
    expect(new Set(deliverables.map((item) => item.id)).size).toBe(6);
  });
});

describe("privacy notice", () => {
  it("names a contact, the retention period and the response time it promises", () => {
    const text = noticeSections().flatMap((section) => section.paragraphs).join(" ");
    expect(text).toContain(site.privacyEmail);
    expect(text).toContain(`${privacy.retentionMonths} months`);
    expect(text).toContain(`${privacy.responseDays} days`);
    expect(text).toMatch(/outside Malaysia/);
    expect(privacy.consentWording).toMatch(/privacy notice/);
  });

  it("makes no claim of compliance or guaranteed security", () => {
    const text = noticeSections().flatMap((section) => section.paragraphs).join(" ").toLowerCase();
    expect(text).not.toMatch(/compliant|encrypted at rest|bank-level|fully secure|guarantee/);
    expect(text).toContain("we do not promise");
  });

  it("mentions Bahasa Malaysia only once a Bahasa Malaysia notice is confirmed to exist", () => {
    // Widened on purpose: the flag is a literal `false` today, and this test must keep working when someone flips it.
    const exists: boolean = confirmed.bahasaMalaysiaNotice;
    const text = noticeSections().flatMap((section) => [section.heading, ...section.paragraphs, ...(section.items ?? [])]).join(" ");
    if (exists) expect(text).toMatch(/Bahasa Malaysia/);
    else expect(text).not.toMatch(/bahasa|malay language|other languages/i);
    expect(privacy.consentWording).not.toMatch(/bahasa/i);
  });

  it("describes what the form really does with an enquiry", () => {
    const text = noticeSections().flatMap((section) => [...section.paragraphs, ...(section.items ?? [])]).join(" ");
    // Campaign details read from the address (utm_source and the rest) are stored with the enquiry.
    expect(text).toMatch(/campaign details/i);
    expect(text).toMatch(/utm_source/);
    // The form says "required unless it says optional", so the notice must not talk about details "marked as required".
    expect(text).toMatch(/unless it says optional/i);
    expect(text).not.toMatch(/marked as required/i);
    // The consent box asks for agreement to keeping and using the details, not to storage abroad, so the notice
    // states where data is kept without claiming the visitor has agreed to it.
    expect(text).not.toMatch(/you agree to your details/i);
    // Rate-limit counts are removed by an occasional clean-up, not on a schedule, and the notice must say so.
    expect(text).toMatch(/not on a fixed schedule/i);
    expect(text).not.toMatch(/rolling basis/i);
  });
});

describe("draft templates", () => {
  it("leave the commercial terms for a person to fill in", () => {
    expect(proposalTemplate.body).toMatch(/\[PAYMENT TERMS/);
    expect(proposalTemplate.body).toMatch(/\[SERVICE TAX/);
    expect(proposalTemplate.body).toMatch(/\[BEFORE SENDING/);
    expect(followUpTemplate.body).toMatch(/\[DAY, DATE, TIME\]/);
  });
});

describe("launch checklist", () => {
  it("has the same shape whatever has been supplied, and a unique id for every item", () => {
    const items = launchItems();
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
    for (const item of items) {
      expect(Object.keys(item).sort(), item.id).toEqual(["blocking", "detail", "done", "id", "title"]);
      expect(item.title.length, item.id).toBeGreaterThan(8);
      expect(item.detail.length, item.id).toBeGreaterThan(20);
      expect(typeof item.blocking, item.id).toBe("boolean");
      expect(typeof item.done, item.id).toBe("boolean");
      // Written for the owner, never for the public: nothing here is a placeholder marker either.
      expect(item.detail, item.id).not.toMatch(/\{\{|\}\}/);
    }
  });

  it("marks as blocking the facts the site cannot go live without, whether or not they have been supplied yet", () => {
    const blocking = launchItems().filter((item) => item.blocking).map((item) => item.id);
    for (const id of [
      "legal-entity",
      "offer",
      "promises",
      "tools",
      "access-and-risk",
      "people",
      "privacy-review",
      "privacy-bm",
      "regulatory",
      "os-wording",
      "inboxes",
      "domain",
      // The form promises a reply in one business day, which needs someone to be told an enquiry has arrived.
      "notifications",
    ]) {
      expect(blocking, id).toContain(id);
    }
    // The owner's questions that improve the pages but do not stop the launch.
    const optional = launchItems().filter((item) => !item.blocking).map((item) => item.id);
    for (const id of ["new-practice-accounts", "intake-channels", "deliverable-example", "cloak-access", "phone", "other-services"]) expect(optional, id).toContain(id);
  });

  it("reads each item as done only when the fact exists or the owner has confirmed it", () => {
    const byId = new Map(launchItems().map((item) => [item.id, item]));
    expect(byId.get("people")?.done).toBe(people.length > 0);
    expect(byId.get("legal-entity")?.done).toBe(Boolean(site.legalEntity && site.registrationNumber && site.registeredAddress));
    expect(byId.get("phone")?.done).toBe(Boolean(site.phone));
    expect(byId.get("notifications")?.done).toBe(confirmed.notificationsDecided);
    expect(byId.get("access-and-risk")?.done).toBe(confirmed.accessAndRiskAnswered);
    expect(byId.get("privacy-review")?.done).toBe(confirmed.privacyNoticeReviewed);
  });

  it("says where the registered details appear, and asks the three risk questions in plain words", () => {
    const byId = new Map(launchItems().map((item) => [item.id, item]));
    expect(byId.get("legal-entity")?.detail).toMatch(/footer/);
    expect(byId.get("legal-entity")?.detail).toMatch(/privacy notice/);
    expect(byId.get("legal-entity")?.detail).toMatch(/proposal/);
    const risk = byId.get("access-and-risk")?.detail ?? "";
    expect(risk).toMatch(/administrator access/i);
    expect(risk).toMatch(/AI tool/);
    expect(risk).toMatch(/liability and insurance/);
    expect(byId.get("privacy-review")?.detail).toMatch(/draft/);
    expect(byId.get("other-services")?.detail).toMatch(/nothing is uploaded/);
  });
});

describe("work list ordering", () => {
  it("puts overdue first, then today, then enquiries with no plan", () => {
    const today = "2026-12-04";
    const list = [
      { id: "later", stage: "qualified" as const, nextActionOn: "2026-12-30", createdAt: "2026-12-01T00:00:00Z" },
      { id: "none", stage: "new" as const, nextActionOn: null, createdAt: "2026-12-02T00:00:00Z" },
      { id: "today", stage: "discovery" as const, nextActionOn: "2026-12-04", createdAt: "2026-12-01T00:00:00Z" },
      { id: "overdue", stage: "proposal" as const, nextActionOn: "2026-12-01", createdAt: "2026-11-20T00:00:00Z" },
      { id: "closed", stage: "closed" as const, nextActionOn: "2026-11-01", createdAt: "2026-11-01T00:00:00Z" },
    ];
    expect([...list].sort(byUrgency(today)).map((item) => item.id)).toEqual(["overdue", "today", "none", "later", "closed"]);
  });
});

/** Every string in a content module, including the ones nested in lists and objects. */
function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value && typeof value === "object") return Object.values(value).flatMap(stringsIn);
  return [];
}

describe("home page copy", () => {
  const homeCopy = stringsIn(home);

  it("publishes no price, no banned phrase, no em dash and no exclamation mark", () => {
    const banned =
      /revolutionis|transform|unlock|seamless|empower|cutting-edge|leverage|streamline|supercharge|game-chang|next-level|in today's|solutions|robust|journey|ai-powered|guarantee|award-winning|trusted by|world-class|bank-level|pdpa[- ]compliant/i;
    for (const line of homeCopy) {
      expect(line, line).not.toMatch(/RM\s?\d|\bMYR\b|ringgit \d/i);
      expect(line, line).not.toMatch(banned);
      expect(line.includes(String.fromCharCode(0x2014)), `em dash in: ${line}`).toBe(false);
      expect(line, line).not.toMatch(/!/);
    }
  });

  it("does not say the pilot leads to, or prepares for, Lawgistics OS", () => {
    for (const line of homeCopy) expect(line, line).not.toMatch(GROUNDWORK);
  });

  it("gives every service and every room a true status, and never calls Lawgistics OS available", () => {
    for (const area of home.serviceAreas) {
      expect(["now", "testing", "planned"], area.name).toContain(area.status);
      expect(area.label.length, area.name).toBeGreaterThan(3);
    }
    expect(home.serviceAreas.map((area) => area.id).sort()).toEqual(["growth", "improving", "starting", "technology", "training"]);
    const technology = home.serviceAreas.find((area) => area.id === "technology");
    expect(technology?.status).not.toBe("now");
    for (const stage of home.practiceStages) {
      expect(stage.os.status, `${stage.name}: Lawgistics OS must never read as available`).not.toBe("now");
      expect(stage.today.short.length, stage.name).toBeLessThanOrEqual(14);
      expect(stage.os.short.length, stage.name).toBeLessThanOrEqual(14);
    }
    expect(home.practiceStages.map((stage) => stage.id)).toEqual(["enquiry", "matter", "correspondence", "billing", "growth"]);
  });

  it("puts only the pilot under the solid key, and says the rest is by conversation, in development or in preview", () => {
    for (const stage of home.practiceStages) {
      if (stage.today.status === "now") expect(stage.today.detail, `${stage.name}: a room that reads "available today" must not carry a preview or a monthly option`).not.toMatch(/preview|monthly/i);
      // A room and the service area of the same id must agree about whether it can be had today.
      const area = home.serviceAreas.find((candidate) => candidate.id === stage.id);
      if (area && stage.today.status === "now") expect(area.status, `${stage.name}: the plan says available today, the services say otherwise`).toBe("now");
    }
    const growth = home.practiceStages.find((stage) => stage.id === "growth");
    expect(growth?.today.status).toBe("planned");
    expect(growth?.today.label).toBe("By conversation");
    expect(Object.keys(home.practiceLegend).sort()).toEqual(["byConversation", "os", "today"]);
    expect(home.practiceLegend.byConversation).toBe(growth?.today.label);
  });

  it("names Cloak and Court Updates only with the caveat that goes with them", () => {
    // A short string is a name or a label ("Cloak, in beta", "About Cloak"). Anything longer is a sentence or a
    // description, and must carry the warning. The sentences themselves are written once, in proof.ts.
    const LABEL = 40;
    for (const line of homeCopy) {
      if (line.length <= LABEL) continue;
      if (/cloak/i.test(line)) expect(line, `Cloak without its caveat: ${line}`).toMatch(/will miss things/i);
      if (/court updates/i.test(line)) expect(line, `Court Updates without its caveat: ${line}`).toMatch(/AI-drafted/i);
    }
    // And a room or a service that names either one by its label alone carries the caveat in its own detail.
    const withDetail = [
      ...home.practiceStages.map((stage) => ({ name: stage.name, copy: stringsIn(stage.today), detail: stage.today.detail })),
      ...home.serviceAreas.map((area) => ({ name: area.name, copy: stringsIn(area), detail: area.detail })),
    ];
    for (const item of withDetail) {
      const all = item.copy.join(" ");
      if (/cloak/i.test(all)) expect(item.detail, `${item.name} names Cloak`).toMatch(/will miss things/i);
      if (/court updates/i.test(all)) expect(item.detail, `${item.name} names Court Updates`).toMatch(/AI-drafted/i);
    }
    // The About page and the home page use the same two sentences.
    expect(otherServices.find((service) => service.name === "Cloak")?.detail).toContain(proofContent.cloakCaveat);
    expect(otherServices.find((service) => service.name === "Court Updates")?.detail).toContain(proofContent.courtUpdatesCaveat);
    expect(home.serviceAreas.find((area) => area.id === "technology")?.detail).toContain(proofContent.cloakCaveat);
    expect(home.serviceAreas.find((area) => area.id === "training")?.detail).toContain(proofContent.courtUpdatesCaveat);
    expect(home.practiceStages.find((stage) => stage.id === "correspondence")?.today.detail).toContain(proofContent.cloakCaveat);
    // Each product keeps one status everywhere, so the Growth room names neither Court Updates nor the Academy.
    expect(JSON.stringify(home.practiceStages.find((stage) => stage.id === "growth"))).not.toMatch(/court updates|academy/i);
  });

  it("claims no count of practices and no result as a fact", () => {
    // "Most practices" is a statistic nobody has measured. The problem is stated as something that can happen.
    expect(home.problem.headline).not.toMatch(/\b(most|many|majority|nearly all|almost all|every)\b/i);
    // The pilot's outcomes are an aim, and its duration is hedged as pilot.ts hedges it.
    expect(home.pilotHome.facts[0]).toBe(`${pilot.duration}.`);
    expect(home.serviceAreas.find((area) => area.id === "improving")?.line).toBe("One workflow, set up properly.");
    // The wording about Enquiry and Billing must not suggest that Lawgistics performs the conflict check or the invoicing.
    const stages = new Map(home.practiceStages.map((stage) => [stage.id, stage.today.detail]));
    expect(stages.get("enquiry")).toBe("One register, one conflict-check log, one way of opening a file.");
    expect(stages.get("billing")).not.toMatch(/time-to-invoice|invoic/i);
  });

  it("keeps the broken display headlines identical to the sentences they break", () => {
    expect(home.hero.headlineLines.join(" ")).toBe(home.hero.headline);
    expect(home.problem.headlineLines.join(" ")).toBe(home.problem.headline);
    expect(home.problem.resolutionParts.join(" ")).toBe(home.problem.resolution);
    expect(home.essay.headlineParts.join(" ")).toBe(home.essay.headline);
    expect(home.essay.closingLines.join(" ")).toBe(home.essay.closing);
    expect(home.closing.headlineLines.join(" ")).toBe(home.closing.headline);
    expect(home.pilotHome.titleLines.join(" ")).toBe(home.pilotHome.title);
    expect(home.pilotHome.title).toBe(`The ${pilot.name}`);
  });

  it("settles every fragment on a real step, and keeps the pilot honest", () => {
    for (const fragment of home.fragments) {
      expect(fragment.settles, fragment.id).toBeGreaterThanOrEqual(0);
      expect(fragment.settles, fragment.id).toBeLessThan(home.workflowSteps.length);
    }
    expect(home.workflowSteps.length).toBe(5);
    expect(home.pilotHome.honesty).toMatch(/intent/);
    expect(home.pilotHome.isNot).toContain("Lawgistics OS.");
    for (const artifact of home.pilotArtifacts) expect(artifact.week).toBeGreaterThanOrEqual(1);
    expect(home.pilotArtifacts.length).toBe(deliverables.length);
  });

  it("describes the pilot's artifacts under the same ids, in the same order, as the offer in pilot.ts", () => {
    expect(home.pilotArtifacts.map((artifact) => artifact.id)).toEqual(deliverables.map((deliverable) => deliverable.id));
    // The last artifact arrives at the end of the last week of the timeline, and the weeks stay inside it.
    const last = Math.max(...home.pilotArtifacts.map((artifact) => artifact.week));
    expect(last).toBe(6);
    expect(timeline.some((phase) => /Weeks 3 to 6/.test(phase.when))).toBe(true);
    expect(timeline[timeline.length - 1]?.when).toBe(`End of week ${last}`);
    expect(pilot.durationDetail).toMatch(/four weeks in use/i);
  });

  it("shows the Lawgistics OS illustration as an illustration, with obviously sample data", () => {
    expect(home.osDemo.label).toMatch(/Illustration/);
    expect(home.osDemo.label).toMatch(/Not a screenshot/);
    expect(home.osDemo.steps.length).toBe(5);
    expect(new Set(home.osDemo.steps.map((step) => step.lane))).toEqual(new Set(["person", "software"]));
    expect(home.osDemo.sample.company).toMatch(/Example/);
    expect(home.osDemo.sample.counterparty).toMatch(/Sample/);
    expect(home.osDemo.sample.client).toMatch(/Sample/);
    expect(home.osDemo.sample.matter).toMatch(/^SAMPLE-\d{4}$/);
    expect(home.osDemo.plainly).toBe(notYetTrue[0]);
  });

  it("points the secondary hero link at the pilot section and every link at a real page", () => {
    expect(home.hero.secondary.href).toBe("#pilot");
    const links = [
      ...home.practiceStages.flatMap((stage) => (stage.today.link ? [stage.today.link] : [])),
      ...home.serviceAreas.flatMap((area) => (area.link ? [area.link] : [])),
      home.pilotHome.more,
      home.osDemo.more,
    ];
    for (const link of links) expect(link.href, link.label).toMatch(/^(\/(start|pilot|os|about|discuss|privacy)|https:\/\/lawgistics\.my\/[a-z-]+)$/);
  });
});

describe("the pilot and Lawgistics OS stay separate, in every source of public copy", () => {
  // Every string any content file can put in front of a visitor or into a proposal, not a hand-picked list.
  const sources: Record<string, string[]> = {
    "the public copy list": publicCopy,
    "home.ts": stringsIn(home),
    "pilot.ts": stringsIn(pilotContent),
    "os.ts": stringsIn(osContent),
    "proof.ts": stringsIn(proofContent),
    "templates.ts": stringsIn(templatesContent),
    "start.ts": stringsIn(startContent),
  };

  it("never says the pilot prepares for, leads to or is the same ground as the software, or invites interest in it", () => {
    for (const [name, lines] of Object.entries(sources)) {
      for (const line of lines) expect(line, `${name}: ${line}`).not.toMatch(GROUNDWORK);
    }
    // The ones that said it before, named so a failure points straight at them.
    for (const line of os.relationToPilot) expect(line, `os.relationToPilot: ${line}`).not.toMatch(GROUNDWORK);
    for (const route of afterwards) expect(JSON.stringify(route), `afterwards: ${route.title}`).not.toMatch(GROUNDWORK);
    for (const faq of faqs) expect(JSON.stringify(faq), `faq: ${faq.question}`).not.toMatch(GROUNDWORK);
  });

  it("offers exactly two things to do when the pilot ends, and neither is the software", () => {
    expect(afterwards.length).toBe(2);
    for (const route of afterwards) expect(JSON.stringify(route), route.title).not.toMatch(/lawgistics os|the software/i);
  });

  it("does not describe the software in the same copy as an enquiry, a waiting list or a purchase", () => {
    for (const [name, lines] of Object.entries(sources)) {
      for (const line of lines) {
        if (/lawgistics os|the software/i.test(line)) expect(line, `${name}: ${line}`).not.toMatch(/waiting list|join the list|sign up|pre-?order|buy lawgistics os|subscribe to lawgistics os/i);
      }
    }
  });

  it("states nothing about community or events until some are recorded", () => {
    if (activities.length === 0) expect(about.purpose).not.toMatch(/community/i);
    // The full name, so a visitor cannot take "the pilot" for a pilot of the software.
    if (testimonials.length === 0) expect(about.noTestimonialsYet).toMatch(/^No firm has completed the Practice Operations Pilot yet\b/);
    expect(about.noShare).not.toMatch(/we are paid/i);
  });
});

describe("the page for a new practice (/start) says only what the offer says", () => {
  it("quotes every 'what you keep' line from the offer's own deliverables and responsibilities", () => {
    expect(pathSteps.length).toBe(5);
    for (const step of pathSteps) {
      expect(step.quotes.length, step.id).toBeGreaterThan(0);
      for (const quote of step.quotes) expect(pilotWords, `${step.id}: "${quote}" is not in pilot.ts`).toContain(quote.toLowerCase());
    }
  });

  it("describes who the page is for in the offer's own words, about them and not to them", () => {
    expect(startContent.start.forYou).toMatch(/^This is for lawyers who are leaving a firm in the next six months and want intake and file opening settled/);
    const customer = customers.find((item) => item.id === "setting-up");
    expect(customer?.detail).toContain("leaving a firm in the next six months");
  });

  it("puts a question to the lawyer at every step, and never a claim", () => {
    for (const step of pathSteps) expect(step.question, step.id).toMatch(/\?$/);
  });

  it("lists only exclusions the offer already lists, and the lawyer's own duties word for word", () => {
    for (const item of stops.items) expect(outOfScope as readonly string[], item).toContain(item);
    expect(responsibilities as readonly string[]).toContain(stops.yours);
    expect(stops.items.join(" ")).toMatch(/Legal advice/);
    expect(stops.items.join(" ")).toMatch(/Lawgistics OS, which is not yet available to firms/);
  });

  it("gives each product the status, label and caveat About gives it, and never shows the software as available", () => {
    const rows = alongside.groups.flatMap((group) => group.rows);
    for (const row of rows) {
      const product = otherServices.find((service) => service.name === row.name);
      if (!product) continue;
      expect(row.status, row.name).toBe(product.status);
      expect(row.label, row.name).toBe(product.label);
      expect(row.detail, row.name).toBe(product.detail);
    }
    const software = rows.find((row) => row.name === "Lawgistics OS");
    expect(software?.status).toBe("testing");
    expect(software?.detail).toMatch(/not yet available to firms/i);
    expect(software?.detail).not.toMatch(/^No\b/);
    const support = rows.find((row) => row.name === "Monthly support");
    expect(support?.status).toBe("planned");
    expect(support?.detail).toMatch(/Quoted separately/);
    // The group a row sits in is the group's status: nothing in development is listed as available.
    for (const group of alongside.groups) for (const row of group.rows) expect(row.status, `${group.id}: ${row.name}`).toBe(group.status);
  });

  it("takes its questions and its timing sentence from the offer's own FAQ", () => {
    for (const question of faqQuestions) expect(faqs.map((faq) => faq.question), question).toContain(question);
    expect(faqs.find((faq) => faq.question.startsWith("We are not open yet"))?.answer.join(" ")).toContain(opening.note);
  });

  it("makes no claim about registering a firm, practising certificates, trust accounts, indemnity or Bar Council rules", () => {
    const ours = stringsIn([startContent.start, pathSteps.map((step) => [step.step, step.question, step.keep]), opening, alongside]);
    for (const line of ours) expect(line, line).not.toMatch(/practising certificate|trust account|register (?:a|your|the) (?:firm|practice)|indemnity|bar council|legal profession act|guarantee/i);
  });
});

describe("the pilot and About say one thing about the fee, the first client and monthly support", () => {
  it("gives the fee timing once, so the hero, the fee section, the FAQ and the route on the form cannot drift", () => {
    const timing = "in writing after the first conversation";
    expect(pilot.feeBasis).toContain(timing);
    expect(feeStatement.basis).toContain(timing);
    // The two older phrasings are gone: the timing is the sequence the site shows (reply, call, written proposal).
    for (const line of [pilot.feeBasis, feeStatement.basis, ...(faqs.find((faq) => faq.question === "What does it cost?")?.answer ?? [])]) expect(line, line).not.toMatch(/before any work starts/i);
    expect(feeStatement.whyNoPrice).toBe("We do not publish a price yet.");
    // No hint that the price varies with the practice, and no vague "the pilot is new".
    expect(feeStatement.whyNoPrice).not.toMatch(/your practice|pilot is new|guess/i);
  });

  it("puts what a buyer asks first at the top of the FAQ", () => {
    expect(faqs[0]?.question).toBe("What does it cost?");
    expect(faqs[0]?.answer.join(" ")).toContain(feeStatement.basis);
    expect(faqs[0]?.answer.join(" ")).not.toMatch(/RM\s?\d/);
    const notOpen = faqs.find((faq) => /not open yet/i.test(faq.question));
    expect(notOpen?.answer, "the not-open-yet answer says where to say it").toContain(whereYouAre);
    expect(whereYouAre).toMatch(/Tell us on the form where you are/);
  });

  it("offers monthly support without a price structure and without a right to stop it", () => {
    const monthly = afterwards.find((route) => /monthly/i.test(route.title));
    expect(monthly?.detail).toBe("Optional monthly support for check-ins, adjustments, inducting new staff and taking on a second workflow. Quoted separately.");
    for (const route of afterwards) expect(JSON.stringify(route), route.title).not.toMatch(/fixed monthly|can stop|cancel|stop it|per month|a month/i);
    // The generated proposal repeats the same wording.
    const draft = buildDraft("proposal", { reference: "LG-TEST01", name: "A", firmName: "B", currentTools: "", mainProblem: "C", proposalFeeSen: null, proposalMonthlySen: null }, "Sender");
    expect(draft.body).toContain(monthly?.detail ?? "never");
    expect(draft.body).not.toMatch(/you can stop it/i);
  });

  it("does not claim every practice depends on memory, and says 'already use' about the account", () => {
    expect(pilot.problem).toMatch(/can depend on who remembers\.$/);
    expect(pilot.problem).not.toMatch(/\bdepends on who remembers/);
    expect(goodFit.join(" ")).toMatch(/already use a Microsoft 365 or Google Workspace account/);
    expect(goodFit.join(" ")).not.toMatch(/already have a Microsoft 365/);
  });

  it("names the full pilot at the first mention on About, and uses one string for the first-client sentence", () => {
    expect(about.noTestimonialsYet).toMatch(/^No firm has completed the Practice Operations Pilot yet, so there are no client stories to show\./);
    expect(about.noTestimonialsYet).toMatch(/only when a client has agreed to its being shown\.$/);
    expect(about.firstClient).toBe("No firm has completed the Practice Operations Pilot yet.");
    expect(about.notALawFirm).toMatch(/is business and support services\.$/);
    expect(about.purpose).not.toMatch(/\bgrow/i);
  });

  it("keeps the Cloak line to the owner's own words, with its caveat", () => {
    const cloak = otherServices.find((service) => service.name === "Cloak");
    expect(cloak?.detail).toContain("Runs locally, nothing is uploaded.");
    expect(cloak?.detail).toContain(proofContent.cloakCaveat);
    expect(cloak?.label).toBe("Available, in beta");
    expect(otherServices.find((service) => service.name === "Court Updates")?.label).toBe("Available");
    expect(otherServices.find((service) => service.name === "Litigation Academy")?.status).toBe("testing");
  });
});

describe("privacy notice, second review", () => {
  // Read afresh each time: a test below sets the registered details and the notice must follow them.
  const text = (id: string) => noticeSections().find((section) => section.id === id)?.paragraphs.join(" ") ?? "";

  it("says a record of the consent is kept, and calls the last section Security", () => {
    expect(text("consent")).toMatch(/We keep a record that you agreed: the date and time, the wording you saw and the version of this notice\./);
    const sections = noticeSections();
    const security = sections.find((section) => section.id === "security");
    expect(security?.heading).toBe("Security");
    expect(text("security")).toMatch(/can be read only by signed-in Lawgistics staff/);
    // It no longer implies that nobody but staff can reach the data: the host holds the database.
    expect(text("security")).toMatch(/hosting provider holds the database/);
    expect(text("security")).not.toMatch(/only signed-in Lawgistics staff can read\b/);
    expect(sections.map((section) => section.heading)).not.toContain("Keeping it safe");
  });

  it("names the registration number and address only once they are set, and never prints a blank or a placeholder", () => {
    expect(controllerDetails()).toEqual([]);
    expect(text("who")).not.toMatch(/registration number|registered address|\[|\bnull\b|undefined/i);

    const mutable = site as { legalEntity: string | null; registrationNumber: string | null; registeredAddress: string | null };
    const before = { ...mutable };
    try {
      mutable.registrationNumber = "202601000001 (000001-A)";
      expect(controllerDetails()).toEqual(["Our registration number is 202601000001 (000001-A)."]);
      mutable.legalEntity = "Example Sdn Bhd";
      mutable.registeredAddress = "1 Example Road, 50000 Kuala Lumpur";
      expect(text("who")).toContain('Example Sdn Bhd ("Lawgistics", "we") runs this website');
      expect(text("who")).toContain("Our registration number is 202601000001 (000001-A). Our registered address is 1 Example Road, 50000 Kuala Lumpur.");
      expect(launchItems().find((item) => item.id === "legal-entity")?.done).toBe(true);
    } finally {
      Object.assign(mutable, before);
    }
    expect(launchItems().find((item) => item.id === "legal-entity")?.done).toBe(false);
  });

  it("bumps the version when the wording changes, and keeps the word draft until a lawyer has reviewed it", () => {
    expect(privacy.version).toBe("2026-11-draft-3");
    const reviewed: boolean = confirmed.privacyNoticeReviewed;
    if (!reviewed) expect(privacy.version).toMatch(/draft/);
  });
});

describe("registered details and people, once supplied", () => {
  it("fills the proposal and the draft with the registration number and address, with bracketed fallbacks until then", () => {
    expect(proposalTemplate.body).toContain("Registration number: {{registrationNumber}}");
    expect(proposalTemplate.body).toContain("Registered address: {{registeredAddress}}");
    const source = { reference: "LG-TEST01", name: "A", firmName: "B", currentTools: "", mainProblem: "C", proposalFeeSen: null, proposalMonthlySen: null };
    const blank = buildDraft("proposal", source, "Sender", "2026-12-04");
    expect(blank.body).toContain("[REGISTRATION NUMBER]");
    expect(blank.body).toContain("[REGISTERED ADDRESS]");
    expect(openItems(blank.body)).toEqual(expect.arrayContaining(["[REGISTERED BUSINESS NAME]", "[REGISTRATION NUMBER]", "[REGISTERED ADDRESS]"]));

    const mutable = site as { legalEntity: string | null; registrationNumber: string | null; registeredAddress: string | null };
    const before = { ...mutable };
    try {
      Object.assign(mutable, { legalEntity: "Example Sdn Bhd", registrationNumber: "000001-A", registeredAddress: "1 Example Road, Kuala Lumpur" });
      const filled = buildDraft("proposal", source, "Sender", "2026-12-04");
      expect(filled.body).toContain("Prepared by: Sender, Example Sdn Bhd");
      expect(filled.body).toContain("Registration number: 000001-A");
      expect(filled.body).toContain("Registered address: 1 Example Road, Kuala Lumpur");
      expect(openItems(filled.body)).not.toContain("[REGISTRATION NUMBER]");
    } finally {
      Object.assign(mutable, before);
    }
  });

  it("names the first person as the reader of an enquiry only when there is one", () => {
    expect(people.length).toBe(0);
    expect(enquiryReader()).toBeNull();
    const list = people as Person[];
    list.push({ name: "Example Person", role: "Example role", bio: "A verified biography of more than twenty characters." });
    try {
      expect(enquiryReader()).toBe("Your enquiry is read by Example Person, Example role.");
      expect(launchItems().find((item) => item.id === "people")?.done).toBe(true);
    } finally {
      list.pop();
    }
    expect(enquiryReader()).toBeNull();
  });
});
