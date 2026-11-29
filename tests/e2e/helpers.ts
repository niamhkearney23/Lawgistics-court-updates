import pg from "pg";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

/** Shared plumbing for the browser tests: one browser, pages that record what went wrong, and database access. */

export const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3471";

export const SIGN_IN = {
  email: "e2e-owner@example.test",
  password: "an end-to-end test passphrase",
};

let browser: Browser | undefined;

export async function getBrowser(): Promise<Browser> {
  browser ??= await chromium.launch();
  return browser;
}

export async function closeBrowser(): Promise<void> {
  await browser?.close();
  browser = undefined;
}

export interface Watched {
  context: BrowserContext;
  page: Page;
  /** Console errors, page errors and Content-Security-Policy violations seen so far. */
  problems: string[];
}

export async function openPage(options: { mobile?: boolean; javaScript?: boolean; reducedMotion?: boolean } = {}): Promise<Watched> {
  const context = await (await getBrowser()).newContext({
    baseURL: BASE,
    viewport: options.mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    isMobile: Boolean(options.mobile),
    hasTouch: Boolean(options.mobile),
    javaScriptEnabled: options.javaScript ?? true,
    reducedMotion: options.reducedMotion ? "reduce" : "no-preference",
    locale: "en-MY",
    timezoneId: "Asia/Kuala_Lumpur",
  });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  return { context, page, problems };
}

let pool: pg.Pool | undefined;

/** Direct access to the test database, to check what was really saved. */
export async function sql<Row extends Record<string, unknown>>(text: string, params: unknown[] = []): Promise<Row[]> {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) throw new Error("E2E_DATABASE_URL is not set: run these tests with `npm run test:e2e`.");
  pool ??= new pg.Pool({ connectionString: url, max: 2 });
  return (await pool.query(text, params)).rows as Row[];
}

export async function closeSql(): Promise<void> {
  await pool?.end();
  pool = undefined;
}

export async function signIn(page: Page): Promise<void> {
  await page.goto("/admin/sign-in");
  await page.getByLabel("Email").fill(SIGN_IN.email);
  await page.getByLabel("Password").fill(SIGN_IN.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => url.pathname === "/admin");
}

/**
 * How far the page is wider than the window: anything above zero means sideways scrolling.
 *
 * The public page wrapper (.lgx) clips sideways overflow, so the document itself never overflows there and a page
 * that is too wide has no scrollbar: its content is simply unreachable. Measure the wrapper where there is one, and
 * the document everywhere else (the staff pages).
 */
export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => {
    const target = (document.querySelector(".lgx") as HTMLElement | null) ?? document.documentElement;
    return target.scrollWidth - target.clientWidth;
  });
}

/**
 * Every piece of text a visitor, a search engine or a screen reader can be given by a page: the text of the body
 * (script and style excluded, closed FAQ answers included), the content of every meta tag, and every aria-label,
 * alt and title. Used to enforce the copy rules on what is rendered rather than on the files it came from.
 */
export async function renderedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const parts: string[] = [document.title];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(parent.tagName)) continue;
      parts.push(node.textContent ?? "");
    }
    for (const meta of Array.from(document.querySelectorAll("meta[content]"))) parts.push(meta.getAttribute("content") ?? "");
    for (const element of Array.from(document.querySelectorAll("[aria-label], [alt], [title]"))) {
      for (const name of ["aria-label", "alt", "title"]) {
        const value = element.getAttribute(name);
        if (value) parts.push(value);
      }
    }
    return parts.join("\n");
  });
}

/**
 * Every computed colour on the page that is red or orange: text, backgrounds, borders, outlines, SVG fills and strokes,
 * on elements and on their ::before and ::after. The public site has no accent colour, so this should be empty.
 * Returns up to 500 offenders as "selector property value" so a failure says where the colour came from.
 */
export async function redColours(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const props = [
      "color",
      "backgroundColor",
      "borderTopColor",
      "borderRightColor",
      "borderBottomColor",
      "borderLeftColor",
      "outlineColor",
      "fill",
      "stroke",
      "textDecorationColor",
      "caretColor",
      "columnRuleColor",
    ] as const;
    const isRed = (value: string): boolean => {
      const match = value.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?\s*\)/);
      if (!match) return false;
      const [r, g, b] = [Number(match[1]), Number(match[2]), Number(match[3])];
      const alpha = match[4] === undefined ? 1 : match[4].endsWith("%") ? Number.parseFloat(match[4]) / 100 : Number(match[4]);
      if (alpha < 0.05) return false;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max < 60 || (max - min) / max < 0.3) return false; // dark or grey: ink, paper and their tints
      // Red and orange: red is the strongest channel and clearly above blue.
      return r === max && r - b > 40 && (g - b < r - b) ;
    };
    const found: string[] = [];
    const describe = (element: Element) => `${element.tagName.toLowerCase()}${element.className && typeof element.className === "string" ? "." + element.className.split(/\s+/).slice(0, 2).join(".") : ""}`;
    for (const element of Array.from(document.querySelectorAll("body, body *"))) {
      for (const pseudo of [null, "::before", "::after"] as const) {
        const style = getComputedStyle(element, pseudo);
        if (pseudo && (style.content === "none" || style.content === "normal")) continue;
        for (const prop of props) {
          const value = style[prop];
          if (value && isRed(value)) {
            found.push(`${describe(element)}${pseudo ?? ""} ${prop} ${value}`);
            if (found.length >= 500) return found;
          }
        }
      }
    }
    return found;
  });
}
