import { afterAll, describe, expect, it } from "vitest";
import { osDemo, practiceStages, serviceAreas } from "@/content/home";
import { BASE, closeBrowser, openPage } from "./helpers";

/**
 * Behaviour of the redesigned public pages that only a real browser can show: the plan of a practice, the problem
 * section, the Lawgistics OS illustration, status chips, the page edges and the metadata. Added after the four-lens
 * review found that these could regress without a failing test.
 */

afterAll(async () => {
  await closeBrowser();
});

const PLAN = 'article[id^="stage-"]';
describe("the plan of a practice on the home page", () => {
  it("lists every room in full, controls inert, without JavaScript", async () => {
    const { context, page } = await openPage({ javaScript: false });
    await page.goto("/");
    for (const s of practiceStages) {
      expect(await page.locator(`#stage-${s.id}`).isVisible(), s.id).toBe(true);
      expect(await page.locator(`#room-${s.id}`).isDisabled(), s.id).toBe(true);
    }
    await context.close();
  });
  it("moves the marker and swaps the readout from the keyboard", async () => {
    const { context, page } = await openPage();
    await page.goto("/");
    const group = page.getByRole("radiogroup", { name: "How a practice runs" });
    await expect.poll(() => page.locator("#room-enquiry").isEnabled(), { timeout: 15_000 }).toBe(true);
    const shown = () => page.locator(`${PLAN}:visible`).evaluateAll((e) => e.map((x) => x.id));
    const walk = () => group.evaluate((e) => getComputedStyle(e).getPropertyValue("--walk-w"));
    expect(await shown()).toEqual(["stage-enquiry"]);
    const start = await walk();
    await page.locator("#room-enquiry").focus();
    await page.keyboard.press("ArrowRight");
    expect(await shown()).toEqual(["stage-matter"]);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("room-matter");
    expect(await walk()).not.toBe(start);
    await page.keyboard.press("End");
    expect(await shown()).toEqual(["stage-growth"]);
    await page.keyboard.press("Home");
    expect(await shown()).toEqual(["stage-enquiry"]);
    await page.locator('label[for="room-billing"]').click();
    expect(await shown()).toEqual(["stage-billing"]);
    await page.locator("#room-growth").focus();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).not.toBe("room");
    await context.close();
  });
  it("serves one readout open and the rest hidden, so hydration changes nothing on screen", async () => {
    // Read the HTML as served, before any script runs: a readout that is open on the server and closed after
    // hydration (or the other way round) moves everything below the plan.
    const html = await (await fetch(`${BASE}/`)).text();
    const readouts = [...html.matchAll(/<article\b[^>]*\bid="stage-([a-z]+)"[^>]*>/g)];
    expect(readouts.length).toBe(practiceStages.length);
    const open = readouts.filter((match) => !/\shidden(?:=|\s|\/|>)/.test(match[0])).map((match) => match[1]);
    expect(open).toEqual(["enquiry"]);
  });
  it("never describes Lawgistics OS as available", async () => {
    const { context, page } = await openPage({ javaScript: false });
    await page.goto("/");
    const t = await page.locator(`${PLAN} dl > div:nth-of-type(2) dd`).evaluateAll((e) => e.map((x) => x.textContent ?? ""));
    expect(t.length).toBe(practiceStages.length);
    for (const l of t) expect(l, l).not.toMatch(/available/i);
    await context.close();
  });
});

