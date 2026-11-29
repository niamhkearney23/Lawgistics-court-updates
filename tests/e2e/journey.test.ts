import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { BASE, SIGN_IN, closeBrowser, closeSql, horizontalOverflow, openPage, signIn, sql } from "./helpers";

/**
 * The whole journey this site exists for, in one run against a production build:
 * a visitor sends an enquiry, staff sign in, qualify it, propose, record money, export, and sign out.
 *
 * The tests in this file share state and run in order.
 */

const visitor = {
  name: "Sample Person",
  firm: "Example & Co (sample)",
  email: "sample.person@example.test",
  problem: "Enquiries arrive on three phones and we only find out when the client chases us a week later.",
};

let reference = "";
let enquiryPath = "";

afterAll(async () => {
  await closeBrowser();
  await closeSql();
});

async function fillEnquiryForm(page: Page, overrides: { email?: string; consent?: boolean } = {}): Promise<void> {
  await page.getByLabel("Your name").fill(visitor.name);
  await page.getByLabel(/Firm, or the name you plan to practise under/).fill(visitor.firm);
  await page.getByLabel("Work email").fill(overrides.email ?? visitor.email);
  await page.getByLabel("2 to 5 people").check();
  await page.getByLabel("WhatsApp", { exact: true }).check();
  await page.getByLabel("Paper files").check();
  await page.getByLabel(/What is the main thing you want fixed/).fill(visitor.problem);
  await page.getByLabel("In 1 to 3 months").check();
  if (overrides.consent ?? true) await page.getByLabel(/I agree that Lawgistics may keep the details/).check();
}

