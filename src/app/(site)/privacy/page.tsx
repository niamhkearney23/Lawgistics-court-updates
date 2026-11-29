import type { Metadata } from "next";
import { PageHero, blockStyles } from "@/components/blocks";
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
  const entityKnown = Boolean(site.legalEntity);

  return (
    <>
      <PageHero
        eyebrow="Personal data"
        title="Privacy notice"
        lede="What this site collects when you send an enquiry, what we use it for, and how to see, correct or delete it."
        aside={
          <div className="stack">
            <dl className="spec">
              <div>
                <dt>Last updated</dt>
                <dd>{privacy.lastUpdated}</dd>
              </div>
              <div>
                <dt>Version</dt>
                <dd className="numeric">{privacy.version}</dd>
              </div>
            </dl>
            {reviewed && entityKnown ? null : (
              <Placeholder title="legal review">
                {reviewed ? null : (
                  <>
                    This notice is a draft. It has not been legally reviewed, and it must be reviewed by a Malaysian lawyer before launch (see
                    src/content/privacy.ts).{" "}
                  </>
                )}
                {entityKnown ? null : (
                  <>
                    The registered business name is not yet set, so the notice describes the operator instead of naming it. Add the name in
                    src/content/site.ts.
                  </>
                )}
              </Placeholder>
            )}
          </div>
        }
      />

      <div className="section section--paper">
        <div className="wrap spread">
          <nav className={styles.contents} aria-labelledby="contents-title">
            <h2 id="contents-title" className={blockStyles.asideTitle}>
              On this page
            </h2>
            <ol className={styles.contentsList}>
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.heading}</a>
                </li>
              ))}
            </ol>
          </nav>

          <div className={`measure ${styles.notice}`}>
            {sections.map((section) => (
              <div key={section.id} className={styles.part}>
                <h2 id={section.id}>{section.heading}</h2>
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{linkEmails(paragraph)}</p>
                ))}
                {section.items ? (
                  <ul className="list">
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
