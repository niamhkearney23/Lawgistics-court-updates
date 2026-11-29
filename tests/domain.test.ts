import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";
import { daysBetween, formatCalendarDay, formatDayTime, todayInMalaysia } from "@/lib/format";
import { formatRinggit, parseRinggit, senToPlain } from "@/lib/money";
import { STAGES, nextStage, segmentFromTeamSize, stageRank } from "@/lib/pipeline";
import { actionUrgency, summarise, type SummaryEnquiry } from "@/lib/summary";
import {
  describeTools,
  fieldErrors,
  formToObject,
  manualEnquirySchema,
  pipelineDetailsSchema,
  publicEnquirySchema,
  revenueSchema,
  stageChangeSchema,
} from "@/lib/validation";

describe("pipeline stages", () => {
  it("are exactly the eight agreed, in order", () => {
    expect(STAGES.map((stage) => stage.label)).toEqual([
      "New enquiry",
      "Qualified",
      "Discovery",
      "Proposal",
      "Pilot agreed",
      "Active",
      "Completed",
      "Closed / Not proceeding",
    ]);
  });

  it("advance one step at a time and stop at completed", () => {
    expect(nextStage("new")).toBe("qualified");
    expect(nextStage("active")).toBe("completed");
    expect(nextStage("completed")).toBeNull();
    expect(nextStage("closed")).toBeNull();
    expect(stageRank("closed")).toBe(-1);
  });

  it("guesses the segment from the team size", () => {
    expect(segmentFromTeamSize("setting_up")).toBe("setting_up");
    expect(segmentFromTeamSize("2-5")).toBe("small_firm");
    expect(segmentFromTeamSize("16+")).toBe("unknown");
  });
});

describe("money", () => {
  it("reads amounts the way people type them", () => {
    expect(parseRinggit("4500")).toBe(450_000);
    expect(parseRinggit("4,500.5")).toBe(450_050);
    expect(parseRinggit(" RM 4 500.05 ")).toBe(450_005);
    expect(parseRinggit("")).toBeNull();
    expect(parseRinggit("0.1")).toBe(10);
  });

  it("rejects what is not an amount", () => {
    for (const bad of ["abc", "-5", "1.234", "1e5", "4500.", "99999999999", "=1+1"]) expect(parseRinggit(bad)).toBeUndefined();
  });

  it("formats without floating-point surprises", () => {
    expect(formatRinggit(450_050)).toBe("RM 4,500.50");
    expect(formatRinggit(5)).toBe("RM 0.05");
    expect(formatRinggit(123_456_789)).toBe("RM 1,234,567.89");
    expect(formatRinggit(null)).toBe("–");
    expect(senToPlain(450_005)).toBe("4500.05");
    expect(senToPlain(null)).toBe("");
  });
});

describe("CSV export", () => {
  it("neutralises cells a spreadsheet would run as a formula", () => {
    expect(csvCell("=HYPERLINK(\"http://evil.test\")")).toBe("\"'=HYPERLINK(\"\"http://evil.test\"\")\"");
    expect(csvCell("+60123456789")).toBe("'+60123456789");
    expect(csvCell("-cmd")).toBe("'-cmd");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tx")).toBe("'\tx");
  });

  it("quotes commas, quotes and line breaks, and leaves numbers alone", () => {
    expect(csvCell("Tan, Lee & Co")).toBe("\"Tan, Lee & Co\"");
    expect(csvCell("line one\nline two")).toBe("\"line one\nline two\"");
    expect(csvCell(-4500.5)).toBe("-4500.5");
    expect(csvCell(null)).toBe("");
  });

  it("writes a header, CRLF line ends and a byte-order mark for Excel", () => {
    expect(toCsv(["a", "b"], [["1", "2"]])).toBe(`${String.fromCharCode(0xfeff)}a,b\r\n1,2\r\n`);
  });
});

