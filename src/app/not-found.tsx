import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell } from "@/components/public-shell";
import { pilot } from "@/content/pilot";
import { primaryAction } from "@/content/site";
import { archivoLazy, plexMonoLazy } from "./not-found-fonts";
import styles from "./not-found.module.css";

export const metadata: Metadata = {
  title: "Page not found",
  description: "There is no page at this address. Start again from the home page, the pilot or the enquiry form.",
  // No robots entry: Next.js adds its own `noindex` to every 404, and a second tag would only repeat it.
};

/**
 * Shown for any address the site does not have, with a 404 status. This file sits outside the (site) route
 * group, so it wraps itself in the same shell: fonts, skip link, header, main landmark and footer. Its fonts are
 * the copies that are not preloaded (see not-found-fonts.ts), because this file is part of the root tree that the
 * staff pipeline shares.
 */
export default function NotFound() {
  return (
    <PublicShell fontClasses={`${archivoLazy.variable} ${plexMonoLazy.variable}`}>
      <section className={styles.hero} data-section="hero" aria-labelledby="not-found-title">
        <div className="lg-wrap">
          <p className={`lg-label ${styles.kicker}`}>Page not found</p>
          <h1 id="not-found-title" className={`lg-display ${styles.title}`}>
            There is no page here
          </h1>
          <p className={styles.lede}>
            The link you followed may be out of date, or the address may have been mistyped. The pages listed below are the best places to start.
          </p>

          {/* A route that stops at a wall, with a room beyond it that has not been drawn in. Decorative. */}
          <svg className={styles.plan} viewBox="0 0 1000 200" aria-hidden="true" focusable="false">
            <path className={styles.proposed} d="M600 36H960V164H600" />
            <path className={styles.wall} d="M600 16V184" />
            <path className={styles.route} d="M0 100H562" />
            <circle className={styles.station} cx="574" cy="100" r="8" />
            <path className={styles.dim} d="M600 196H960M600 190V202M960 190V202" />
          </svg>
        </div>
      </section>

      <section className={styles.ways} data-section="ways" aria-labelledby="ways-title">
        <div className="lg-wrap">
          <h2 id="ways-title" className={`lg-label ${styles.waysTitle}`}>
            Where to go from here
          </h2>
          <nav aria-labelledby="ways-title">
            <ul className={styles.routes}>
              <li>
                <Link href="/">The home page</Link>
              </li>
              <li>
                <Link href="/pilot">The {pilot.name}</Link>
              </li>
              <li>
                <Link href={primaryAction.href} data-cta="enquiry">
                  {primaryAction.label}
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </section>
    </PublicShell>
  );
}