describe("a visitor sends an enquiry", () => {
  it("is told it was received only after it is in the database", async () => {
    const { context, page, problems } = await openPage({ mobile: true });
    await page.goto("/discuss?utm_source=e2e&utm_campaign=journey");
    expect(await horizontalOverflow(page)).toBe(0);
    await fillEnquiryForm(page);
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await page.waitForURL("**/discuss/received?ref=LG-*");
    reference = new URL(page.url()).searchParams.get("ref") ?? "";
    expect(reference).toMatch(/^LG-[2-9A-HJ-NP-Z]{6}$/);
    await expect.poll(() => page.locator("main").innerText()).toContain(reference);

    const rows = await sql<{ name: string; firm_name: string; stage: string; source: string; source_detail: string; consent_at: Date | null; current_tools: string; segment: string }>(
      "SELECT name, firm_name, stage, source, source_detail, consent_at, current_tools, segment FROM enquiries WHERE reference = $1",
      [reference],
    );
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ name: visitor.name, firm_name: visitor.firm, stage: "new", source: "website", current_tools: "WhatsApp; Paper files", segment: "small_firm" });
    expect(rows[0]?.source_detail).toContain("utm_source=e2e");
    expect(rows[0]?.consent_at).not.toBeNull();
    expect(problems).toEqual([]);
    await context.close();
  });

  it("is shown what to fix, with every answer kept, when something is missing", async () => {
    const { context, page } = await openPage();
    const before = await sql<{ count: string }>("SELECT count(*)::text AS count FROM enquiries");
    await page.goto("/discuss");
    await fillEnquiryForm(page, { email: "not-an-email", consent: false });
    // Browsers stop an invalid email before it is sent; switch that off to exercise the server's own checks.
    await page.locator("form").first().evaluate((form: HTMLFormElement) => form.setAttribute("novalidate", ""));
    await page.getByRole("button", { name: "Send enquiry" }).click();

    const alert = page.locator("main").getByRole("alert").first();
    await expect.poll(() => alert.isVisible()).toBe(true);
    expect(await alert.innerText()).toMatch(/2 answers need attention/);
    expect(new URL(page.url()).pathname).toBe("/discuss");
    expect(await page.getByLabel("Work email").getAttribute("aria-invalid")).toBe("true");
    // Nothing they typed has been thrown away.
    expect(await page.getByLabel("Your name").inputValue()).toBe(visitor.name);
    expect(await page.getByLabel(/What is the main thing you want fixed/).inputValue()).toBe(visitor.problem);
    expect(await page.getByLabel("2 to 5 people").isChecked()).toBe(true);
    expect(await page.getByLabel("Paper files").isChecked()).toBe(true);
    expect(await page.getByLabel("In 1 to 3 months").isChecked()).toBe(true);
    const after = await sql<{ count: string }>("SELECT count(*)::text AS count FROM enquiries");
    expect(after[0]?.count).toBe(before[0]?.count);
    await context.close();
  });

  it("can send the form with JavaScript switched off", async () => {
    const { context, page } = await openPage({ javaScript: false });
    await page.goto("/discuss");
    await fillEnquiryForm(page, { email: "no-script@example.test" });
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await page.waitForURL("**/discuss/received?ref=LG-*");
    const rows = await sql("SELECT 1 FROM enquiries WHERE email = $1", ["no-script@example.test"]);
    expect(rows.length).toBe(1);
    await context.close();
  });

  it("is never shown a confirmation for a reference that does not exist", async () => {
    const { context, page } = await openPage();
    for (const path of ["/discuss/received", "/discuss/received?ref=LG-ZZZZZZ", "/discuss/received?ref=%27%3B--"]) {
      await page.goto(path);
      const text = (await page.locator("main").innerText()).toLowerCase();
      expect(text, path).toContain("could not find");
      expect(text, path).not.toContain("we have your enquiry");
    }
    await context.close();
  });

  it("is refused quietly when a program fills the hidden field", async () => {
    const { context, page } = await openPage();
    const before = await sql<{ count: string }>("SELECT count(*)::text AS count FROM enquiries");
    await page.goto("/discuss");
    await fillEnquiryForm(page, { email: "bot@example.test" });
    await page.locator('input[name="company_website"]').evaluate((input: HTMLInputElement) => {
      input.value = "https://spam.example";
    });
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await expect.poll(() => page.locator("main").getByRole("alert").first().isVisible()).toBe(true);
    expect(new URL(page.url()).pathname).toBe("/discuss");
    const after = await sql<{ count: string }>("SELECT count(*)::text AS count FROM enquiries");
    expect(after[0]?.count).toBe(before[0]?.count);
    await context.close();
  });
});

describe("the pipeline is closed to everyone else", () => {
  it("sends signed-out visitors to sign-in and serves no data", async () => {
    for (const path of ["/admin", "/admin/enquiries/new", "/admin/launch", "/admin/export", "/admin/export/enquiries", "/admin/export/revenue"]) {
      const response = await fetch(`${BASE}${path}`, { redirect: "manual" });
      expect([307, 308, 302, 303, 401], `${path} answered ${response.status}`).toContain(response.status);
      if (response.status !== 401) expect(response.headers.get("location") ?? "").toContain("/admin/sign-in");
      expect(await response.text()).not.toContain(visitor.firm);
    }
  });

  it("rejects a forged or foreign session cookie", async () => {
    const forged = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJlMmUtb3duZXJAZXhhbXBsZS50ZXN0IiwibmFtZSI6IkUyRSJ9.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    for (const path of ["/admin", "/admin/export/enquiries"]) {
      const response = await fetch(`${BASE}${path}`, { redirect: "manual", headers: { cookie: `lg_session=${forged}; __Host-lg_session=${forged}` } });
      expect([307, 308, 302, 303, 401], `${path} answered ${response.status}`).toContain(response.status);
      expect(await response.text()).not.toContain(visitor.firm);
    }
  });

  it("keeps the sign-in page and everything behind it out of caches and search engines", async () => {
    const response = await fetch(`${BASE}/admin/sign-in`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control") ?? "").toContain("no-store");
    expect(response.headers.get("x-robots-tag") ?? "").toContain("noindex");
    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp, "the pipeline should carry a nonce-based policy").toMatch(/script-src[^;]*'nonce-/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'[^;]*;?$/);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const { context, page } = await openPage();
    const answers: string[] = [];
    for (const [email, password] of [
      [SIGN_IN.email, "the wrong passphrase entirely"],
      ["nobody@example.test", SIGN_IN.password],
    ] as const) {
      await page.goto("/admin/sign-in");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: /sign in/i }).click();
      const alert = page.locator("main").getByRole("alert").first();
      await expect.poll(async () => (await alert.innerText()).trim().length > 0).toBe(true);
      answers.push(await alert.innerText());
      expect(new URL(page.url()).pathname).toBe("/admin/sign-in");
    }
    expect(answers[0]).toBe(answers[1]);
    await context.close();
  });
});