describe("the problem section", () => {
  const scraps = '[data-section="problem"] [data-find]';
  it("is complete and untouched without JavaScript", async () => {
    const { context, page } = await openPage({ javaScript: false });
    await page.goto("/");
    expect(await page.locator(scraps).count()).toBe(7);
    expect(await page.locator(scraps).evaluateAll((e) => e.filter((x) => x.hasAttribute("style")).length)).toBe(0);
    expect(await page.locator('[data-section="problem"]').getAttribute("data-done")).toBeNull();
    await context.close();
  });
  it("sets no inline motion values under reduced motion", async () => {
    const { context, page } = await openPage({ reducedMotion: true });
    await page.goto("/");
    await page.locator('[data-section="problem"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    expect(await page.locator(scraps).evaluateAll((e) => e.filter((x) => (x as HTMLElement).style.getPropertyValue("--t") !== "").length)).toBe(0);
    expect(await page.locator('[data-section="problem"]').getAttribute("data-done")).toBeNull();
    await context.close();
  });
  it("scatters scraps only in the empty field, never over the headline or body", async () => {
    const { context, page } = await openPage();
    await page.goto("/");
    // The starting places are worked out after the page is usable. data-scatter is set when they are in place
    // ("placed") or when the section deliberately leaves the scraps organised ("off"). Only "placed" can be checked.
    await page.waitForFunction(() => document.querySelector('[data-section="problem"]')?.hasAttribute("data-scatter"), null, { timeout: 20_000 });
    expect(await page.locator('[data-section="problem"]').getAttribute("data-scatter"), "the scatter should be placed on a desktop window").toBe("placed");
    const moved = await page.locator(scraps).evaluateAll((e) => e.filter((x) => Number.parseFloat((x as HTMLElement).style.getPropertyValue("--dx")) !== 0 && (x as HTMLElement).style.getPropertyValue("--dx") !== "").length);
    expect(moved, "the test must exercise a real scatter: no scrap was moved from its place").toBeGreaterThan(0);
    // Walk down through the section, so every state between scattered and organised is checked.
    const clashes = await page.evaluate(async (sel) => {
      const text = [document.getElementById("problem-title"), ...document.querySelectorAll('[data-section="problem"] header p')].filter(Boolean) as Element[];
      const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const out: string[] = [];
      const section = document.querySelector('[data-section="problem"]') as HTMLElement;
      const top = section.getBoundingClientRect().top + window.scrollY;
      for (let y = top - window.innerHeight; y < top + section.offsetHeight; y += 80) {
        window.scrollTo(0, y);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        for (const s of document.querySelectorAll(sel)) for (const b of text) if (hit(s.getBoundingClientRect(), b.getBoundingClientRect())) out.push(`${s.textContent?.trim().slice(0, 24)} over ${b.tagName} at ${Math.round(y)}`);
      }
      return out;
    }, scraps);
    expect(clashes).toEqual([]);
    await context.close();
  });
  it("is a vertical route on a phone, ends organised, stays on screen", async () => {
    const { context, page } = await openPage({ mobile: true });
    await page.goto("/");
    const section = page.locator('[data-section="problem"]');
    await section.scrollIntoViewIfNeeded();
    for (let i = 0; i < 14; i += 1) { await page.mouse.wheel(0, 260); await page.waitForTimeout(60); }
    await expect.poll(() => section.getAttribute("data-done")).toBe("true");
    expect(await page.locator(scraps).evaluateAll((e) => e.filter((x) => x.getBoundingClientRect().right > window.innerWidth + 1).length)).toBe(0);
    await context.close();
  });
});

describe("the Lawgistics OS illustration", () => {
  for (const path of ["/", "/os"]) {
    it(`${path} says it is an illustration, in every state`, async () => {
      for (const o of [{}, { javaScript: false }, { reducedMotion: true }]) {
        const { context, page } = await openPage(o);
        await page.goto(path);
        const label = page.getByText(osDemo.label, { exact: true }).first();
        await label.scrollIntoViewIfNeeded();
        expect(await label.isVisible(), `${path} ${JSON.stringify(o)}`).toBe(true);
        await context.close();
      }
    });
    it(`${path} shows each step in the lane the content gives it`, async () => {
      const { context, page } = await openPage({ javaScript: false });
      await page.goto(path);
      const fig = page.locator("figure", { hasText: osDemo.label }).first();
      for (const step of osDemo.steps) {
        const li = fig.locator("li", { has: page.getByRole("heading", { name: step.title }) }).first();
        expect(await li.textContent(), `${path}: ${step.title}`).toContain(osDemo.lanes[step.lane]);
      }
      await context.close();
    });
    it(`${path} offers a replay control only when it can work`, async () => {
      const replay = (p: import("playwright").Page) => p.getByRole("button", { name: osDemo.replay });
      const w = await openPage();
      await w.page.goto(path);
      await expect.poll(async () => (await replay(w.page).count()) > 0, { timeout: 15_000 }).toBe(true);
      await replay(w.page).first().scrollIntoViewIfNeeded();
      await replay(w.page).first().click();
      await w.page.waitForTimeout(300);
      expect(await w.page.locator("figure", { hasText: osDemo.label }).first().locator("ol > li").count()).toBe(osDemo.steps.length);
      expect(w.problems).toEqual([]);
      await w.context.close();
      for (const o of [{ javaScript: false }, { reducedMotion: true }]) {
        const n = await openPage(o);
        await n.page.goto(path);
        expect(await replay(n.page).count(), `${path} ${JSON.stringify(o)}`).toBe(0);
        await n.context.close();
      }
    });
  }
});

describe("status chips", () => {
  const SHAPE = { now: "solid", testing: "dashed", planned: "dotted" } as const;
  it("carry status in words and in the line style, not colour", async () => {
    const { context, page } = await openPage();
    await page.goto("/");
    const section = page.locator('[data-section="services"]');
    for (const a of serviceAreas) {
      const chip = section.getByText(a.label, { exact: true }).first();
      expect(await chip.isVisible(), a.name).toBe(true);
      const s = await chip.evaluate((el) => ({ chip: getComputedStyle(el).borderTopStyle, mark: getComputedStyle(el.firstElementChild as Element).borderTopStyle }));
      expect(s, `${a.name} (${a.status})`).toEqual({ chip: SHAPE[a.status], mark: SHAPE[a.status] });
    }
    await context.close();
  });
});

describe("the page edges", () => {
  it("has no element wider than the screen on a phone, even where the page would clip it", async () => {
    for (const path of ["/", "/start", "/pilot", "/os", "/about", "/discuss", "/privacy", "/discuss/received?ref=LG-ZZZZZZ", "/no-such-page"]) {
      const { context, page } = await openPage({ mobile: true });
      await page.goto(path, { waitUntil: "networkidle" });
      const wide = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((el) => {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || getComputedStyle(el).display === "none" || el.closest(".lg-vh")) return false;
        for (let s: Element | null = el; s && s !== document.body; s = s.parentElement) { const o = getComputedStyle(s).overflowX; if ((o === "auto" || o === "scroll") && s.scrollWidth > s.clientWidth) return false; }
        return b.right > window.innerWidth + 1;
      }).map((el) => `${el.tagName}.${String((el as HTMLElement).className).slice(0, 40)}`));
      expect(wide, `${path} has content beyond the right edge`).toEqual([]);
      await context.close();
    }
  });
});

