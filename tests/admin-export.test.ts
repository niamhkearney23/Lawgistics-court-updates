import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase } from "./helpers/db";
import {
  ENQUIRY_EXPORT_HEADER,
  REVENUE_EXPORT_HEADER,
  enquiryExportRow,
  exportFileName,
  furthestStageLabel,
  revenueExportRow,
} from "@/lib/admin-export";
import { toCsv } from "@/lib/csv";
import {
  addRevenue,
  changeStage,
  createEnquiry,
  getEnquiry,
  getEnquiryDetail,
  listEnquiries,
  listRevenueForExport,
  updatePipelineDetails,
  voidRevenue,
  type NewEnquiry,
} from "@/lib/enquiries";

let database: Awaited<ReturnType<typeof startTestDatabase>>;

const manual: NewEnquiry = {
  name: "Sample Person",
  firmName: "Example & Co (sample)",
  email: "sample.person@example.test",
  phone: "+60 12 000 0000",
  teamSize: "2-5",
  currentTools: "Outlook or Gmail; WhatsApp",
  mainProblem: "Enquiries arrive in three places.\nNobody owns the list.",
  timing: "1-3m",
  source: "referral",
  sourceDetail: "Met at a sample event",
  segment: "small_firm",
  consent: null,
  actor: "owner@localhost.test",
};

const column = (header: readonly string[], row: readonly string[], name: string): string | undefined => row[header.indexOf(name)];

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => {
  await database.stop();
});
beforeEach(async () => {
  await database.reset();
});

describe("the enquiries download", () => {
  it("has a heading for every cell", async () => {
    const created = await createEnquiry(manual);
    const enquiry = await getEnquiry(created.id);
    expect(enquiryExportRow(enquiry!)).toHaveLength(ENQUIRY_EXPORT_HEADER.length);
  });

  it("makes proposed and confirmed money impossible to confuse", () => {
    const money = ENQUIRY_EXPORT_HEADER.filter((name) => name.includes("RM"));
    expect(money).toEqual([
      "Proposed pilot fee (RM, not revenue)",
      "Proposed monthly support (RM, not revenue)",
      "Confirmed revenue received (RM)",
    ]);
  });

  it("writes labels, plain amounts and the furthest stage reached", async () => {
    const created = await createEnquiry(manual);
    let enquiry = (await getEnquiry(created.id))!;
    await changeStage(enquiry.id, enquiry.version, "proposal", { actor: "owner@localhost.test" });
    enquiry = (await getEnquiry(created.id))!;
    await updatePipelineDetails(
      enquiry.id,
      enquiry.version,
      {
        segment: "small_firm",
        owner: "Sample Owner",
        nextAction: "Send the proposal",
        nextActionOn: "2026-12-04",
        proposalFeeSen: 450_000,
        proposalMonthlySen: 60_050,
        proposalSentOn: "2026-12-01",
      },
      "owner@localhost.test",
    );
    enquiry = (await getEnquiry(created.id))!;
    await changeStage(enquiry.id, enquiry.version, "closed", { actor: "owner@localhost.test", closedReason: "Chose to wait a year" });
    await addRevenue(created.id, "owner@localhost.test", { receivedOn: "2026-12-02", amountSen: 125_000, kind: "pilot_fee", reference: "INV-1", note: "" });

    const row = enquiryExportRow((await getEnquiry(created.id))!);
    const cell = (name: string) => column(ENQUIRY_EXPORT_HEADER, row, name);
    expect(cell("Reference")).toBe(created.reference);
    expect(cell("Created (Malaysia time)")).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(cell("Team size")).toBe("2 to 5 people");
    expect(cell("Timing")).toBe("In 1 to 3 months");
    expect(cell("Source")).toBe("Referral");
    expect(cell("Source detail")).toBe("Met at a sample event");
    expect(cell("Segment")).toBe("Owner of a small firm");
    expect(cell("Stage")).toBe("Closed / Not proceeding");
    expect(cell("Furthest stage reached")).toBe("Proposal");
    expect(cell("Closed reason")).toBe("Chose to wait a year");
    expect(cell("Owner")).toBe("Sample Owner");
    expect(cell("Next action date")).toBe("2026-12-04");
    expect(cell("Proposed pilot fee (RM, not revenue)")).toBe("4500.00");
    expect(cell("Proposed monthly support (RM, not revenue)")).toBe("600.50");
    expect(cell("Proposal sent date")).toBe("2026-12-01");
    expect(cell("Confirmed revenue received (RM)")).toBe("1250.00");
    expect(cell("Consent recorded (UTC)")).toBe("no");
  });

  it("records the consent timestamp for a website enquiry and leaves empty money cells empty", async () => {
    const created = await createEnquiry({ ...manual, source: "website", consent: { wording: "I agree.", privacyNoticeVersion: "test-1" }, actor: "website" });
    const row = enquiryExportRow((await getEnquiry(created.id))!);
    const cell = (name: string) => column(ENQUIRY_EXPORT_HEADER, row, name);
    expect(cell("Consent recorded (UTC)")).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(cell("Proposed pilot fee (RM, not revenue)")).toBe("");
    expect(cell("Proposed monthly support (RM, not revenue)")).toBe("");
    expect(cell("Confirmed revenue received (RM)")).toBe("0.00");
    expect(cell("Furthest stage reached")).toBe("New enquiry");
  });

  it("survives hostile text: formulas are defused and line breaks stay inside one cell", async () => {
    await createEnquiry({ ...manual, firmName: '=HYPERLINK("http://example.test","x")', mainProblem: 'Line one\nLine "two", with a comma' });
    const csv = toCsv(ENQUIRY_EXPORT_HEADER, (await listEnquiries()).map(enquiryExportRow));
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain(`"'=HYPERLINK(""http://example.test"",""x"")"`);
    expect(csv).toContain('"Line one\nLine ""two"", with a comma"');
    // The phone number starts with "+", which a spreadsheet would read as a formula.
    expect(csv).toContain(",'+60 12 000 0000,");
    // One heading line and one record: the line break inside the quoted cell is not a new record.
    expect(csv.split("\r\n").filter((line) => line !== "")).toHaveLength(2);
  });

  it("names the furthest stage for every rank, and nothing for a rank that does not exist", () => {
    expect(furthestStageLabel(0)).toBe("New enquiry");
    expect(furthestStageLabel(6)).toBe("Completed");
    expect(furthestStageLabel(7)).toBe("");
    expect(furthestStageLabel(-1)).toBe("");
  });
});