describe("dates", () => {
  it("uses the Malaysian calendar day", () => {
    expect(todayInMalaysia(new Date("2026-12-04T17:30:00Z"))).toBe("2026-12-05");
    expect(todayInMalaysia(new Date("2026-12-04T15:59:00Z"))).toBe("2026-12-04");
    expect(formatDayTime("2026-12-04T17:30:00Z")).toBe("5 Dec 2026, 01:30");
    expect(formatCalendarDay("2026-12-04")).toBe("4 Dec 2026");
    expect(daysBetween("2026-12-04", "2026-12-01")).toBe(-3);
  });
});

describe("public enquiry form", () => {
  const good = {
    name: "  Aisha   Rahman ",
    firmName: "Rahman Chambers",
    email: " Aisha@Example.TEST ",
    phone: "+60 12-345 6789",
    teamSize: "solo",
    tools: ["email", "whatsapp"],
    toolsOther: "Clio trial",
    mainProblem: "I lose track of which enquiries became files.",
    timing: "now",
    consent: "yes",
  };

  it("accepts a complete submission and tidies it", () => {
    const parsed = publicEnquirySchema.parse(good);
    expect(parsed.name).toBe("Aisha Rahman");
    expect(parsed.email).toBe("aisha@example.test");
    expect(describeTools(parsed.tools, parsed.toolsOther)).toBe("Outlook or Gmail; WhatsApp; Clio trial");
  });

  it("allows the phone number to be left out", () => {
    expect(publicEnquirySchema.parse({ ...good, phone: "" }).phone).toBe("");
  });

  it("explains each missing or invalid answer", () => {
    const result = publicEnquirySchema.safeParse({ ...good, name: "", email: "nope", phone: "call me", teamSize: "", mainProblem: "help", timing: "soon", consent: "" });
    expect(result.success).toBe(false);
    if (result.success) return;
    const errors = fieldErrors(result.error);
    expect(Object.keys(errors).sort()).toEqual(["consent", "email", "mainProblem", "name", "phone", "teamSize", "timing"]);
    expect(errors.consent).toMatch(/agreement/);
  });

  it("refuses consent that is anything other than an explicit yes", () => {
    for (const consent of ["", "no", "on", undefined]) expect(publicEnquirySchema.safeParse({ ...good, consent }).success).toBe(false);
  });

  it("rejects unknown tools and oversized text", () => {
    expect(publicEnquirySchema.safeParse({ ...good, tools: ["email", "mainframe"] }).success).toBe(false);
    expect(publicEnquirySchema.safeParse({ ...good, mainProblem: "x".repeat(2001) }).success).toBe(false);
    expect(publicEnquirySchema.safeParse({ ...good, name: "x".repeat(121) }).success).toBe(false);
  });

  it("strips control characters from single-line answers", () => {
    expect(publicEnquirySchema.parse({ ...good, firmName: "Rahman\r\nBcc: someone@example.test" }).firmName).toBe("Rahman Bcc: someone@example.test");
  });

  it("reads checkbox groups from form data", () => {
    const form = new FormData();
    form.append("name", "A");
    form.append("tools", "email");
    form.append("tools", "paper");
    form.append("$ACTION_ID_x", "ignored");
    expect(formToObject(form, ["tools"])).toEqual({ name: "A", tools: ["email", "paper"] });
    expect(formToObject(new FormData(), ["tools"])).toEqual({ tools: [] });
  });
});

