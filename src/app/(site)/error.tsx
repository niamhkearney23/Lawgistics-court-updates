"use client";

import { site } from "@/content/site";
import styles from "./error.module.css";

/**
 * Shown in place of a public page that failed to render. It sits inside the site layout, so the header and
 * footer are still there. Nothing about the failure itself is shown: the detail belongs in the server logs.
 */
export default function SiteError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <section className={styles.hero} data-section="hero" aria-labelledby="error-title">
      <div className="lg-wrap">
        <div role="alert">
          <p className={`lg-label ${styles.kicker}`}>This page did not load</p>
          <h1 id="error-title" className={`lg-display ${styles.title}`}>
            Something went wrong on our side
          </h1>
          <p className={styles.lede}>
            You can try again now. If you were sending us the enquiry form, it may not have reached us. If the page fails a second time, write to{" "}
            <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> and tell us which page you were on.
          </p>
        </div>
        <div className={styles.actions}>
          <button type="button" className="lg-btn" onClick={() => retry()}>
            Try again
          </button>
        </div>

        {/* A route that is interrupted and picks up again further on. Decorative. */}
        <svg className={styles.plan} viewBox="0 0 1000 60" aria-hidden="true" focusable="false">
          <path className={styles.solid} d="M0 30H380" />
          <path className={styles.tick} d="M396 14L384 46M412 14L400 46" />
          <path className={styles.dotted} d="M430 30H962" />
          <circle className={styles.station} cx="972" cy="30" r="8" />
        </svg>
      </div>
    </section>
  );
}