describe("the revenue download", () => {
  it("lists every entry, voided ones included and marked", async () => {
    const created = await createEnquiry(manual);
    await addRevenue(created.id, "owner@localhost.test", { receivedOn: "2026-12-02", amountSen: 225_000, kind: "pilot_fee", reference: "INV-1", note: "First half" });
    await addRevenue(created.id, "owner@localhost.test", { receivedOn: "2026-12-03", amountSen: 99, kind: "other", reference: "", note: "" });
    const detail = await getEnquiryDetail(created.id);
    const mistake = detail!.revenue.find((entry) => entry.amountSen === 99)!;
    await voidRevenue(created.id, mistake.id, "colleague@localhost.test", "Typed in the wrong enquiry");

    const rows = (await listRevenueForExport()).map(revenueExportRow);
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row).toHaveLength(REVENUE_EXPORT_HEADER.length);

    const [kept, voided] = rows as [string[], string[]];
    const cell = (row: string[], name: string) => column(REVENUE_EXPORT_HEADER, row, name);
    expect(cell(kept, "Enquiry reference")).toBe(created.reference);
    expect(cell(kept, "Firm")).toBe("Example & Co (sample)");
    expect(cell(kept, "Date received")).toBe("2026-12-02");
    expect(cell(kept, "Amount received (RM)")).toBe("2250.00");
    expect(cell(kept, "Kind")).toBe("Pilot fee");
    expect(cell(kept, "Payment reference")).toBe("INV-1");
    expect(cell(kept, "Note")).toBe("First half");
    expect(cell(kept, "Recorded by")).toBe("owner@localhost.test");
    expect(cell(kept, "Recorded at (Malaysia time)")).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/);
    expect(cell(kept, "Voided")).toBe("no");
    expect(cell(kept, "Voided by")).toBe("");

    expect(cell(voided, "Amount received (RM)")).toBe("0.99");
    expect(cell(voided, "Kind")).toBe("Other");
    expect(cell(voided, "Voided")).toBe("yes");
    expect(cell(voided, "Voided by")).toBe("colleague@localhost.test");
    expect(cell(voided, "Void reason")).toBe("Typed in the wrong enquiry");
  });

  it("is only a heading line when nothing has been recorded", async () => {
    const csv = toCsv(REVENUE_EXPORT_HEADER, (await listRevenueForExport()).map(revenueExportRow));
    expect(csv.split("\r\n").filter((line) => line !== "")).toHaveLength(1);
  });
});

describe("the file name", () => {
  it("carries the kind and the date", () => {
    expect(exportFileName("enquiries", "2026-12-04")).toBe("lawgistics-enquiries-2026-12-04.csv");
    expect(exportFileName("revenue", "2026-12-04")).toBe("lawgistics-revenue-2026-12-04.csv");
  });
});
