import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { launchItems } from "@/content/launch";
import { renderLaunchDoc } from "@/content/launch-doc";

describe("docs/LAUNCH.md", () => {
  it("is the launch list as the pipeline shows it, in the same two groups", () => {
    const file = readFileSync(new URL("../docs/LAUNCH.md", import.meta.url), "utf8");
    expect(file, "docs/LAUNCH.md is out of date: run `npm run launch:doc`").toBe(renderLaunchDoc());
  });

  it("lists every blocking item before the line that starts the second group, and no other", () => {
    const file = renderLaunchDoc();
    const split = file.indexOf("## Worth doing");
    expect(split).toBeGreaterThan(0);
    const [before, after] = [file.slice(0, split), file.slice(split)];
    for (const item of launchItems()) {
      const where = item.blocking ? before : after;
      expect(where, `${item.id} is in the wrong group`).toContain(`**${item.title}.**`);
    }
  });

  it("publishes no price and no private detail", () => {
    const file = renderLaunchDoc();
    expect(file).not.toMatch(/RM\s?\d/);
    expect(file).not.toMatch(/@gmail\.|@outlook\./i);
  });
});
