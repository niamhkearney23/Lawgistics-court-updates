import { opening } from "@/content/start";
import shared from "../pilot/shared.module.css";
import styles from "./opening.module.css";

/**
 * The day the practice opens, drawn as a wall with a door in it. The route comes in from the left, through the door, and
 * carries on: what happens before it on one side of the wall, and once the practice is open on the other. The words are
 * the offer's own; the drawing only says where the line falls.
 */
export function Opening() {
  const { before, after } = opening;
  return (
    <section className={`${shared.sec} ${shared.tint} ${styles.opening}`} data-section="opening" aria-labelledby="opening-title">
      <div className="lg-wrap">
        <h2 id="opening-title" className={shared.h2}>
          {opening.heading}
        </h2>

        <div className={styles.plan}>
          <div className={`${styles.leg} ${styles.before}`}>
            <p className={`lg-label ${styles.label}`}>{before.label}</p>
            <p className={styles.length}>{before.length}</p>
            <ul className={styles.lines}>
              {before.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>

          <div className={styles.wall} aria-hidden="true">
            <span className={styles.door}>{opening.door}</span>
          </div>

          <div className={`${styles.leg} ${styles.after}`}>
            <p className={`lg-label ${styles.label}`}>{after.label}</p>
            <p className={styles.length}>{after.length}</p>
            <ul className={styles.lines}>
              {after.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>

        <p className={styles.note}>
          {opening.note} {opening.timings}
        </p>
      </div>
    </section>
  );
}
