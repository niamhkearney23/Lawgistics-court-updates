/**
 * Prints what still has to be supplied, decided or confirmed before the site goes live.
 *
 *   npm run launch:check            list everything
 *   npm run launch:check -- --strict   also exit with an error while any blocking item is open
 *
 * The same list is shown, with this deployment's configuration, at /admin/launch.
 *
 * It also checks the address the site will be served from. Canonical links, the sitemap, robots.txt and the
 * share image all take their address from SITE_URL (or Netlify's own URL variable) and fall back to
 * http://localhost:3000 without one. That cannot be made to fail the build, because a preview or a local build
 * has no address, so it is reported here: as a warning, and as a failure under --strict.
 */
import { launchItems } from "../src/content/launch.ts";

const items = launchItems();
const blocking = items.filter((item) => item.blocking);
const openBlocking = blocking.filter((item) => !item.done);
const strict = process.argv.includes("--strict");

const line = (item: (typeof items)[number]) => `  [${item.done ? "done" : "OPEN"}] ${item.title}\n         ${item.detail}\n`;

/** What is wrong with the configured address, or null when it is fit for a live site. */
function addressProblem(): string | null {
  const address = (process.env.SITE_URL?.trim() || process.env.URL?.trim() || "");
  if (!address) {
    return "Neither SITE_URL nor URL is set, so canonical links, the sitemap, robots.txt and the share image will point at http://localhost:3000. Set SITE_URL to the address the site is served from, for example https://example.my.";
  }
  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    return `SITE_URL is "${address}", which is not an absolute address. Include the scheme, for example https://example.my. The build fails on a value like this.`;
  }
  const production = process.env.NODE_ENV === "production" || process.env.CONTEXT === "production";
  if (production && parsed.protocol !== "https:") return `SITE_URL is ${address}: a live site is served over https.`;
  if (production && ["localhost", "127.0.0.1"].includes(parsed.hostname)) return `SITE_URL is ${address}, which is this machine, not the live address.`;
  return null;
}

const problem = addressProblem();

console.log(`\nBefore the site goes live (${blocking.length - openBlocking.length} of ${blocking.length} done)\n`);
for (const item of blocking) console.log(line(item));
console.log("Worth doing\n");
for (const item of items.filter((entry) => !entry.blocking)) console.log(line(item));

if (problem) console.log(`WARNING: site address. ${problem}\n`);

if (openBlocking.length > 0) {
  console.log(`${openBlocking.length} blocking item(s) still open.\n`);
} else {
  console.log("Nothing blocking is open.\n");
}

if (strict && (openBlocking.length > 0 || problem)) process.exit(1);
