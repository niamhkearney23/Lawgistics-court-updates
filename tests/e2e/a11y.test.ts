import { afterAll, describe, expect, it } from "vitest";
import { BASE, closeBrowser, getBrowser } from "./helpers";

/**
 * Accessibility behaviours that depend on how the browser is set up rather than on the markup alone: larger browser
 * text, forced colours (Windows high contrast) and the phone menu. Added after the four-lens review.
 */

const PAGES = ["/", "/start", "/pilot", "/os", "/about", "/discuss", "/privacy"];

afterAll(async () => {
  await closeBrowser();
});

describe("larger browser text (WCAG 1.4.4)", () => {
  // The page wrapper clips sideways overflow, so a page that overflows has no scrollbar and its content is
  // unreachable. These checks read the wrapper itself rather than the document.
  for (const px of [24, 32]) {
    it(`does not push content off a phone screen at a ${px}px default font size`, async () => {
      const browser = await getBrowser();
      for (const path of PAGES) {
        const context = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, locale: "en-MY" });
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send("Page.enable");
        await cdp.send("Page.setFontSizes", { fontSizes: { standard: px, fixed: Math.round((px * 13) / 16) } });
        await page.goto(path, { waitUntil: "networkidle" });
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 700) {
            window.scrollTo(0, y);
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
          window.scrollTo(0, 0);
        });
        const over = await page.evaluate(() => {
          const wrapper = document.querySelector(".lgx") as HTMLElement;
          return wrapper.scrollWidth - wrapper.clientWidth;
        });
        expect(over, `${path} is ${over}px too wide at a ${px}px default font size`).toBeLessThanOrEqual(0);
        await context.close();
      }
    });
  }
});

describe("keyboard focus under the sticky header (WCAG 2.4.11)", () => {
  // Moving backwards through a page scrolls each control to the top edge. The header is sticky, so without a scroll
  // margin on the control it lands underneath. Forward movement puts it at the bottom edge and never fails.
  const WALKS: Array<{ path: string; width: number; height: number }> = [
    { path: "/privacy", width: 390, height: 844 },
    { path: "/start", width: 390, height: 844 },
    { path: "/start", width: 1280, height: 720 },
    { path: "/pilot", width: 1280, height: 900 },
    { path: "/", width: 1280, height: 720 },
    { path: "/discuss", width: 390, height: 600 },
  ];
  for (const walk of WALKS) {
    it(`never leaves the focused control hidden by the header on ${walk.path} at ${walk.width} by ${walk.height}`, async () => {
      const browser = await getBrowser();
      const context = await browser.newContext({ baseURL: BASE, viewport: { width: walk.width, height: walk.height }, locale: "en-MY" });
      const page = await context.newPage();
      await page.goto(walk.path, { waitUntil: "networkidle" });
      const hidden: string[] = [];
      for (let press = 0; press < 70; press += 1) {
        await page.keyboard.press("Shift+Tab");
        await page.waitForTimeout(30);
        const state = await page.evaluate(() => {
          const element = document.activeElement as HTMLElement | null;
          const header = document.querySelector("header");
          if (!element || !header || element === document.body || header.contains(element) || element.classList.contains("lg-vh")) return null;
          // A radio or checkbox is drawn by its label, which carries the ring: judge the visible box.
          const target = element.matches('input[type="radio"], input[type="checkbox"]') ? (element.closest("label") ?? element) : element;
          const box = target.getBoundingClientRect();
          // Being near the header is not being hidden by it: the skip link is drawn above the header on purpose. What
          // matters is what is on top at the control's own centre (WCAG 2.4.11: not entirely hidden by author content).
          const x = Math.min(Math.max(box.left + box.width / 2, 0), window.innerWidth - 1);
          const y = Math.min(Math.max(box.top + box.height / 2, 0), window.innerHeight - 1);
          const topmost = document.elementFromPoint(x, y);
          const coveredByHeader = Boolean(topmost && header.contains(topmost));
          return { top: box.top, bottom: box.bottom, header: header.getBoundingClientRect().bottom, coveredByHeader, name: (element.textContent ?? element.getAttribute("name") ?? element.tagName).trim().slice(0, 40) };
        });
        if (state && state.coveredByHeader && state.top < state.header - 1 && state.bottom > 0) hidden.push(`${state.name}: top ${Math.round(state.top)} under header ${Math.round(state.header)}`);
      }
      await context.close();
      expect(hidden, `${walk.path} hides focused controls under the header`).toEqual([]);
    });
  }
});

describe("forced colours", () => {
  it("still shows which radio answer is selected on the enquiry form", async () => {
    const browser = await getBrowser();
    const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 }, forcedColors: "active", locale: "en-MY" });
    const page = await context.newPage();
    await page.goto("/discuss", { waitUntil: "networkidle" });
    const first = page.locator('input[type="radio"]').first();
    await first.check({ force: true });
    const marks = await first.evaluate((input) => {
      const box = input.nextElementSibling as HTMLElement;
      const canvas = getComputedStyle(document.body).backgroundColor;
      return { mark: getComputedStyle(box, "::after").backgroundColor, canvas };
    });
    expect(marks.mark, "the selected mark is the same colour as the page, so it cannot be seen").not.toBe(marks.canvas);
    await context.close();
  });
});

describe("the phone menu", () => {
  it("closes when a visitor taps outside it", async () => {
    const browser = await getBrowser();
    const context = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "en-MY" });
    const page = await context.newPage();
    await page.goto("/pilot", { waitUntil: "networkidle" });
    const toggle = page.locator("summary", { hasText: "Menu" });
    await toggle.click();
    const panel = page.getByRole("navigation", { name: "Main, small screens" });
    await expect.poll(() => panel.isVisible()).toBe(true);
    await page.mouse.click(195, 700);
    await expect.poll(() => panel.isVisible()).toBe(false);
    await context.close();
  });
});
