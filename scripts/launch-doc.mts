/**
 * Writes docs/LAUNCH.md from the launch list (src/content/launch.ts).
 *
 *   npm run launch:doc            rewrite the file
 *   npm run launch:doc -- --check   exit with an error if the file is out of date, and change nothing
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderLaunchDoc } from "../src/content/launch-doc.ts";

const target = fileURLToPath(new URL("../docs/LAUNCH.md", import.meta.url));
const wanted = renderLaunchDoc();

if (process.argv.includes("--check")) {
  const current = (() => {
    try {
      return readFileSync(target, "utf8");
    } catch {
      return "";
    }
  })();
  if (current !== wanted) {
    console.error("docs/LAUNCH.md is out of date. Run `npm run launch:doc`.");
    process.exit(1);
  }
  console.log("docs/LAUNCH.md is up to date.");
} else {
  writeFileSync(target, wanted);
  console.log("Wrote docs/LAUNCH.md.");
}
