"use client";

import { site } from "@/content/site";
import styles from "./global-error.module.css";

/**
 * The last resort: shown only when the root layout itself fails, so it must supply its own document.
 * It is deliberately small. Nothing about the failure is shown: the detail belongs in the server logs.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-MY">
      <body className={styles.body}>
        <title>{`Something went wrong | ${site.name}`}</title>
        <main className={styles.main}>
          <p className={styles.brand}>{site.name}</p>
          <h1>Something went wrong on our side</h1>
          <p>The site could not show this page. You can try again now.</p>
          <p>
            <button type="button" className={styles.retry} onClick={() => retry()}>
              Try again
            </button>
          </p>
          <p>
            If it fails a second time, write to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
          </p>
        </main>
      </body>
    </html>
  );
}
