"use client";

import { site } from "@/content/site";
import styles from "./global-error.module.css";

/**
 * The last resort: shown only when the root layout itself fails, so it must supply its own document.
 * It is deliberately small, and it uses nothing from the public design system except what its own module
 * repeats. Nothing about the failure is shown: the detail belongs in the server logs.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-MY">
      <body className={styles.body}>
        <title>{`Something went wrong | ${site.name}`}</title>
        <main className={styles.main}>
          <p className={styles.brand}>{site.name}</p>
          <p className={styles.label}>This page did not load</p>
          <h1>Something went wrong on our side</h1>
          <p className={styles.lede}>The site could not show this page. You can try again now.</p>
          <p className={styles.actions}>
            <button type="button" className={styles.retry} onClick={() => retry()}>
              Try again
            </button>
          </p>
          <p className={styles.lede}>
            If it fails a second time, write to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
          </p>
          <svg className={styles.rule} viewBox="0 0 1000 60" aria-hidden="true" focusable="false">
            <path className={styles.solid} d="M0 30H380" />
            <path className={styles.tick} d="M396 14L384 46M412 14L400 46" />
            <path className={styles.dotted} d="M430 30H962" />
            <circle className={styles.station} cx="972" cy="30" r="8" />
          </svg>
        </main>
      </body>
    </html>
  );
}
