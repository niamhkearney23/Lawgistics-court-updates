import { afterwards, timeline } from "@/content/pilot";
import shared from "./shared.module.css";
import styles from "./after.module.css";

export function After() {
  const last = timeline.at(-1);
  if (!last) return null;
  return (
    <section className={`${shared.sec} ${shared.white} ${styles.after}`} data-section="after" aria-labelledby="after-title">
      <div className="lg-wrap">
        <div className={styles.head}>
          <h2 id="after-title" className={shared.h2}>
            When the six weeks end
          </h2>
          <p className={shared.sub}>You choose. Whatever you choose, everything we set up stays in your accounts.</p>
        </div>

        <div className={styles.routes}>
          <div className={styles.from}>
            <p className="lg-label">{last.when}</p>
            <h3 className={styles.junction}>{last.title}</h3>
            <p className={styles.junctionText}>{last.detail}</p>
          </div>

          <ul className={styles.list}>
            {afterwards.map((route) => (
              <li key={route.title} className={styles.route}>
                <span className={styles.branch} aria-hidden="true" />
                <h3 className={styles.routeTitle}>{route.title}</h3>
                <p className={styles.routeText}>{route.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
