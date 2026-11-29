import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase } from "./helpers/db";
import {
  EnquiryNotFoundError,
  HasConfirmedRevenueError,
  StaleEnquiryError,
  addNote,
  addRevenue,
  changeStage,
  createEnquiry,
  deleteEnquiry,
  getEnquiry,
  getEnquiryDetail,
  listEnquiries,
  listRevenueForExport,
  saveDraft,
  updatePipelineDetails,
  voidRevenue,
  type NewEnquiry,
} from "@/lib/enquiries";
import { summarise } from "@/lib/summary";

let database: Awaited<ReturnType<typeof startTestDatabase>>;

const base: NewEnquiry = {
  name: "Test Person",
  firmName: "Example & Co (test)",
  email: "person@example.test",
  phone: "",
  teamSize: "2-5",
  currentTools: "Outlook or Gmail; WhatsApp",
  mainProblem: "New matters arrive by WhatsApp and nobody records them until the first invoice.",
  timing: "1-3m",
  source: "website",
  sourceDetail: "/pilot",
  segment: "small_firm",
  consent: { wording: "I agree.", privacyNoticeVersion: "test-1" },
  actor: "website",
};

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => {
  await database.stop();
});
beforeEach(async () => {
  await database.reset();
});

describe("saving an enquiry", () => {
  it("returns a reference only after the row exists, with consent and a first timeline entry", async () => {
    const created = await createEnquiry(base);
    expect(created.reference).toMatch(/^LG-[2-9A-HJ-NP-Z]{6}$/);
    const detail = await getEnquiryDetail(created.id);
    expect(detail?.enquiry.stage).toBe("new");
    expect(detail?.enquiry.consentAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(detail?.enquiry.consentWording).toBe("I agree.");
    expect(detail?.events.map((event) => event.kind)).toEqual(["created"]);
  });

  it("records no consent for an enquiry typed in by staff", async () => {
    const created = await createEnquiry({ ...base, source: "referral", consent: null, actor: "staff@example.test" });
    const enquiry = await getEnquiry(created.id);
    expect(enquiry?.consentAt).toBeNull();
    expect(enquiry?.source).toBe("referral");
  });

  it("keeps text exactly as given, including characters that would break naive SQL", async () => {
    const nasty = "Robert'); DROP TABLE enquiries;-- \u{1F600} <script>alert(1)</script>";
    const created = await createEnquiry({ ...base, name: nasty, mainProblem: nasty });
    const enquiry = await getEnquiry(created.id);
    expect(enquiry?.name).toBe(nasty);
    expect(enquiry?.mainProblem).toBe(nasty);
    expect((await listEnquiries()).length).toBe(1);
  });

  it("lists other enquiries from the same email address", async () => {
    const first = await createEnquiry(base);
    const second = await createEnquiry({ ...base, email: "PERSON@example.test" });
    const detail = await getEnquiryDetail(second.id);
    expect(detail?.sameEmail.map((other) => other.id)).toEqual([first.id]);
  });
});

describe("working an enquiry through the pipeline", () => {
  it("moves through stages, remembers how far it got, and requires the current version", async () => {
    const { id } = await createEnquiry(base);
    await changeStage(id, 1, "qualified", { actor: "a@example.test" });
    await changeStage(id, 2, "discovery", { actor: "a@example.test" });
    await changeStage(id, 3, "proposal", { actor: "a@example.test" });
    await expect(changeStage(id, 3, "pilot_agreed", { actor: "b@example.test" })).rejects.toBeInstanceOf(StaleEnquiryError);
    await changeStage(id, 4, "closed", { actor: "a@example.test", closedReason: "Chose to wait a year." });
    const detail = await getEnquiryDetail(id);
    expect(detail?.enquiry.stage).toBe("closed");
    expect(detail?.enquiry.closedReason).toBe("Chose to wait a year.");
    expect(detail?.enquiry.furthestRank).toBe(3);
    const stageEvents = detail?.events.filter((event) => event.kind === "stage") ?? [];
    expect(stageEvents.map((event) => `${event.fromStage}>${event.toStage}`)).toEqual([
      "proposal>closed",
      "discovery>proposal",
      "qualified>discovery",
      "new>qualified",
    ]);
  });

  it("lets a mis-click be corrected without inflating the measures", async () => {
    const { id } = await createEnquiry(base);
    await changeStage(id, 1, "proposal", { actor: "a@example.test" });
    await changeStage(id, 2, "qualified", { actor: "a@example.test", correction: true });
    const enquiry = await getEnquiry(id);
    expect(enquiry?.furthestRank).toBe(1);
    expect(enquiry?.closedReason).toBe("");
  });

  it("saves working details, logs what changed, and refuses a stale edit", async () => {
    const { id } = await createEnquiry(base);
    await updatePipelineDetails(
      id,
      1,
      {
        segment: "small_firm",
        owner: "Aisha",
        nextAction: "Book discovery call",
        nextActionOn: "2026-12-10",
        proposalFeeSen: 450_000,
        proposalMonthlySen: null,
        proposalSentOn: null,
      },
      "a@example.test",
    );
    const detail = await getEnquiryDetail(id);
    expect(detail?.enquiry.nextActionOn).toBe("2026-12-10");
    expect(detail?.enquiry.proposalFeeSen).toBe(450_000);
    expect(detail?.enquiry.version).toBe(2);
    expect(detail?.events[0]?.body).toContain("Proposed pilot fee: RM 4,500.00");
    await expect(
      updatePipelineDetails(
        id,
        1,
        { segment: "other", owner: "", nextAction: "", nextActionOn: null, proposalFeeSen: null, proposalMonthlySen: null, proposalSentOn: null },
        "b@example.test",
      ),
    ).rejects.toBeInstanceOf(StaleEnquiryError);
  });

  it("adds notes in order and rejects a note on a missing enquiry", async () => {
    const { id } = await createEnquiry(base);
    await addNote(id, "a@example.test", "Spoke briefly. Wants a call next week.");
    await addNote(id, "a@example.test", "Second note\nwith a line break.");
    const detail = await getEnquiryDetail(id);
    expect(detail?.events.filter((event) => event.kind === "note").map((event) => event.body)).toEqual([
      "Second note\nwith a line break.",
      "Spoke briefly. Wants a call next week.",
    ]);
    await expect(addNote("00000000-0000-4000-8000-000000000000", "a@example.test", "x")).rejects.toBeInstanceOf(EnquiryNotFoundError);
  });
});

describe("proposed value and confirmed revenue", () => {
  it("keeps them apart: a proposal is not revenue until money is recorded as received", async () => {
    const { id } = await createEnquiry(base);
    await changeStage(id, 1, "proposal", { actor: "a@example.test" });
    await updatePipelineDetails(
      id,
      2,
      { segment: "small_firm", owner: "", nextAction: "", nextActionOn: null, proposalFeeSen: 600_000, proposalMonthlySen: 80_000, proposalSentOn: "2026-12-01" },
      "a@example.test",
    );
    let summary = summarise(await listEnquiries(), "2026-12-02");
    expect(summary.openProposalFeeSen).toBe(600_000);
    expect(summary.confirmedRevenueSen).toBe(0);
    expect(summary.paidPilots).toBe(0);
    expect(summary.proposalsSent).toBe(1);

    await changeStage(id, 3, "pilot_agreed", { actor: "a@example.test" });
    await addRevenue(id, "a@example.test", { receivedOn: "2026-12-15", amountSen: 300_000, kind: "pilot_fee", reference: "INV-001", note: "First half" });
    summary = summarise(await listEnquiries(), "2026-12-16");
    expect(summary.openProposalFeeSen).toBe(0);
    expect(summary.agreedFeeSen).toBe(600_000);
    expect(summary.confirmedRevenueSen).toBe(300_000);
    expect(summary.paidPilots).toBe(1);
  });

  it("voids an entry instead of deleting it, and stops counting it", async () => {
    const { id } = await createEnquiry(base);
    await addRevenue(id, "a@example.test", { receivedOn: "2026-12-15", amountSen: 123_456, kind: "pilot_fee", reference: "", note: "" });
    const before = await getEnquiryDetail(id);
    const entry = before?.revenue[0];
    expect(entry?.amountSen).toBe(123_456);
    await voidRevenue(id, entry!.id, "a@example.test", "Entered against the wrong firm.");
    const after = await getEnquiryDetail(id);
    expect(after?.revenue[0]?.voidedAt).not.toBeNull();
    expect(after?.enquiry.confirmedRevenueSen).toBe(0);
    expect(after?.events[0]?.body).toContain("Voided the entry of RM 1,234.56 dated 2026-12-15: Entered against the wrong firm.");
    await expect(voidRevenue(id, entry!.id, "a@example.test", "again")).rejects.toBeInstanceOf(EnquiryNotFoundError);
    expect((await listRevenueForExport()).length).toBe(1);
  });

  it("refuses to delete an enquiry with confirmed revenue, and deletes one without", async () => {
    const paid = await createEnquiry(base);
    await addRevenue(paid.id, "a@example.test", { receivedOn: "2026-12-15", amountSen: 100, kind: "other", reference: "", note: "" });
    await expect(deleteEnquiry(paid.id)).rejects.toBeInstanceOf(HasConfirmedRevenueError);
    expect(await getEnquiry(paid.id)).not.toBeNull();

    const unpaid = await createEnquiry({ ...base, email: "other@example.test" });
    await addNote(unpaid.id, "a@example.test", "note");
    await saveDraft(unpaid.id, "follow_up", "Subject", "Body", "a@example.test");
    await deleteEnquiry(unpaid.id);
    expect(await getEnquiry(unpaid.id)).toBeNull();
    await expect(deleteEnquiry(unpaid.id)).rejects.toBeInstanceOf(EnquiryNotFoundError);
  });

  it("deletes an enquiry whose only revenue entries were voided", async () => {
    const { id } = await createEnquiry(base);
    await addRevenue(id, "a@example.test", { receivedOn: "2026-12-15", amountSen: 100, kind: "other", reference: "", note: "" });
    const detail = await getEnquiryDetail(id);
    await voidRevenue(id, detail!.revenue[0]!.id, "a@example.test", "Mistake");
    await deleteEnquiry(id);
    expect(await getEnquiry(id)).toBeNull();
  });
});

describe("drafts", () => {
  it("keeps one editable draft of each kind per enquiry", async () => {
    const { id } = await createEnquiry(base);
    await saveDraft(id, "proposal", "Proposal", "First version", "a@example.test");
    await saveDraft(id, "proposal", "Proposal", "Second version", "b@example.test");
    const detail = await getEnquiryDetail(id);
    expect(detail?.drafts.proposal?.body).toBe("Second version");
    expect(detail?.drafts.proposal?.updatedBy).toBe("b@example.test");
    expect(detail?.drafts.follow_up).toBeUndefined();
    await expect(saveDraft("00000000-0000-4000-8000-000000000000", "proposal", "", "", "a")).rejects.toBeInstanceOf(EnquiryNotFoundError);
  });
});

describe("the stage an enquiry is already at", () => {
  it("is left alone, except that the reason for closing can be corrected", async () => {
    const { id } = await createEnquiry(base);
    expect(await changeStage(id, 1, "new", { actor: "a@example.test" })).toBe("unchanged");
    expect(await changeStage(id, 1, "closed", { actor: "a@example.test", closedReason: "No budget" })).toBe("moved");
    expect(await changeStage(id, 2, "closed", { actor: "a@example.test", closedReason: "No budget" })).toBe("unchanged");
    expect(await changeStage(id, 2, "closed", { actor: "a@example.test", closedReason: "No budget until next year" })).toBe("reason-updated");
    const detail = await getEnquiryDetail(id);
    expect(detail?.enquiry.closedReason).toBe("No budget until next year");
    expect(detail?.enquiry.version).toBe(3);
    expect(detail?.events[0]?.body).toBe("Reason for closing: No budget until next year");
  });
});
