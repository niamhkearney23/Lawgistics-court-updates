import Link from "next/link";
import { closing } from "@/content/home";
import { primaryAction } from "@/content/site";
import styles from "./cta.module.css";

/**
 * Section 7: the closing action. The route arrives at a door drawn in plan, and the one button is where it ends.
 * The route and the door sit in their own lane, clear of the words.
 */
export function Cta() {
  return (
    <section className={styles.cta} data-section="cta" id="discuss" aria-labelledby="cta-title">
      <div className={styles.wall} aria-hidden="true">
        <span className={styles.wallA} />
        <span className={styles.door}>
          <span className={styles.leaf} />
          <span className={styles.arc} />
        </span>
        <span className={styles.wallB} />
      </div>
      <span className={styles.route} aria-hidden="true" />

      <div className={`lg-wrap ${styles.stage}`}>
        <h2 className={styles.title} id="cta-title">
          {closing.headlineLines.map((line, i) => (
            <span key={line}>
              {i > 0 ? " " : null}
              <span className={styles.line}>{line}</span>
            </span>
          ))}
        </h2>
        <p className={styles.body}>{closing.body}</p>
        <div className={styles.action}>
          <Link href={primaryAction.href} data-cta="enquiry" className="lg-btn lg-btn--live lg-btn--large">
            {primaryAction.label}
          </Link>
        </div>
      </div>
    </section>
  );
}
