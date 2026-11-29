import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestDatabase } from "./helpers/db";
import { privacy } from "@/content/privacy";
import { closeDatabase } from "@/lib/db";
import { listEnquiries } from "@/lib/enquiries";
import { HONEYPOT_FIELD, receiveEnquiry, wasRecentlyReceived } from "@/lib/intake";

let database: Awaited<ReturnType<typeof startTestDatabase>>;

const good = {
  name: "Aisha Rahman",
  firmName: "Rahman Chambers",
  email: "aisha@example.test",
  phone: "",
  teamSize: "setting_up",
  tools: ["email", "whatsapp"],
  toolsOther: "",
  mainProblem: "I open in March and want intake settled before the first client.",
  timing: "1-3m",
  consent: "yes",
  [HONEYPOT_FIELD]: "",
  sourceDetail: "utm_source=newsletter",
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

describe("receiving an enquiry from the public form", () => {
  it("says it was received only once the row is in the database, with consent recorded", async () => {
    const result = await receiveEnquiry(good, { address: "203.0.113.10" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [saved] = await listEnquiries();
    expect(saved?.reference).toBe(result.reference);
    expect(saved?.source).toBe("website");
    expect(saved?.sourceDetail).toBe("utm_source=newsletter");
    expect(saved?.segment).toBe("setting_up");
    expect(saved?.currentTools).toBe("Outlook or Gmail; WhatsApp");
    expect(saved?.consentWording).toBe(privacy.consentWording);
    expect(saved?.privacyNoticeVersion).toBe(privacy.version);
    expect(saved?.consentAt).not.toBeNull();
    expect(await wasRecentlyReceived(result.reference)).toBe(true);
  });

  it("saves nothing and explains each problem when answers are missing", async () => {
    const result = await receiveEnquiry({ ...good, email: "not-an-email", consent: "" }, { address: "203.0.113.10" });
    expect(result).toMatchObject({ ok: false, reason: "invalid", message: "2 answers need attention before this can be sent." });
    if (result.ok || result.reason !== "invalid") return;
    expect(Object.keys(result.errors).sort()).toEqual(["consent", "email"]);
    expect(await listEnquiries()).toEqual([]);
  });

  it("refuses a submission that filled the hidden field, without touching the database", async () => {
    const result = await receiveEnquiry({ ...good, [HONEYPOT_FIELD]: "https://spam.example" }, { address: "203.0.113.10" });
    expect(result).toMatchObject({ ok: false, reason: "automated" });
    expect(await listEnquiries()).toEqual([]);
  });

  it("stops a burst from one address after five in an hour, and still serves other addresses", async () => {
    for (let index = 0; index < 5; index += 1) {
      expect((await receiveEnquiry({ ...good, email: `person${index}@example.test` }, { address: "203.0.113.50" })).ok).toBe(true);
    }
    const sixth = await receiveEnquiry({ ...good, email: "person6@example.test" }, { address: "203.0.113.50" });
    expect(sixth).toMatchObject({ ok: false, reason: "busy" });
    expect((await receiveEnquiry(good, { address: "203.0.113.51" })).ok).toBe(true);
    expect((await listEnquiries()).length).toBe(6);
  });

  it("never stores the caller's network address", async () => {
    await receiveEnquiry(good, { address: "203.0.113.77" });
    const { query } = await import("@/lib/db");
    const buckets = await query<{ bucket: string }>("SELECT bucket FROM rate_limits");
    expect(buckets.length).toBeGreaterThan(0);
    for (const row of buckets) expect(row.bucket).not.toContain("203.0.113.77");
  });

  it("does not claim success when the database cannot be reached", async () => {
    const url = process.env.DATABASE_URL;
    await closeDatabase();
    process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none";
    try {
      const result = await receiveEnquiry(good, { address: "203.0.113.10" });
      expect(result).toMatchObject({ ok: false, reason: "unavailable" });
      if (!result.ok) expect(result.message).toContain("nothing has been sent");
    } finally {
      await closeDatabase();
      process.env.DATABASE_URL = url;
    }
    expect(await listEnquiries()).toEqual([]);
  });

  it("does not claim success when no database is configured at all", async () => {
    const url = process.env.DATABASE_URL;
    await closeDatabase();
    delete process.env.DATABASE_URL;
    try {
      expect(await receiveEnquiry(good, { address: "203.0.113.10" })).toMatchObject({ ok: false, reason: "unavailable" });
    } finally {
      process.env.DATABASE_URL = url;
    }
  });

  it("only confirms references that really exist", async () => {
    expect(await wasRecentlyReceived("LG-ZZZZZZ")).toBe(false);
    expect(await wasRecentlyReceived("LG-123")).toBe(false);
    expect(await wasRecentlyReceived("'; DROP TABLE enquiries;--")).toBe(false);
  });
});
