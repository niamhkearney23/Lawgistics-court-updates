import Link from "next/link";
import { StartingFigure } from "@/components/home/service-figures";
import { StatusTag } from "@/components/status-tag";
import { start } from "@/content/start";
import { EnquiryLink } from "../pilot/enquiry-link";
import styles from "./hero.module.css";

/** The title sheet: who this is for on the left, and the plan of the empty room the route is set out in on the right. */
export function Hero() {
  return (
    <section className={styles.hero} data-section="hero" aria-labelledby="start-title">
      <div className="lg-wrap">
        <div className={styles.grid}>
          <div className={styles.text}>
            <div className={styles.topline}>
              <span className={styles.tag}>
                <StatusTag status={start.status} />
              </span>
              <p className="lg-label">{start.kicker}</p>
            </div>

            <h1 id="start-title" className={styles.title}>
              {start.name}.
            </h1>

            <p className={styles.lede}>{start.lede}</p>

            <div className={styles.actions}>
              <EnquiryLink live large />
              <Link className="lg-link" href={start.more.href}>
                {start.more.label}
              </Link>
            </div>
            <p className={styles.forYou}>{start.forYou}</p>
            <p className={styles.hint}>{start.hint}</p>
          </div>

          <div className={styles.figure}>
            <StartingFigure />
          </div>
        </div>

        <dl className={styles.glance} aria-label="The pilot for a new practice at a glance">
          {start.glance.map((item) => (
            <div key={item.term} className={styles.cell}>
              <dt className="lg-label">{item.term}</dt>
              <dd>
                <span className={styles.value}>{item.value}</span>
                {"detail" in item ? <span className={styles.detail}>{item.detail}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