describe("internal forms", () => {
  it("needs a reason to close and none otherwise", () => {
    expect(stageChangeSchema.safeParse({ stage: "closed", closedReason: "" }).success).toBe(false);
    expect(stageChangeSchema.safeParse({ stage: "closed", closedReason: "No budget this year" }).success).toBe(true);
    expect(stageChangeSchema.safeParse({ stage: "qualified" }).success).toBe(true);
    expect(stageChangeSchema.safeParse({ stage: "won" }).success).toBe(false);
  });

  it("turns typed amounts and dates into stored values", () => {
    const parsed = pipelineDetailsSchema.parse({
      segment: "small_firm",
      owner: "Aisha",
      nextAction: "Send proposal",
      nextActionOn: "2026-12-10",
      proposalFee: "6,000",
      proposalMonthly: "",
      proposalSentOn: "",
    });
    expect(parsed.proposalFee).toBe(600_000);
    expect(parsed.proposalMonthly).toBeNull();
    expect(parsed.nextActionOn).toBe("2026-12-10");
    expect(parsed.proposalSentOn).toBeNull();
    expect(pipelineDetailsSchema.safeParse({ segment: "small_firm", nextActionOn: "2026-02-30", proposalFee: "", proposalMonthly: "", proposalSentOn: "" }).success).toBe(false);
    expect(pipelineDetailsSchema.safeParse({ segment: "small_firm", nextActionOn: "", proposalFee: "lots", proposalMonthly: "", proposalSentOn: "" }).success).toBe(false);
  });

  it("requires confirmed revenue to be a positive amount on a real date", () => {
    expect(revenueSchema.parse({ receivedOn: "2026-12-15", amount: "3000", kind: "pilot_fee" }).amount).toBe(300_000);
    expect(revenueSchema.safeParse({ receivedOn: "2026-12-15", amount: "0", kind: "pilot_fee" }).success).toBe(false);
    expect(revenueSchema.safeParse({ receivedOn: "2026-12-15", amount: "", kind: "pilot_fee" }).success).toBe(false);
    expect(revenueSchema.safeParse({ receivedOn: "soon", amount: "10", kind: "pilot_fee" }).success).toBe(false);
  });

  it("does not let a hand-entered enquiry claim to come from the website", () => {
    const manual = { name: "Lee", firmName: "Lee & Partners", email: "lee@example.test", phone: "", teamSize: "6-15", mainProblem: "Intake", timing: "exploring", source: "website" };
    expect(manualEnquirySchema.safeParse(manual).success).toBe(false);
    expect(manualEnquirySchema.safeParse({ ...manual, source: "referral" }).success).toBe(true);
  });
});

describe("pipeline summary", () => {
  const blank: SummaryEnquiry = {
    stage: "new",
    furthestRank: 0,
    nextActionOn: null,
    proposalFeeSen: null,
    proposalMonthlySen: null,
    proposalSentOn: null,
    confirmedRevenueSen: 0,
    confirmedPilotFeeSen: 0,
  };

  it("counts conversations, proposals and paid pilots by how far each enquiry got", () => {
    const summary = summarise(
      [
        blank,
        { ...blank, stage: "discovery", furthestRank: 2, nextActionOn: "2026-12-01" },
        { ...blank, stage: "proposal", furthestRank: 3, proposalFeeSen: 500_000, nextActionOn: "2026-12-04" },
        { ...blank, stage: "closed", furthestRank: 3, proposalFeeSen: 700_000 },
        { ...blank, stage: "active", furthestRank: 5, proposalFeeSen: 600_000, confirmedRevenueSen: 300_000, confirmedPilotFeeSen: 300_000, nextActionOn: "2026-12-20" },
      ],
      "2026-12-04",
    );
    expect(summary.total).toBe(5);
    expect(summary.byStage.closed).toBe(1);
    expect(summary.discoveryConversations).toBe(4);
    expect(summary.proposalsSent).toBe(3);
    expect(summary.pilotsAgreed).toBe(1);
    expect(summary.paidPilots).toBe(1);
    expect(summary.openProposalFeeSen).toBe(500_000);
    expect(summary.openProposalCount).toBe(1);
    expect(summary.agreedFeeSen).toBe(600_000);
    expect(summary.confirmedRevenueSen).toBe(300_000);
    expect(summary.overdueActions).toBe(1);
    expect(summary.dueTodayActions).toBe(1);
    expect(summary.noNextAction).toBe(1);
  });

  it("labels how pressing a next action is", () => {
    expect(actionUrgency({ stage: "new", nextActionOn: "2026-12-03" }, "2026-12-04")).toBe("overdue");
    expect(actionUrgency({ stage: "new", nextActionOn: "2026-12-04" }, "2026-12-04")).toBe("today");
    expect(actionUrgency({ stage: "new", nextActionOn: "2026-12-09" }, "2026-12-04")).toBe("soon");
    expect(actionUrgency({ stage: "new", nextActionOn: null }, "2026-12-04")).toBe("none");
    expect(actionUrgency({ stage: "closed", nextActionOn: "2026-12-01" }, "2026-12-04")).toBe("done");
  });
});
