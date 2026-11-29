import { pilot, timeline, timelineNote } from "@/content/pilot";
import shared from "./shared.module.css";
import styles from "./timeline.module.css";

const WEEKS = [1, 2, 3, 4, 5, 6];
const CHECK_INS = [1, 2, 3, 4];

/**
 * The place for time. What is handed over, and when, is the ledger under "What you receive": the six things are not
 * repeated here. This drawing keeps only what the ledger cannot say: how long each stretch lasts, the two moments
 * that matter (the team goes live, the review closes the six weeks) and the four weekly check-ins.
 */
export function Timeline() {
  return (
    <section className={`${shared.sec} ${shared.white} ${styles.timeline}`} data-section="timeline" aria-labelledby="timeline-title">
      <div className="lg-wrap">
        <div className={styles.head}>
          <h2 id="timeline-title" className={shared.h2}>
            The six weeks
          </h2>
          <p className={shared.sub}>{pilot.durationDetail}.</p>
        </div>

        <ul className={styles.key} aria-label="Key to the drawing">
          <li>
            <span className={`${styles.swatch} ${styles.swatchBar}`} aria-hidden="true" />A stretch of weeks
          </li>
          <li>
            <span className={`${styles.swatch} ${styles.swatchMoment}`} aria-hidden="true" />A moment
          </li>
          <li>
            <span className={`${styles.swatch} ${styles.swatchCheck}`} aria-hidden="true" />A weekly check-in
          </li>
        </ul>

        <div className={styles.drawing}>
          <ol className={styles.weeks} aria-hidden="true">
            {WEEKS.map((week) => (
              <li key={week}>Week {week}</li>
            ))}
          </ol>
          <div className={styles.gridlines} aria-hidden="true">
            {WEEKS.map((week) => (
              <span key={week} />
            ))}
          </div>

          <ol className={styles.phases}>
            {timeline.map((phase, index) => (
              <li key={phase.title} className={`${styles.phase} ${styles[`p${index}`]}`}>
                <div className={styles.text}>
                  <p className={styles.when}>{phase.when}</p>
                  <h3 className={styles.title}>{phase.title}</h3>
                  <p className={styles.detail}>{phase.detail}</p>
                </div>

                {index === 3 ? (
                  <div className={styles.route}>
                    <span className={styles.shape} aria-hidden="true" />
                    <ul className={styles.checks} aria-label="Check-ins, one each week">
                      {CHECK_INS.map((n) => (
                        <li key={n}>Check-in</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <span className={styles.shape} aria-hidden="true" />
                )}
              </li>
            ))}
          </ol>
        </div>

        <p className={styles.note}>{timelineNote}</p>
      </div>
    </section>
  );
}
