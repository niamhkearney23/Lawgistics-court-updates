import { afterAll, describe, expect, it } from "vitest";
import { BASE, closeBrowser, horizontalOverflow, openPage, redColours, renderedText } from "./helpers";

const PUBLIC_PAGES = ["/", "/start", "/pilot", "/os", "/about", "/discuss", "/privacy"];

afterAll(async () => {
  await closeBrowser();
});

describe("public pages", () => {
  for (const path of PUBLIC_PAGES) {
    it(`${path} renders cleanly on a desktop and on a phone`, async () => {
      for (const mobile of [false, true]) {
        const { context, page, problems } = await openPage({ mobile });
        const response = await page.goto(path, { waitUntil: "networkidle" });
        expect(response?.status(), `${path} status`).toBe(200);
        expect(await page.locator("h1").count(), `${path} must have exactly one h1`).toBe(1);
        expect((await page.title()).length).toBeGreaterThan(10);
        expect(await page.locator("html").getAttribute("lang")).toBe("en-MY");
        // Placeholders are for people previewing the site. The public must never see one.
        expect(await page.locator("[data-placeholder]").count(), `${path} shows a placeholder in production`).toBe(0);
        expect(await horizontalOverflow(page), `${path} scrolls sideways${mobile ? " on a phone" : ""}`).toBe(0);
        expect(problems, `${path} browser errors`).toEqual([]);
        await context.close();
      }
    });
  }

  it("publish no price, no invented proof and no claim that the software is available", async () => {
    const { context, page } = await openPage();
    for (const path of PUBLIC_PAGES) {
      await page.goto(path);
      const text = await page.locator("body").innerText();
      expect(text, `${path} shows a ringgit amount`).not.toMatch(/RM\s?\d/);
      expect(text, `${path} carries an unresolved template marker`).not.toMatch(/\{\{|\[[A-Z]{3,}[A-Z ,]*\]/);
      expect(text.toLowerCase(), `${path} uses a banned claim`).not.toMatch(
        /revolutionis|unlock your|pdpa[- ]compliant|bank-level|guaranteed confidential|trusted by|award-winning/,
      );
    }
    await context.close();
  });

  it("keep every rendered string, not only the content files, inside the copy rules", async () => {
    // Text, meta tags, aria-labels, alt and title, on every public page, the 404 and the confirmation page. Closed
    // FAQ answers are in the DOM, so they are covered too.
    const banned =
      /revolutionis|transform|unlock|seamless|empower|cutting-edge|leverage|streamline|supercharge|game-chang|next-level|in today's|solutions|robust|journey|ai-powered|guarantee|award-winning|trusted by|world-class|bank-level|pdpa[- ]compliant/i;
    const { context, page } = await openPage();
    for (const path of [...PUBLIC_PAGES, "/discuss/received", "/no-such-page"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      const text = await renderedText(page);
      expect(text, `${path} contains a banned word or claim`).not.toMatch(banned);
      expect(text, `${path} contains a dash used as punctuation`).not.toMatch(/[–—]/);
      expect(text, `${path} contains an exclamation mark`).not.toContain("!");
      expect(text, `${path} shows a ringgit amount`).not.toMatch(/RM\s?\d/);
      const descriptions = await page
        .locator('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]')
        .evaluateAll((tags) => tags.map((tag) => tag.getAttribute("content") ?? ""));
      for (const description of descriptions) {
        // Helping a practice grow is by conversation only: a search snippet must not offer it.
        expect(description, `${path} offers business growth in its description`).not.toMatch(/\bgrow(?:th|ing)?\b/i);
      }
    }
    await context.close();
  });

  it("use no red or orange anywhere on the public site: the palette is off-white and navy, told apart by line", async () => {
    // Scans every computed colour, including pseudo-elements and SVG strokes and fills, with each state a visitor can
    // reach without signing in: a chosen room in the plan, the enquiry form after a failed send, and the 404.
    const { context, page } = await openPage();
    for (const path of [...PUBLIC_PAGES, "/discuss/received?ref=LG-ZZZZZZ", "/no-such-page"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      expect(await redColours(page), `${path} uses red`).toEqual([]);
    }
    await page.goto("/", { waitUntil: "networkidle" });
    await expect.poll(() => page.locator("#room-enquiry").isEnabled(), { timeout: 15_000 }).toBe(true);
    await page.locator('label[for="room-billing"]').click();
    expect(await redColours(page), "the chosen room in the plan uses red").toEqual([]);
    await page.goto("/discuss", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /send enquiry/i }).click();
    await expect.poll(() => page.locator('[aria-invalid="true"]').count()).toBeGreaterThan(0);
    expect(await redColours(page), "the enquiry form's error state uses red").toEqual([]);
    await context.close();
  });

  it("can see red when there is some: the scan above would fail on the old vermilion, an orange, a pseudo-element and an SVG stroke", async () => {
    const { context, page } = await openPage();
    await page.goto("/pilot", { waitUntil: "networkidle" });
    expect(await redColours(page)).toEqual([]);
    await page.addStyleTag({
      content: [
        ".lgx h1 { color: #d2380f; }",
        ".lgx main a { border-bottom: 2px solid rgb(255, 140, 0); }",
        ".lgx footer::before { content: 'x'; background: #a82b08; }",
        ".lgx svg path { stroke: #c2330b !important; }",
      ].join("\n"),
    });
    const found = await redColours(page);
    expect(found.some((entry) => /^h1\b.* color /.test(entry)), "the headline colour was not found").toBe(true);
    expect(found.some((entry) => entry.includes("borderBottomColor")), "an orange border was not found").toBe(true);
    expect(found.some((entry) => entry.includes("::before")), "a pseudo-element was not found").toBe(true);
    await context.close();
  });

  it("puts the five decisions on /start in an ordered list, names the status of everything alongside, and ends at the enquiry form", async () => {
    const { context, page } = await openPage();
    await page.goto("/start");
    expect(await page.locator("h1").innerText()).toBe("Starting your own practice.");
    expect(await page.locator('[data-section="path"] ol > li').count(), "the five decisions").toBe(5);
    // Everything shown alongside the pilot carries its status in words, and the software is never called available.
    const chips = await page.locator('[data-section="alongside"] li').evaluateAll((rows) => rows.map((row) => row.textContent ?? ""));
    expect(chips.length).toBe(5);
    const software = chips.find((text) => text.includes("Lawgistics OS")) ?? "";
    expect(software).toMatch(/in development/i);
    expect(software).toMatch(/not yet available to firms/i);
    expect(software).not.toMatch(/available today/i);
    const actions = await page.locator("main [data-cta]").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(actions.length).toBeGreaterThan(1);
    expect(new Set(actions)).toEqual(new Set(["/discuss"]));
    await context.close();
  });

  it("show the Lawgistics logo in the header and footer, and keep the software's 'OS' out of the company's own logo", async () => {
    const { context, page } = await openPage();
    for (const path of PUBLIC_PAGES) {
      await page.goto(path);
      for (const place of ["header", "footer"]) {
        const logo = page.locator(`${place} [data-logo]`).first();
        expect(await logo.getAttribute("data-logo"), `${path} ${place} logo`).toBe("company");
        expect(await logo.getAttribute("role")).toBe("img");
        expect(await logo.getAttribute("aria-label"), `${path} ${place} logo name`).toBe("Lawgistics");
      }
      // The "OS" belongs to the software. No page uses the lockup that carries it; the software's pages use the mark.
      expect(await page.locator('[data-logo="os"]').count(), `${path} uses the Lawgistics OS lockup`).toBe(0);
    }
    await page.goto("/os");
    expect(await page.locator('main [data-logo="mark"], [data-section="hero"] [data-logo="mark"]').count(), "/os shows the mark").toBeGreaterThan(0);
    await context.close();
  });

  it("serves the logo files, with and without 'OS', for people who need them", async () => {
    for (const [file, name] of [
      ["lawgistics-logo.svg", "Lawgistics"],
      ["lawgistics-logo-on-dark.svg", "Lawgistics"],
      ["lawgistics-os-logo.svg", "Lawgistics OS"],
      ["lawgistics-os-logo-on-dark.svg", "Lawgistics OS"],
      ["lawgistics-mark.svg", "Lawgistics"],
      ["lawgistics-mark-on-dark.svg", "Lawgistics"],
    ] as const) {
      const response = await fetch(`${BASE}/brand/${file}`);
      expect(response.status, file).toBe(200);
      expect(response.headers.get("content-type") ?? "", file).toContain("image/svg+xml");
      const body = await response.text();
      expect(body, file).toContain(`aria-label="${name}"`);
      expect(body.startsWith("<svg"), file).toBe(true);
    }
  });

  it("redraws the logo in system colours under forced colours, so it does not vanish into the reader's own background", async () => {
    const { context, page } = await openPage();
    await page.emulateMedia({ forcedColors: "active", colorScheme: "light" });
    await page.goto("/", { waitUntil: "networkidle" });
    const fills = await page.locator("header [data-logo] path").evaluateAll((paths) => [...new Set(paths.map((path) => getComputedStyle(path).fill))]);
    for (const fill of fills) {
      // None of the artwork's tints (teal and pale teal) survives: every face is a system colour.
      expect(fill, "a logo face kept its tint under forced colours").not.toMatch(/rgb\((185, 214, 208|47, 122, 114|20, 64, 60|234, 246, 243|143, 214, 204|95, 179, 168)\)/);
    }
    await context.close();
  });

  it("say on every page that Lawgistics is not a law firm", async () => {
    const { context, page } = await openPage();
    for (const path of PUBLIC_PAGES) {
      await page.goto(path);
      await expect.poll(() => page.locator("footer").innerText()).toContain("not a law firm");
    }
    await context.close();
  });

  it("offer one enquiry action, and it leads to the form", async () => {
    const { context, page } = await openPage();
    for (const path of ["/", "/start", "/pilot", "/os", "/about"]) {
      await page.goto(path);
      const calls = await page.locator("main [data-cta]").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
      expect(calls.length, `${path} has no call to action in the page body`).toBeGreaterThan(0);
      expect(new Set(calls), `${path} has a call to action that does not lead to the form`).toEqual(new Set(["/discuss"]));
      // Anything styled as a button must be that one action. Other links are plain links.
      const buttons = await page.locator("main a.lg-btn").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
      for (const href of buttons) expect(href, `${path} has a button that competes with the enquiry action`).toBe("/discuss");
    }
    await context.close();
  });

  it("send the security headers", async () => {
    const response = await fetch(`${BASE}/pilot`);
    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("x-powered-by")).toBeNull();
  });

  it("load nothing from another origin", async () => {
    const { context, page } = await openPage();
    const foreign: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.origin !== BASE && url.protocol !== "data:") foreign.push(request.url());
    });
    for (const path of PUBLIC_PAGES) await page.goto(path, { waitUntil: "networkidle" });
    expect(foreign).toEqual([]);
    await context.close();
  });

  it("return a real 404 with a way back", async () => {
    const { context, page } = await openPage();
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
    expect(await page.locator("h1").count()).toBe(1);
    expect(await page.getByRole("link", { name: /discuss your practice/i }).count()).toBeGreaterThan(0);
    await context.close();
  });

  it("publish a sitemap of the public pages and keep the pipeline out of search engines", async () => {
    const robots = await (await fetch(`${BASE}/robots.txt`)).text();
    expect(robots).toMatch(/Disallow: \/admin/);
    const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
    for (const path of ["/start", "/pilot", "/os", "/about", "/discuss"]) expect(sitemap).toContain(`${BASE}${path}`);
    expect(sitemap).not.toContain("/admin");
  });
});

