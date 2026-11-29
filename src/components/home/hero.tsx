import Link from "next/link";
import { StatusTag } from "@/components/status-tag";
import { hero, osDemo, practiceStages } from "@/content/home";
import { os } from "@/content/os";
import { primaryAction } from "@/content/site";
import styles from "./hero.module.css";
import { Plan } from "./plan";

/** The pilot's own line in the plan, from the first room: its status words ("Available today") and its short link label. */
const pilotRow = practiceStages[0]!.today;

/**
 * Section 1: the headline, the three-line promise, the one primary action, and the interactive plan of a practice.
 * Under the action sits the commercial key, two ruled rows: what can be bought today (solid rule) and what is in
 * development (dashed rule). Both are plain links, so the one primary action stays the only button.
 */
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
          </div>
          <ul className={styles.key} aria-label={hero.secondary.label}>
            <li className={styles.row}>
              <StatusTag status={pilotRow.status} label={pilotRow.label} />
              <a href={hero.secondary.href} className="lg-link">
                {pilotRow.link?.label}
              </a>
            </li>
            <li className={`${styles.row} ${styles.rowDashed}`}>
              <StatusTag status="testing" label={osDemo.kicker} />
              <Link href="/os" className="lg-link">
                {os.name}
              </Link>
            </li>
          </ul>
        </div>

        <div className={styles.planSlot}>
          <Plan />
        </div>
      </div>
    </section>
  );
}
