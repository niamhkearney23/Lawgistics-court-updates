import { pathHeading, pathIntro, pathSteps } from "@/content/start";
import shared from "../pilot/shared.module.css";
import styles from "./path.module.css";

/**
 * The five decisions, as a route down the page: a heavy line with a station at each. Each row says what is to be settled
 * and what the pilot leaves the lawyer holding for it. The steps are in order, so this is a real ordered list; there are
 * no numerals, because the line and the stations already say "one after another".
 */
export function Path() {
  return (
    <section className={`${shared.sec} ${shared.white} ${styles.path}`} data-section="path" aria-labelledby="path-title">
      <div className="lg-wrap">
        <header className={styles.head}>
          <h2 id="path-title" className={shared.h2}>
            {pathHeading}
          </h2>
          <p className={styles.intro}>{pathIntro}</p>
        </header>

        <div className={styles.columns} aria-hidden="true">
          <span className="lg-label">The step</span>
          <span className="lg-label">What you settle</span>
          <span className="lg-label">What you keep</span>
        </div>

        <ol className={styles.steps}>
          {pathSteps.map((item) => (
            <li key={item.id} className={styles.step}>
              <span className={styles.station} aria-hidden="true" />
              <h3 className={styles.name}>{item.step}</h3>
              <p className={styles.question}>
                <span className={`lg-label ${styles.mini}`}>What you settle</span>
                {item.question}
              </p>
              <p className={styles.keep}>
                <span className={`lg-label ${styles.mini}`}>What you keep</span>
                {item.keep}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
