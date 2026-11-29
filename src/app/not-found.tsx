import type { Metadata } from "next";
import Link from "next/link";
import { PageHero, blockStyles } from "@/components/blocks";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { pilot } from "@/content/pilot";
import { primaryAction } from "@/content/site";
import styles from "./not-found.module.css";

export const metadata: Metadata = {
  title: "Page not found",
  description: "There is no page at this address. Start again from the home page, the pilot or the enquiry form.",
};

/**
 * Shown for any address the site does not have. This file sits outside the (site) route group, so it brings
 * its own skip link, header, main landmark and footer, the same as src/app/(site)/layout.tsx.
 */
export default function NotFound() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to the main content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <PageHero
          eyebrow="Page not found"
          title="There is no page at this address"
          lede="The link you followed may be out of date, or the address may have been mistyped. The pages listed here are the best places to start."
          aside={
            <nav aria-labelledby="routes-title">
              <h2 id="routes-title" className={blockStyles.asideTitle}>
                Where to go from here
              </h2>
              <ul className={`ruled ${styles.routes}`}>
                <li>
                  <Link href="/" className="arrow-link">
                    The home page
                  </Link>
                </li>
                <li>
                  <Link href="/pilot" className="arrow-link">
                    The {pilot.name}
                  </Link>
                </li>
                <li>
                  <Link href={primaryAction.href} className="arrow-link">
                    {primaryAction.label}
                  </Link>
                </li>
              </ul>
            </nav>
          }
        />
      </main>
      <SiteFooter />
    </>
  );
}