describe("keyboard and small screens", () => {
  it("reaches the skip link first, and it moves focus to the content", async () => {
    const { context, page } = await openPage();
    await page.goto("/");
    await page.keyboard.press("Tab");
    const first = page.locator(":focus");
    expect(await first.innerText()).toMatch(/skip to the main content/i);
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("main");
    await context.close();
  });

  it("shows a visible focus ring on links and buttons", async () => {
    const { context, page } = await openPage();
    await page.goto("/pilot");
    for (let presses = 0; presses < 4; presses += 1) await page.keyboard.press("Tab");
    const outline = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      const style = getComputedStyle(element);
      return { width: style.outlineWidth, style: style.outlineStyle, tag: element.tagName };
    });
    expect(outline.style, `focused ${outline.tag} has no outline`).not.toBe("none");
    expect(Number.parseFloat(outline.width)).toBeGreaterThanOrEqual(2);
    await context.close();
  });

  it("opens the phone menu from the keyboard, closes it with Escape, and navigates", async () => {
    const { context, page } = await openPage({ mobile: true });
    await page.goto("/");
    const toggle = page.locator("summary", { hasText: "Menu" });
    await toggle.focus();
    await page.keyboard.press("Enter");
    const panelLink = page.getByRole("navigation", { name: "Main, small screens" }).getByRole("link", { name: "The pilot" });
    await expect.poll(() => panelLink.isVisible()).toBe(true);
    await page.keyboard.press("Escape");
    await expect.poll(() => panelLink.isVisible()).toBe(false);
    await toggle.click();
    await panelLink.click();
    await page.waitForURL("**/pilot");
    await expect.poll(() => panelLink.isVisible()).toBe(false);
    await context.close();
  });

  it("keeps the phone menu open when it is opened before the page's script has arrived", async () => {
    // The menu is a native <details>, so it opens without JavaScript. The script must not shut it again when it loads.
    const { context, page } = await openPage({ mobile: true });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/_next\/static\/.*\.js/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.locator("summary", { hasText: "Menu" }).click();
    const panelLink = page.getByRole("navigation", { name: "Main, small screens" }).getByRole("link", { name: "The pilot" });
    await expect.poll(() => panelLink.isVisible()).toBe(true);
    release();
    await page.waitForLoadState("networkidle");
    // Hydration has run: give its effects a moment, then the menu must still be open.
    await page.waitForTimeout(500);
    expect(await panelLink.isVisible(), "the menu was closed when the script loaded").toBe(true);
    await context.close();
  });

  it("opens FAQ answers from the keyboard", async () => {
    const { context, page } = await openPage();
    await page.goto("/pilot");
    const question = page.locator("summary", { hasText: "Do we need to buy new software?" });
    await question.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.getByText("If the review suggests you would be better served").isVisible()).toBe(true);
    await context.close();
  });

  it("works with JavaScript switched off", async () => {
    const { context, page } = await openPage({ javaScript: false, mobile: true });
    await page.goto("/pilot");
    expect(await page.locator("h1").innerText()).toContain("Practice Operations Pilot");
    await page.locator("summary", { hasText: "Menu" }).click();
    await page.getByRole("navigation", { name: "Main, small screens" }).getByRole("link", { name: "About" }).click();
    await page.waitForURL("**/about");
    await context.close();
  });
});
