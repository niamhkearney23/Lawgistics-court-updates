import Link from "next/link";
import { StatusTag } from "@/components/status-tag";
import { afterwards, timeline } from "@/content/pilot";
import shared from "./shared.module.css";
import styles from "./after.module.css";

/** The route that ends in Lawgistics OS is the one we draw dashed: the software is in development. */
const isOs = (title: string) => title.includes("Lawgistics OS");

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
            {afterwards.map((route) => {
              const os = isOs(route.title);
              return (
                <li key={route.title} className={`${styles.route} ${os ? styles.dashed : ""}`}>
                  <span className={styles.branch} aria-hidden="true" />
                  <h3 className={styles.routeTitle}>{route.title}</h3>
                  {os ? (
                    <span className={styles.tag}>
                      <StatusTag status="testing" label="In development" />
                    </span>
                  ) : null}
                  <p className={styles.routeText}>{route.detail}</p>
                  {os ? (
                    <Link className="lg-link" href="/os">
                      Where Lawgistics OS stands
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
