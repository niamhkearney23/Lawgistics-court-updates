/**
 * Prints what still has to be supplied, decided or confirmed before the site goes live.
 *
 *   npm run launch:check            list everything
 *   npm run launch:check -- --strict   also exit with an error while any blocking item is open
 *
 * The same list is shown, with this deployment's configuration, at /admin/launch.
 */
import { launchItems } from "../src/content/launch.ts";

const items = launchItems();
const blocking = items.filter((item) => item.blocking);
const openBlocking = blocking.filter((item) => !item.done);

const line = (item: (typeof items)[number]) => `  [${item.done ? "done" : "OPEN"}] ${item.title}\n         ${item.detail}\n`;

console.log(`\nBefore the site goes live (${blocking.length - openBlocking.length} of ${blocking.length} done)\n`);
for (const item of blocking) console.log(line(item));
console.log("Worth doing\n");
for (const item of items.filter((entry) => !entry.blocking)) console.log(line(item));

if (openBlocking.length > 0) {
  console.log(`${openBlocking.length} blocking item(s) still open.\n`);
  if (process.argv.includes("--strict")) process.exit(1);
} else {
  console.log("Nothing blocking is open.\n");
}
