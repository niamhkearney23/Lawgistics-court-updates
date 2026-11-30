import { faqs, type Faq as FaqItem } from "@/content/pilot";
import shared from "./shared.module.css";
import styles from "./faq.module.css";

/**
 * Native <details> rows: the question is the summary, the answer is plain paragraphs. No script. The offer page shows
 * every question; a page for one audience (/start) passes the ones that audience asks first.
 */
export function Faq({ items = faqs, title = "What lawyers ask first" }: { items?: readonly FaqItem[]; title?: string }) {
  return (
    <section className={`${shared.sec} ${shared.white} ${styles.faq}`} data-section="faq" aria-labelledby="faq-title">
      <div className="lg-wrap">
        <div className={styles.layout}>
          <h2 id="faq-title" className={`${shared.h2} ${styles.title}`}>
            {title}
          </h2>

          <div className={styles.rows}>
            {items.map((faq) => (
              <details key={faq.question} className={styles.row}>
                <summary className={styles.question}>
                  <span>{faq.question}</span>
                  <span className={styles.sign} aria-hidden="true" />
                </summary>
                <div className={styles.answer}>
                  {faq.answer.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
