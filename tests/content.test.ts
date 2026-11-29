import { describe, expect, it } from "vitest";
import * as home from "@/content/home";
import { confirmed, launchItems } from "@/content/launch";
import * as osContent from "@/content/os";
import { built, notYetTrue, os, planned, screenshots } from "@/content/os";
import * as pilotContent from "@/content/pilot";
import { afterwards, deliverables, faqs, goodFit, inScope, notYet, outOfScope, patterns, pilot, responsibilities, timeline } from "@/content/pilot";
import { noticeSections, privacy } from "@/content/privacy";
import * as proofContent from "@/content/proof";
import { about, activities, otherServices, people, testimonials } from "@/content/proof";
import { site, standingDisclaimer } from "@/content/site";
import * as templatesContent from "@/content/templates";
import { followUpTemplate, proposalTemplate } from "@/content/templates";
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
      expect(line, line).not.toMatch(/!/);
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
  it("starts with the blocking facts open, because none has been supplied", () => {
    const items = launchItems();
    const open = items.filter((item) => item.blocking && !item.done).map((item) => item.id);
    for (const id of ["legal-entity", "offer", "people", "privacy-review", "regulatory", "os-wording"]) expect(open).toContain(id);
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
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
    expect(home.practiceStages.find((stage) => stage.id === "growth")?.today.detail).toContain(proofContent.courtUpdatesCaveat);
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
    for (const link of links) expect(link.href, link.label).toMatch(/^(\/(pilot|os|about|discuss|privacy)|https:\/\/lawgistics\.my\/[a-z-]+)$/);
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
    if (testimonials.length === 0) expect(about.noTestimonialsYet).toMatch(/^No firm has completed the pilot yet\b/);
    expect(about.noShare).not.toMatch(/we are paid/i);
  });
});