describe("staff work the enquiry", () => {
  it("from new enquiry to confirmed revenue, on a phone, without a browser error", async () => {
    const { context, page, problems } = await openPage({ mobile: true });
    page.on("dialog", (dialog) => void dialog.accept());
    await signIn(page);

    // The enquiry the visitor sent is waiting, and nobody has planned a next step for it.
    await expect.poll(() => page.locator("main").innerText()).toContain(visitor.firm);
    expect(await horizontalOverflow(page)).toBe(0);
    await page.getByRole("link", { name: reference }).first().click();
    await page.waitForURL("**/admin/enquiries/*");
    enquiryPath = new URL(page.url()).pathname;
    const main = page.locator("main");
    expect(await main.innerText()).toContain(visitor.problem);
    expect(await horizontalOverflow(page)).toBe(0);

    // Qualify it with the one-click next step.
    await page.getByRole("button", { name: "Move to Qualified" }).click();
    await expect.poll(async () => (await sql<{ stage: string }>("SELECT stage FROM enquiries WHERE reference = $1", [reference]))[0]?.stage).toBe("qualified");

    // Plan the next action and record what will be proposed.
    await page.reload();
    await page.getByLabel(/^Owner/).fill("E2E Owner");
    await page.getByLabel(/^Next action(?! date)/).fill("Book the discovery call");
    await page.getByLabel(/^Next action date/).fill("2027-01-15");
    await page.getByLabel(/^Proposed pilot fee/).fill("8,500");
    await page.getByLabel(/^Proposed monthly support/).fill("900");
    await page.getByRole("button", { name: "Save working details" }).click();
    await expect
      .poll(async () => (await sql<{ fee: number | null }>("SELECT proposal_fee_sen AS fee FROM enquiries WHERE reference = $1", [reference]))[0]?.fee)
      .toBe(850_000);

    // A note.
    await page.reload();
    await page.getByLabel(/^Add a note/).fill("Spoke briefly. Wants a call in January.");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect.poll(() => main.innerText()).toContain("Spoke briefly. Wants a call in January.");

    // Drafts are prepared for a person to edit. Nothing is sent.
    await page.reload();
    const proposal = page.getByRole("region", { name: "Proposal", exact: true });
    await proposal.getByRole("button", { name: "Create from template" }).click();
    await expect
      .poll(async () => (await sql<{ body: string }>("SELECT d.body FROM drafts d JOIN enquiries e ON e.id = d.enquiry_id WHERE e.reference = $1 AND d.kind = 'proposal'", [reference]))[0]?.body ?? "")
      .toContain("Pilot fee: RM 8,500.00, fixed.");

    // The print view shows the proposal and warns that it is unfinished.
    await page.goto(`${enquiryPath}/proposal`);
    expect(await page.locator("h1").first().innerText()).toMatch(/Proposal: Practice Operations Pilot/);
    expect(await page.locator("main").innerText()).toContain("A review of how enquiries become matters today");

    // Money is recorded only when it has arrived, and only with the confirmation ticked.
    await page.goto(enquiryPath);
    await page.getByLabel(/^Amount received/).fill("4250");
    await page.getByLabel(/^Payment reference/).fill("INV-E2E-001");
    await page.getByLabel("This money has actually been received").check();
    await page.getByRole("button", { name: "Record confirmed revenue" }).click();
    await expect
      .poll(async () => (await sql<{ total: string }>("SELECT coalesce(sum(v.amount_sen), 0)::text AS total FROM revenue_entries v JOIN enquiries e ON e.id = v.enquiry_id WHERE e.reference = $1 AND v.voided_at IS NULL", [reference]))[0]?.total)
      .toBe("425000");

    // The pipeline shows proposed and confirmed figures separately.
    await page.goto("/admin");
    const overview = await page.locator("main").innerText();
    expect(overview).toContain("Confirmed revenue received");
    expect(overview).toContain("RM 4,250.00");
    expect(overview).toMatch(/not revenue/i);

    expect(problems, "browser errors, including Content-Security-Policy violations").toEqual([]);
    await context.close();
  });

  it("exports spreadsheets that keep proposed and confirmed apart and cannot run formulas", async () => {
    const { context, page } = await openPage();
    await signIn(page);
    await sql("UPDATE enquiries SET owner = $1 WHERE reference = $2", ["=HYPERLINK(\"http://evil.example\")", reference]);

    const enquiries = await context.request.get("/admin/export/enquiries");
    expect(enquiries.status()).toBe(200);
    expect(enquiries.headers()["content-type"]).toContain("text/csv");
    expect(enquiries.headers()["content-disposition"]).toMatch(/attachment; filename="?lawgistics-enquiries-\d{4}-\d{2}-\d{2}\.csv/);
    expect(enquiries.headers()["cache-control"]).toContain("no-store");
    const csv = await enquiries.text();
    const header = csv.split("\r\n")[0] ?? "";
    expect(header).toContain("Proposed pilot fee (RM, not revenue)");
    expect(header).toMatch(/Confirmed revenue received/i);
    const row = csv.split("\r\n").find((line) => line.includes(reference)) ?? "";
    expect(row).toContain("8500.00");
    expect(row).toContain("4250.00");
    expect(row, "a cell beginning with = must be neutralised").toContain("'=HYPERLINK");

    const revenue = await context.request.get("/admin/export/revenue");
    expect(revenue.status()).toBe(200);
    const revenueCsv = await revenue.text();
    expect(revenueCsv).toContain("INV-E2E-001");
    expect(revenueCsv).toContain("4250.00");
    await context.close();
  });

  it("refuses to delete an enquiry with confirmed revenue, and signs out cleanly", async () => {
    const { context, page } = await openPage();
    await signIn(page);
    await page.goto(enquiryPath);
    await page.locator("summary", { hasText: "Show the delete form" }).click();
    await page.getByLabel(`Type ${reference} to confirm`).fill(reference);
    await page.getByRole("button", { name: "Delete this enquiry permanently" }).click();
    await expect.poll(() => page.locator("main").innerText()).toMatch(/confirmed revenue/i);
    expect((await sql("SELECT 1 FROM enquiries WHERE reference = $1", [reference])).length).toBe(1);

    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/admin/sign-in");
    const after = await page.goto("/admin");
    expect(new URL(page.url()).pathname).toBe("/admin/sign-in");
    expect(after?.status()).toBe(200);
    await context.close();
  });

  it("lists what has to be supplied before launch, without printing any secret", async () => {
    const { context, page } = await openPage();
    await signIn(page);
    await page.goto("/admin/launch");
    const text = await page.locator("main").innerText();
    expect(text).toContain("Registered business details");
    expect(text).toContain("Privacy notice reviewed by a Malaysian lawyer");
    expect(text).not.toContain("e2e-only-secret");
    expect(text).not.toContain("scrypt:");
    await context.close();
  });
});