describe("metadata", () => {
  it("keeps the 404 and confirmation page out of search and gives each page one canonical", async () => {
    const { context, page } = await openPage();
    await page.goto("/no-such-page");
    // Exactly one robots tag: the 404 sits outside the public layout, so the release gate must not add a second.
    expect(await page.locator('meta[name="robots"]').evaluateAll((m) => m.map((x) => x.getAttribute("content")))).toEqual(["noindex"]);
    await page.goto("/discuss/received?ref=LG-ZZZZZZ");
    expect(await page.locator('meta[name="robots"]').getAttribute("content")).toBe("noindex, nofollow");
    for (const p of ["/", "/start", "/pilot", "/os", "/about", "/discuss", "/privacy"]) {
      await page.goto(p);
      expect(await page.locator('link[rel="canonical"]').count(), `${p} canonical`).toBe(1);
      expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toMatch(new RegExp(`^https?://[^/]+${p === "/" ? "/?$" : p + "$"}`));
    }
    await context.close();
  });
});

describe("the release gate", () => {
  const PAGES = ["/", "/start", "/pilot", "/os", "/about", "/discuss", "/privacy"];
  it("keeps robots.txt and every public page's robots tag in agreement, with one tag per page", async () => {
    // While a blocking launch item is open (src/content/launch.ts) the whole site disallows crawling and every page
    // asks not to be indexed. Once none is open both flip together. Either way the pipeline and the confirmation
    // page stay out, and the sitemap is still offered.
    const robots = await (await fetch(`${BASE}/robots.txt`)).text();
    const closed = /^Disallow: \/\s*$/m.test(robots);
    expect(robots).toMatch(/^Disallow: \/admin\s*$/m);
    expect(robots).toMatch(/^Disallow: \/discuss\/received\s*$/m);
    expect(robots).toMatch(/^Sitemap: .+\/sitemap\.xml\s*$/m);
    const { context, page } = await openPage();
    for (const path of PAGES) {
      await page.goto(path);
      const tags = await page.locator('meta[name="robots"]').evaluateAll((m) => m.map((x) => x.getAttribute("content") ?? ""));
      if (closed) expect(tags, `${path} robots tag while the gate is closed`).toEqual(["noindex, nofollow"]);
      else for (const tag of tags) expect(tag, `${path} robots tag while the gate is open`).not.toMatch(/noindex/);
    }
    await context.close();
  });
});

