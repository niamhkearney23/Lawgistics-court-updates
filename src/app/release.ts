import { launchItems } from "@/content/launch";

/**
 * The release gate for search engines. A blocking launch item is one the site should not go live without
 * (src/content/launch.ts, listed at /admin/launch and by `npm run launch:check`). While any is open the public
 * pages ask not to be indexed, robots.txt disallows everything, and the sitemap stays. Once the last blocking
 * item is done the same code lets the pages be found, with no other change.
 *
 * It does not stop a build: a preview or a staging copy has to be buildable. It only keeps an unapproved site
 * out of search results. `launch:check --strict` is the command that fails.
 */
export function openBlockingItems() {
  return launchItems().filter((item) => item.blocking && !item.done);
}

export function indexingOpen(): boolean {
  return openBlockingItems().length === 0;
}
