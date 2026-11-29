import { customers, goodFit, notYet, whereYouAre } from "@/content/pilot";
import shared from "./shared.module.css";
import styles from "./fit.module.css";

/** An entrance: a stretch of wall with a doorway in it, the leaf swung open and the arc it sweeps. */
function Entrance() {
  return (
    <span className={styles.entrance} aria-hidden="true">
      <span className={styles.jamb} />
      <span className={styles.doorway} />
      <span className={styles.wallRun} />
    </span>
  );
}

/** A ticked square: it fits. */
function Tick() {
  return (
    <svg className={styles.mark} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5 10.5l3.2 3.2L15 6.5" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/** An open dashed square: not yet. */
function Open() {
  return (
    <svg className={styles.mark} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
    </svg>
  );
}

export function Fit() {
  return (
    <section className={`${shared.sec} ${shared.paper} ${styles.fit}`} data-section="fit" aria-labelledby="fit-title">
      <div className="lg-wrap">
        <div className={styles.head}>
          <h2 id="fit-title" className={shared.h2}>
            Is this for you?
          </h2>
          <p className={shared.sub}>It is for two kinds of practice. If you are neither, we would rather say so now.</p>
        </div>

        <div className={styles.plan}>
          <div className={styles.yes}>
            <h3 className={styles.zoneName}>
              <span className="lg-swatch" aria-hidden="true" />A good fit
            </h3>

            <p className="lg-label">Who it is for</p>
            <ul className={styles.who}>
              {customers.map((customer) => (
                <li key={customer.id} className={styles.person}>
                  <Entrance />
                  <span className={styles.personBody}>
                    <span className={styles.personName}>{customer.label}</span>
                    <span className={styles.personDetail}>{customer.detail}</span>
                  </span>
                </li>
              ))}
            </ul>

            <p className="lg-label">Signs it fits</p>
            <ul className={styles.checks}>
              {goodFit.map((line) => (
                <li key={line}>
                  <Tick />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.no}>
            <h3 className={styles.zoneName}>
              <span className="lg-swatch lg-swatch--dashed" aria-hidden="true" />
              Not the right time
            </h3>
            <ul className={styles.checks}>
              {notYet.map((line) => (
                <li key={line}>
                  <Open />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            {/* Not a reason to wait: the way to find out. A practice that has not opened, or runs on neither account, is told whether it fits. */}
            <p className={styles.noNote}>{whereYouAre}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
