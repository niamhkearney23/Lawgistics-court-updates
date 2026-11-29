import { describe, expect, it } from "vitest";
import { buildDraft, mailtoLink, openItems, type DraftSource } from "@/lib/drafts";
import { deliverables, outOfScope } from "@/content/pilot";

const enquiry: DraftSource = {
  reference: "LG-7K3M9Q",
  name: "Aisha Rahman",
  firmName: "Rahman Chambers",
  currentTools: "Outlook or Gmail; WhatsApp",
  mainProblem: "New matters arrive by WhatsApp and nobody records them until the first invoice.",
  proposalFeeSen: null,
  proposalMonthlySen: null,
};

describe("follow-up draft", () => {
  const draft = buildDraft("follow_up", enquiry, "Sam Lee", "2026-12-04");

  it("addresses the person, quotes what they said and leaves the judgement calls to a human", () => {
    expect(draft.subject).toBe("Your enquiry to Lawgistics (LG-7K3M9Q)");
    expect(draft.body).toContain("Dear Aisha Rahman,");
    expect(draft.body).toContain('"New matters arrive by WhatsApp and nobody records them until the first invoice."');
    expect(draft.body).toContain("Outlook or Gmail; WhatsApp");
    expect(draft.body).toContain("Sam Lee");
    expect(draft.body).not.toMatch(/\{\{|\}\}/);
    expect(openItems(draft.body).length).toBe(3);
  });

  it("asks about tools when none were given", () => {
    const body = buildDraft("follow_up", { ...enquiry, currentTools: "" }, "Sam Lee").body;
    expect(body).toContain("which tools you rely on day to day");
  });
});

describe("proposal draft", () => {
  it("describes the same pilot the site sells, and never invents a fee", () => {
    const draft = buildDraft("proposal", enquiry, "Sam Lee", "2026-12-04");
    for (const item of deliverables) expect(draft.body).toContain(item.title);
    for (const line of outOfScope) expect(draft.body).toContain(line);
    expect(draft.body).toContain("Date: 4 Dec 2026");
    expect(draft.body).toContain("Pilot fee: [FEE TO BE CONFIRMED], fixed.");
    expect(draft.body).toContain("[REGISTERED BUSINESS NAME]");
    expect(draft.body).toContain("does not share in, or take a commission on");
    expect(draft.body).not.toMatch(/\{\{|\}\}/);
    expect(openItems(draft.body).length).toBeGreaterThan(5);
  });

  it("uses the proposed values recorded on the enquiry", () => {
    const body = buildDraft("proposal", { ...enquiry, proposalFeeSen: 850_000, proposalMonthlySen: 90_000 }, "Sam Lee").body;
    expect(body).toContain("Pilot fee: RM 8,500.00, fixed.");
    expect(body).toContain("RM 900.00 a month");
  });

  it("treats braces typed by the enquirer as plain text", () => {
    const body = buildDraft("proposal", { ...enquiry, mainProblem: "We use {{contactEmail}} and {{nonexistent}} placeholders in our own templates." }, "Sam Lee").body;
    expect(body).toContain("{{contactEmail}} and {{nonexistent}}");
  });
});

describe("helpers", () => {
  it("finds the instructions still left in a draft, and ignores ordinary brackets", () => {
    expect(openItems("Fee: [FEE TO BE CONFIRMED]. See clause [3] and [sic]. Start [DATE].")).toEqual(["[FEE TO BE CONFIRMED]", "[DATE]"]);
    expect(openItems("Nothing left to do.")).toEqual([]);
  });

  it("builds a mailto link that survives awkward characters", () => {
    const link = mailtoLink("a@example.test", "Re: Tan & Co?", "Line one\nLine two & more");
    expect(link).toBe("mailto:a%40example.test?subject=Re%3A%20Tan%20%26%20Co%3F&body=Line%20one%0ALine%20two%20%26%20more");
  });
});
