import { StatusTag } from "@/components/status-tag";
import { inScope, outOfScope } from "@/content/pilot";
import shared from "./shared.module.css";
import styles from "./scope.module.css";

/** A ticked square: inside the line. */
function Tick() {
  return (
    <svg className={styles.mark} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5 10.5l3.2 3.2L15 6.5" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/** An open dashed square: outside the line. */
function Open() {
  return (
    <svg className={styles.mark} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
    </svg>
  );
}

export function Scope() {
  return (
    <section id="scope" className={`${shared.sec} ${shared.tint} ${styles.scope}`} data-section="scope" aria-labelledby="scope-title">
      <div className="lg-wrap">
        <div className={styles.head}>
          <h2 id="scope-title" className={shared.h2}>
            Where the pilot stops
          </h2>
          <ul className={styles.key} aria-label="Key to the drawing">
            <li>
              <span className="lg-swatch" aria-hidden="true" />
              Included
            </li>
            <li>
              <span className="lg-swatch lg-swatch--dashed" aria-hidden="true" />
              Not included
            </li>
          </ul>
        </div>
        <p className={`${shared.sub} ${styles.intro}`}>One workflow, done properly. These are the edges.</p>

        {/* The site boundary is dashed. The pilot is the solid building inside it. */}
        <div className={styles.site}>
          <div className={styles.inside}>
            <p className="lg-label">Inside the line</p>
            <h3 className={styles.zoneName}>Included</h3>
            <ul className={styles.inList}>
              {inScope.map((line) => (
                <li key={line}>
                  <Tick />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.outside}>
            <p className="lg-label">Outside the line</p>
            <h3 className={styles.zoneName}>Not included</h3>
            <ul className={styles.outList}>
              {outOfScope.map((line) => {
                const isOs = line.includes("Lawgistics OS");
                return (
                  <li key={line} className={isOs ? styles.os : undefined}>
                    <Open />
                    <span className={styles.outText}>
                      {isOs ? (
                        <span className={styles.tag}>
                          <StatusTag status="testing" label="In development" />
                        </span>
                      ) : null}
                      {line}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
