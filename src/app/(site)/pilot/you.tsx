import { faqs, responsibilities } from "@/content/pilot";
import shared from "./shared.module.css";
import styles from "./you.module.css";

/**
 * A short name for each line of the schedule, in the same order as `responsibilities` in src/content/pilot.ts.
 * They label the lines so the schedule can be scanned; the lines themselves are rendered from the content.
 */
const LABELS = [
  "The decision-maker",
  "Administrator access",
  "Recent enquiries",
  "Training attendance",
  "The four weeks in use",
  "Your professional duties",
];

const TIME_QUESTION = "How much of our time will it take?";

export function You() {
  const time = faqs.find((faq) => faq.question === TIME_QUESTION)?.answer[0];
  return (
    <section className={`${shared.sec} ${shared.paper} ${styles.you}`} data-section="you" aria-labelledby="you-title">
      <div className="lg-wrap">
        <div className={styles.head}>
          <h2 id="you-title" className={shared.h2}>
            What we need from you
          </h2>
          <p className={shared.sub}>Stated plainly, so nobody is surprised in week two.</p>
        </div>

        <dl className={styles.schedule}>
          {responsibilities.map((line, index) => (
            <div key={line} className={styles.row}>
              <dt className={styles.label}>{LABELS[index] ?? ""}</dt>
              <dd className={styles.line}>{line}</dd>
            </div>
          ))}
        </dl>

        {time ? (
          <div className={`lg-night ${styles.time}`} data-night>
            <p className={`lg-label ${styles.timeLabel}`}>How much of your time</p>
            <p className={styles.timeText}>{time}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
