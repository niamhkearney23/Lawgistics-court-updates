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

        {/* A schedule, as on a drawing: one ruled row for each thing, in the order it is handed over. The weeks are drawn out in full below. */}
        <div className={styles.ledger}>
          <p className={styles.heads} aria-hidden="true">
            <span>Arrives</span>
            <span>What you keep</span>
            <span>What we do</span>
          </p>

          <ol className={styles.rows}>
            {deliverables.map((item) => {
              const week = ARRIVES[item.id];
              return (
                <li key={item.id} className={styles.row}>
                  <div className={styles.plate}>
                    {week ? (
                      <p className={styles.arrives}>
                        <span className={styles.gauge} aria-hidden="true">
                          {WEEKS.map((n) => (
                            <i key={n} data-on={n === week ? "true" : undefined} />
                          ))}
                        </span>
                        <span>{when(week)}</span>
                      </p>
                    ) : null}
                    <SheetArt id={item.id} />
                  </div>

                  <div className={styles.keepCell}>
                    <h3 className={styles.title}>{item.title}</h3>
                    <p className={styles.keepText}>
                      <span className={styles.cellLabel}>You keep: </span>
                      {item.keep}
                    </p>
                  </div>

                  <div className={styles.workCell}>
                    {/* From a tablet up the words are simply there. On a phone they fold under the thing you keep, which is what the row is for. Only one of the two is ever displayed. */}
                    <p className={`${styles.work} ${styles.workOpen}`}>
                      <span className={styles.cellLabel}>What we do: </span>
                      {item.work}
                    </p>
                    <details className={styles.fold}>
                      <summary className={styles.foldSummary}>
                        <span>What we do</span>
                        <span className={styles.sign} aria-hidden="true" />
                      </summary>
                      <p className={styles.work}>{item.work}</p>
                    </details>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
