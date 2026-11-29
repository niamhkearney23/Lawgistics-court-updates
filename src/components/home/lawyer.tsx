import { essay } from "@/content/home";
import styles from "./lawyer.module.css";

/**
 * Section 6: the independent lawyer. Quiet after the loud sections: set in type, no pictures, nothing invented. The headline
 * runs heavy then light, the three paragraphs step across the page, and the closing line is set as large as the page allows.
 */
export function Lawyer() {
  const [lead, second, third] = essay.paragraphs;
  return (
    <section className={styles.lawyer} data-section="lawyer" id="lawyer" aria-labelledby="lawyer-title">
      <div className="lg-wrap">
        <p className="lg-label">{essay.kicker}</p>
        <h2 className={styles.title} id="lawyer-title">
          <span className={styles.heavy}>{essay.headlineParts[0]}</span> <span className={styles.light}>{essay.headlineParts[1]}</span>
        </h2>

        <div className={styles.text}>
          <p className={styles.lead}>{lead}</p>
          <p className={styles.second}>{second}</p>
          <p className={styles.third}>{third}</p>
        </div>

        <p className={styles.close}>
          {essay.closingLines.map((line, i) => (
            <span key={line}>
              {i > 0 ? " " : null}
              <span className={styles.closeLine}>{line}</span>
            </span>
          ))}
        </p>
        <p className={styles.signed}>
          <span className={styles.rule} aria-hidden="true" />
          {essay.signed}
        </p>
      </div>
    </section>
  );
}
