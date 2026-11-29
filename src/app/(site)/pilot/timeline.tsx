import { pilotArtifacts } from "@/content/home";
import { pilot, timeline, timelineNote } from "@/content/pilot";
import shared from "./shared.module.css";
import styles from "./timeline.module.css";

/**
 * Which of the six things the practice keeps arrive with each of the five phases, as indexes into
 * pilotArtifacts (src/content/home.ts): the map comes out of the review, the workflow, tools and templates out
 * of set-up, the quick reference out of the training session, and the written review closes week 6.
 */
const KEEPS_BY_PHASE: readonly (readonly number[])[] = [[0], [1, 2, 3], [4], [], [5]];

const WEEKS = [1, 2, 3, 4, 5, 6];
const CHECK_INS = [1, 2, 3, 4];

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

        <p className={styles.key}>
          <span className={styles.keyTag} aria-hidden="true" />
          What you keep, placed at the week it arrives
        </p>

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
            {timeline.map((phase, index) => {
              const keeps = (KEEPS_BY_PHASE[index] ?? []).flatMap((at) => {
                const keep = pilotArtifacts[at];
                return keep ? [keep] : [];
              });
              return (
                <li key={phase.title} className={`${styles.phase} ${styles[`p${index}`]}`}>
                  <span className={styles.shape} aria-hidden="true" />

                  <div className={styles.text}>
                    <p className={styles.when}>{phase.when}</p>
                    <h3 className={styles.title}>{phase.title}</h3>
                    <p className={styles.detail}>{phase.detail}</p>
                  </div>

                  {index === 3 ? (
                    <ul className={styles.checks} aria-label="Check-ins, one each week">
                      {CHECK_INS.map((n) => (
                        <li key={n}>Check-in</li>
                      ))}
                    </ul>
                  ) : null}

                  {keeps.length > 0 ? (
                    <ul className={styles.keeps} aria-label="What you keep">
                      {keeps.map((keep) => (
                        <li key={keep.name} className={styles.keep}>
                          <span className={styles.keepName}>{keep.name}</span>
                          <span className={styles.keepForm}>{keep.form}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>

        <p className={styles.note}>{timelineNote}</p>
      </div>
    </section>
  );
}
