import Link from "next/link";
import { hero } from "@/content/home";
import { primaryAction } from "@/content/site";
import styles from "./hero.module.css";
import { Plan } from "./plan";

/** Section 1: the headline, the three-line promise, the one primary action, and the interactive plan of a practice. */
export function Hero() {
  return (
    <section className={styles.hero} data-section="hero" aria-labelledby="hero-title">
      <div className={`lg-wrap ${styles.grid}`}>
        <p className={`lg-label ${styles.kicker}`}>{hero.kicker}</p>

        <h1 className={styles.title} id="hero-title">
          {hero.headlineLines.map((line, i) => (
            <span key={line}>
              {i > 0 ? " " : null}
              <span className={i === hero.headlineLines.length - 1 ? styles.lineEnd : styles.line}>{line}</span>
            </span>
          ))}
        </h1>

        <div className={styles.aside}>
          <p className={styles.sub}>
            {hero.subhead.map((phrase, i) => (
              <span key={phrase}>
                {i > 0 ? " " : null}
                <span className={styles.subLine}>{phrase}</span>
              </span>
            ))}
          </p>
          <p className={styles.body}>{hero.body}</p>
          <div className={styles.actions}>
            <Link href={primaryAction.href} data-cta="enquiry" className="lg-btn lg-btn--live lg-btn--large">
              {primaryAction.label}
            </Link>
            <a href={hero.secondary.href} className="lg-link">
              {hero.secondary.label}
            </a>
          </div>
        </div>

        <div className={styles.planSlot}>
          <Plan />
        </div>
      </div>
    </section>
  );
}
