import { deliverables } from "@/content/pilot";
import { SheetArt } from "./sheet-art";
import shared from "./shared.module.css";
import styles from "./deliverables.module.css";

/**
 * The week each thing is in the practice's hands, read off the timeline in src/content/pilot.ts: the map after
 * the week 1 review, the workflow, tools, templates and procedure by the end of set-up in week 2, the quick
 * reference at the week 2 training session, and the written review at the end of week 6.
 */
const ARRIVES: Record<string, number> = { review: 1, workflow: 2, tools: 2, templates: 2, training: 2, run: 6 };

const WEEKS = [1, 2, 3, 4, 5, 6];

function when(week: number): string {
  return week === 6 ? "End of week 6" : `Week ${week}`;
}

export function Deliverables() {
  return (
    <section className={`${shared.sec} ${shared.tint} ${styles.deliverables}`} data-section="deliverables" aria-labelledby="deliverables-title">
      <div className="lg-wrap">
        <div className={styles.head}>
          <h2 id="deliverables-title" className={shared.h2}>
            What you receive
          </h2>
          <p className={shared.sub}>Six things. Each one ends in something you keep.</p>
        </div>

        <ol className={styles.sheets}>
          {deliverables.map((item) => {
            const week = ARRIVES[item.id];
            return (
              <li key={item.id} className={styles.sheet}>
                <article className={styles.card} aria-labelledby={`sheet-${item.id}`}>
                  <div className={styles.top}>
                    <h3 id={`sheet-${item.id}`} className={styles.title}>
                      {item.title}
                    </h3>
                    <SheetArt id={item.id} />
                  </div>

                  <p className={`lg-label ${styles.workLabel}`}>What we do</p>
                  <p className={styles.work}>{item.work}</p>

                  <div className={styles.keep}>
                    <div className={styles.keepHead}>
                      <p className={styles.keepLabel}>You keep</p>
                      {week ? (
                        <p className={styles.arrives}>
                          <span className={styles.gauge} aria-hidden="true">
                            {WEEKS.map((n) => (
                              <i key={n} data-on={n === week ? "true" : undefined} />
                            ))}
                          </span>
                          {when(week)}
                        </p>
                      ) : null}
                    </div>
                    <p className={styles.keepText}>{item.keep}</p>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
