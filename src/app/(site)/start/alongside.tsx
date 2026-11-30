import { StatusTag } from "@/components/status-tag";
import { alongside } from "@/content/start";
import shared from "../pilot/shared.module.css";
import styles from "./alongside.module.css";

/**
 * What else exists, grouped by how far along it is. The line above each group is drawn the way the rest of the site draws
 * status: solid is available today, dashed is in preview or in development, dotted is by conversation. The chip on each
 * row says it in words as well, so nothing depends on seeing the line.
 */
export function Alongside() {
  return (
    <section className={`${shared.sec} ${shared.white} ${styles.along}`} data-section="alongside" aria-labelledby="along-title">
      <div className="lg-wrap">
        <h2 id="along-title" className={shared.h2}>
          {alongside.heading}
        </h2>

        <div className={styles.groups}>
          {alongside.groups.map((group) => (
            <div key={group.id} className={`${styles.group} ${styles[group.status]}`} role="group" aria-labelledby={`along-${group.id}`}>
              <h3 id={`along-${group.id}`} className={`lg-label ${styles.groupLabel}`}>
                {group.label}
              </h3>
              <ul className={styles.rows}>
                {group.rows.map((row) => (
                  <li key={row.name} className={styles.row}>
                    <h4 className={styles.name}>{row.name}</h4>
                    <div className={styles.body}>
                      <p className={styles.detail}>{row.detail}</p>
                      <div className={styles.meta}>
                        <StatusTag status={row.status} label={row.label} />
                        {"href" in row && row.href ? (
                          "external" in row && row.external ? (
                            <a className="lg-link" href={row.href} rel="noopener">
                              {row.name} on lawgistics.my
                            </a>
                          ) : (
                            <a className="lg-link" href={row.href}>
                              Where the software stands
                            </a>
                          )
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