describe("sharing and fonts", () => {
  const PAGES = ["/", "/start", "/pilot", "/os", "/about", "/discuss", "/privacy"];
  it("gives every public page a 1200 by 630 share image with a description, and the image is served", async () => {
    const { context, page } = await openPage();
    for (const path of PAGES) {
      await page.goto(path);
      const meta = (selector: string) => page.locator(selector).first().getAttribute("content");
      const image = await meta('meta[property="og:image"]');
      expect(image, `${path} og:image`).toBeTruthy();
      expect(await meta('meta[property="og:image:width"]'), `${path} og:image:width`).toBe("1200");
      expect(await meta('meta[property="og:image:height"]'), `${path} og:image:height`).toBe("630");
      expect((await meta('meta[property="og:image:alt"]')) ?? "", `${path} og:image:alt`).not.toBe("");
      expect(await meta('meta[name="twitter:card"]'), `${path} twitter:card`).toBe("summary_large_image");
      expect(await meta('meta[name="twitter:image"]'), `${path} twitter:image`).toBeTruthy();
    }
    await page.goto("/");
    const image = new URL((await page.locator('meta[property="og:image"]').first().getAttribute("content")) ?? "", BASE);
    const response = await fetch(`${BASE}${image.pathname}${image.search}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect((await response.arrayBuffer()).byteLength, "the share image should stay light for a WhatsApp preview").toBeLessThan(300_000);
    await context.close();
  });
  it("serves the site icons", async () => {
    for (const path of ["/icon.svg", "/apple-icon.png", "/favicon.ico"]) {
      const response = await fetch(`${BASE}${path}`);
      expect(response.status, path).toBe(200);
    }
  });
  it("loads the public fonts on public pages and the staff fonts on staff pages, never the other way round", async () => {
    const { context, page } = await openPage();
    const fonts = () =>
      page.evaluate(() => ({
        families: [...new Set([...document.fonts].filter((face) => face.status === "loaded").map((face) => face.family))],
        files: performance.getEntriesByType("resource").filter((entry) => /\.woff2?($|\?)/.test(entry.name)).length,
      }));
    for (const path of ["/", "/pilot", "/discuss"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      const seen = await fonts();
      expect(seen.families, `${path} loaded a staff font`).not.toEqual(expect.arrayContaining(["lora"]));
      expect(seen.families, `${path} loaded a staff font`).not.toEqual(expect.arrayContaining(["instrumentSans"]));
      expect(seen.files, `${path} fetched more font files than the public site uses`).toBeLessThanOrEqual(3);
    }
    // The 404 draws with the public families, through copies that are not preloaded by its own declaration.
    await page.goto("/no-such-page", { waitUntil: "networkidle" });
    const lost = await fonts();
    // next/font names a family after the constant that declares it, so the 404's copy is "archivoLazy".
    expect(lost.families.some((family) => family.startsWith("archivo")), `the 404 should draw in Archivo, saw ${lost.families.join(", ")}`).toBe(true);
    expect(lost.families, "the 404 loaded a staff font").not.toEqual(expect.arrayContaining(["lora"]));
    await page.goto("/admin/sign-in", { waitUntil: "networkidle" });
    const staff = await fonts();
    expect(staff.families, "the staff pages loaded a public font").not.toEqual(expect.arrayContaining(["archivo"]));
    expect(staff.families, "the staff pages loaded a public font").not.toEqual(expect.arrayContaining(["plexMono"]));
    // The staff pages draw with two families (Lora and Instrument Sans). They are also sent preload hints for the three
    // public files, because the 404 shares the root tree and the bundler merges small style chunks; none is drawn with,
    // and a fourth would be a regression. This is a known limit (docs/HANDOVER.md), not the intended end state.
    expect(staff.files, "the staff pages fetched more font files than their own two and the known three hints").toBeLessThanOrEqual(5);
    await context.close();
  });
});

describe("loading the home page", () => {
  /** Layout shift the visitor did not cause, from navigation to a settled page. */
  async function shiftOnLoad(viewport: { width: number; height: number }, mobile: boolean, afterLoad?: (page: import("playwright").Page) => Promise<void>) {
    const { context, page } = await openPage({ mobile });
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      const w = window as unknown as { __shift: number };
      w.__shift = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as unknown as { value: number; hadRecentInput: boolean };
          if (!shift.hadRecentInput) w.__shift += shift.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/", { waitUntil: "load" });
    await afterLoad?.(page);
    await page.waitForFunction(() => document.querySelector('[data-section="problem"]')?.hasAttribute("data-scatter"), null, { timeout: 20_000 });
    await page.waitForTimeout(800);
    const shift = await page.evaluate(() => (window as unknown as { __shift: number }).__shift);
    await context.close();
    return shift;
  }
  it("does not move the page while it loads, on a desktop window and on a phone", async () => {
    expect(await shiftOnLoad({ width: 1280, height: 900 }, false), "layout shift on a desktop window").toBeLessThan(0.02);
    expect(await shiftOnLoad({ width: 390, height: 844 }, true), "layout shift on a phone").toBeLessThan(0.02);
  });
  it("does not move the page when the browser restores a scroll position inside the pinned section", async () => {
    const { context, page } = await openPage();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/", { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector('[data-section="problem"]')?.hasAttribute("data-scatter"), null, { timeout: 20_000 });
    await page.evaluate(() => {
      const target = document.getElementById("services");
      if (target) window.scrollTo(0, target.getBoundingClientRect().top + window.scrollY - 80);
    });
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => window.scrollY);
    await page.addInitScript(() => {
      const w = window as unknown as { __shift: number };
      w.__shift = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as unknown as { value: number; hadRecentInput: boolean };
          if (!shift.hadRecentInput) w.__shift += shift.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector('[data-section="problem"]')?.hasAttribute("data-scatter"), null, { timeout: 20_000 });
    await page.waitForTimeout(800);
    const after = await page.evaluate(() => window.scrollY);
    const shift = await page.evaluate(() => (window as unknown as { __shift: number }).__shift);
    expect(shift, "layout shift after reloading in the middle of the page").toBeLessThan(0.02);
    expect(Math.abs(after - before), "the restored scroll position drifted").toBeLessThan(40);
    await context.close();
  });
  it("does not hold the browser's main thread while the problem section works out where its scraps start", async () => {
    const { context, page } = await openPage();
    await page.addInitScript(() => {
      const w = window as unknown as { __long: number[] };
      w.__long = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) w.__long.push(entry.duration);
      }).observe({ type: "longtask", buffered: true });
    });
    await page.goto("/", { waitUntil: "load" });
    // Wait for the search to finish, not just to start: it runs in slices after the page is usable.
    await page.waitForFunction(() => document.querySelector('[data-section="problem"]')?.hasAttribute("data-scatter"), null, { timeout: 20_000 });
    await page.waitForTimeout(300);
    const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
    const total = long.reduce((sum, ms) => sum + ms, 0);
    // The search for clear starting places once blocked the page for about a second. It now works in slices.
    expect(Math.max(0, ...long), `a single task held the main thread: ${JSON.stringify(long)}`).toBeLessThan(100);
    expect(total, `long tasks while loading: ${JSON.stringify(long)}`).toBeLessThan(400);
    await context.close();
  });
});
