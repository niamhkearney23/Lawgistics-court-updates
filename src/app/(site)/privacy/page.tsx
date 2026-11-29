import type { Metadata } from "next";
import { Placeholder } from "@/components/placeholder";
import { confirmed } from "@/content/launch";
import { noticeSections, privacy } from "@/content/privacy";
import { site } from "@/content/site";
import { linkEmails } from "./link-emails";
import styles from "./privacy.module.css";

export const metadata: Metadata = {
  title: "Privacy notice",
  description:
    "What this site collects when you send an enquiry, what Lawgistics uses it for, how long it is kept, and how to see, correct or delete it.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  const sections = noticeSections();
  // Both come from the content files, so the reminder below disappears on its own once each is settled.
  const reviewed: boolean = confirmed.privacyNoticeReviewed;
  const entityKnown = Boolean(site.legalEntity && site.registrationNumber && site.registeredAddress);
  const showReminder = process.env.NODE_ENV !== "production" && !(reviewed && entityKnown);

  return (
    <>
      {showReminder ? (
        <div className={`lg-wrap ${styles.reviewNote}`}>
          <Placeholder title="legal review">
            {reviewed ? null : (
              <>
                This notice is a draft. It has not been legally reviewed, and it must be reviewed by a Malaysian lawyer before launch (see
                src/content/privacy.ts).{" "}
              </>
            )}
            {entityKnown ? null : (
              <>
                The registered business details are not all set (name, registration number and registered address), so the notice describes
                the operator instead of naming it in full. Add them in src/content/site.ts.
              </>
            )}
          </Placeholder>
        </div>
      ) : null}

      <section className={styles.hero} data-section="hero" aria-labelledby="privacy-title">
        <div className={`lg-wrap ${styles.heroIn}`}>
          <p className={`lg-label ${styles.kicker}`}>Personal data</p>
          <h1 id="privacy-title" className={`lg-display ${styles.title}`}>
            Privacy notice
          </h1>
          <p className={styles.lede}>What this site collects when you send an enquiry, what we use it for, and how to see, correct or delete it.</p>
          <dl className={styles.meta}>
            <div>
              <dt>Last updated</dt>
              <dd>{privacy.lastUpdated}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd className={styles.version}>{privacy.version}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className={styles.doc} data-section="notice">
        <div className={`lg-wrap ${styles.docIn}`}>
          <nav className={styles.index} aria-labelledby="contents-title">
            <h2 id="contents-title" className={`lg-label ${styles.indexTitle}`}>
              On this page
            </h2>
            <ol className={styles.indexList}>
              {sections.map((section, index) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>
                    <span className={styles.indexNo} aria-hidden="true">
                      {index + 1}
                    </span>
                    {section.heading}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className={styles.body}>
            {sections.map((section, index) => (
              <div key={section.id} className={styles.part}>
                <h2 id={section.id} className={styles.partTitle}>
                  <span className={styles.num} aria-hidden="true">
                    {index + 1}
                  </span>
                  {section.heading}
                </h2>
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{linkEmails(paragraph)}</p>
                ))}
                {section.items ? (
                  <ul className={styles.items}>
                    {section.items.map((item) => (
                      <li key={item}>{linkEmails(item)}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
