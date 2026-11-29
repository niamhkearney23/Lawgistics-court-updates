"use client";

import blockStyles from "@/components/blocks.module.css";
import { site } from "@/content/site";

/**
 * Shown in place of a public page that failed to render. It sits inside the site layout, so the header and
 * footer are still there. Nothing about the failure itself is shown: the detail belongs in the server logs.
 */
export default function SiteError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <section className={blockStyles.hero} aria-labelledby="error-title">
      <div className={`wrap ${blockStyles.heroGrid}`}>
        <div className={blockStyles.heroCopy} role="alert">
          <span className={`eyebrow ${blockStyles.mark}`}>This page did not load</span>
          <h1 id="error-title">Something went wrong on our side</h1>
          <p className={blockStyles.heroLede}>
            You can try again now. If you were sending us the enquiry form, it may not have reached us. If the page fails a second time, write to{" "}
            <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> and tell us which page you were on.
          </p>
          <div className={blockStyles.actions}>
            <button type="button" className="button" onClick={() => retry()}>
              Try again
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
