import { afterEach, describe, expect, it } from "vitest";
import { indexingOpen, openBlockingItems } from "@/app/release";
import robots from "@/app/robots";
import { launchItems } from "@/content/launch";
import { siteUrl } from "@/content/site";

/**
 * The release gate (src/app/release.ts) and the address helper. While any blocking launch item is open the public
 * pages and robots.txt keep the site out of search; once none is, indexing opens with no other change.
 */

const saved = { SITE_URL: process.env.SITE_URL, URL: process.env.URL };

afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("the release gate", () => {
  it("is open exactly when no blocking launch item is open", () => {
    const open = launchItems().filter((item) => item.blocking && !item.done);
    expect(openBlockingItems().map((item) => item.id)).toEqual(open.map((item) => item.id));
    expect(indexingOpen()).toBe(open.length === 0);
  });

  it("makes robots.txt disallow everything while it is closed, and keeps the pipeline out either way", () => {
    const rules = [robots().rules].flat();
    expect(rules).toHaveLength(1);
    const rule = rules[0];
    if (!rule) throw new Error("robots() returned no rule");
    const disallow = [rule.disallow ?? []].flat();
    expect(disallow).toContain("/admin");
    expect(disallow).toContain("/discuss/received");
    if (indexingOpen()) {
      expect(disallow).not.toContain("/");
      expect(rule.allow).toBe("/");
    } else {
      expect(disallow).toContain("/");
    }
  });

  it("keeps the sitemap in robots.txt whichever way it goes", () => {
    expect(robots().sitemap).toMatch(/\/sitemap\.xml$/);
  });
});

describe("siteUrl", () => {
  it("uses SITE_URL, then the platform URL, then localhost, and ignores a blank value", () => {
    process.env.SITE_URL = "https://example.my/";
    process.env.URL = "https://platform.example";
    expect(siteUrl()).toBe("https://example.my");
    process.env.SITE_URL = "   ";
    expect(siteUrl()).toBe("https://platform.example");
    process.env.SITE_URL = "";
    process.env.URL = "";
    expect(siteUrl()).toBe("http://localhost:3000");
    delete process.env.SITE_URL;
    delete process.env.URL;
    expect(siteUrl()).toBe("http://localhost:3000");
  });
});
