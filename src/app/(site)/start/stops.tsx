import { stops } from "@/content/start";
import shared from "../pilot/shared.module.css";
import styles from "./stops.module.css";

/**
 * Where the pilot stops. What stays with the lawyer is said first and large, because that is the part that matters when
 * opening a practice; the offer's own exclusions follow as a ruled list, each marked with a short wall.
 */
export function Stops() {
  return (
    <section className={`${shared.sec} ${shared.paper} ${styles.stops}`} data-section="stops" aria-labelledby="stops-title">
      <div className="lg-wrap">
        <div className={styles.layout}>
          <div className={styles.lead}>
            <h2 id="stops-title" className={shared.h2}>
              {stops.heading}
            </h2>
            <p className={styles.yours}>{stops.yours}</p>
            <p className={styles.note}>{stops.note}</p>
          </div>

          <div className={styles.list}>
            <p className="lg-label">{stops.lead}</p>
            <ul className={styles.items}>
              {stops.items.map((item) => (
                <li key={item}>
                  <span className={styles.wall} aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
