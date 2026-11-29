import { describe, expect, it } from "vitest";
import * as home from "@/content/home";
import { launchItems } from "@/content/launch";
import { built, notYetTrue, os, planned, screenshots } from "@/content/os";
import { afterwards, deliverables, faqs, goodFit, inScope, notYet, outOfScope, patterns, pilot, responsibilities, timeline } from "@/content/pilot";
import { noticeSections, privacy } from "@/content/privacy";
import { otherServices, people, testimonials } from "@/content/proof";
import { site, standingDisclaimer } from "@/content/site";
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
  ...os.relationToPilot,
  ...built.flatMap((item) => [item.title, item.detail]),
  ...planned.flatMap((item) => [item.title, item.detail]),
  ...otherServices.flatMap((item) => [item.name, item.detail, item.label]),
  ...noticeSections().flatMap((section) => [section.heading, ...section.paragraphs, ...(section.items ?? [])]),
  standingDisclaimer,
];

describe("what the site is allowed to say", () => {
  it("publishes no price", () => {
    for (const line of publicCopy) expect(line, line).not.toMatch(/RM\s?\d|\bMYR\b|ringgit \d/i);
  });

  it("uses none of the phrases the brief rules out, and no em dashes", () => {
    const banned = /revolutionis|transform your|unlock|seamless|empower|cutting-edge|leverage|streamline|game-chang|supercharge|in today's|guarantee[sd]? (?:confidential|compliance|results)|pdpa[- ]compliant|bar council[- ]compliant|bank-level|award-winning|trusted by|world-class/i;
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
      /revolutionis|transform|unlock|seamless|empower|cutting-edge|leverage|streamline|supercharge|game-chang|next-level|in today's|guarantee|award-winning|trusted by|world-class|bank-level|pdpa[- ]compliant/i;
    for (const line of homeCopy) {
      expect(line, line).not.toMatch(/RM\s?\d|\bMYR\b|ringgit \d/i);
      expect(line, line).not.toMatch(banned);
      expect(line.includes(String.fromCharCode(0x2014)), `em dash in: ${line}`).toBe(false);
      expect(line, line).not.toMatch(/!/);
    }
  });

  it("does not say the pilot leads to, or prepares for, Lawgistics OS", () => {
    const text = homeCopy.join(" ").toLowerCase();
    expect(text).not.toMatch(/groundwork|if you join later|route into the software/);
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
