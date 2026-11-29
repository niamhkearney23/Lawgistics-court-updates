import { StatusTag } from "@/components/status-tag";
import { pilotHome } from "@/content/home";
import { customers, pilot } from "@/content/pilot";
import { EnquiryLink } from "./enquiry-link";
import styles from "./hero.module.css";

/** The six weeks as a drawing's scale bar: two to review and set up, four in use. Decorative; the words say the same. */
function ScaleBar() {
  const weeks = [1, 2, 3, 4, 5, 6];
  return (
    <div className={styles.scale} aria-hidden="true">
      <div className={styles.brackets}>
        <p className={styles.bracket}>Review and set up</p>
        <p className={`${styles.bracket} ${styles.live}`}>In use</p>
      </div>
      <div className={styles.bar}>
        {weeks.map((week) => (
          <span key={week} className={styles.seg} />
        ))}
      </div>
      <ol className={styles.ticks}>
        {weeks.map((week) => (
          <li key={week}>
            <span className={styles.word}>Week </span>
            {week}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Hero() {
  const [first, second, third] = pilot.name.split(" ");
  return (
    <section className={styles.hero} data-section="hero" aria-labelledby="pilot-title">
      <div className="lg-wrap">
        <div className={styles.topline}>
          <span className={styles.tag}>
            <StatusTag status="now" />
          </span>
          <p className="lg-label">The offer</p>
        </div>

        {/* Each line is one string, so the heading reads "The Practice Operations Pilot" and no two words run together. */}
        <h1 id="pilot-title" className={styles.title}>
          <span className={styles.line}>{`The ${first}`}</span> <span className={styles.line}>{`${second} ${third}`}</span>
        </h1>

        <ScaleBar />

        <div className={styles.deck}>
          <div className={styles.ledeBlock}>
            <p className={styles.lede}>{pilot.outcome}</p>
            <p className={styles.honesty}>{pilotHome.honesty}</p>
          </div>
          <div className={styles.actions}>
            <EnquiryLink />
            <a className="lg-link" href="#scope">
              What is not included
            </a>
          </div>
        </div>

        <dl className={styles.block} aria-label={`The ${pilot.name} at a glance`}>
          <div className={styles.cell}>
            <dt className="lg-label">For</dt>
            <dd>
              {customers.map((customer) => (
                <span key={customer.id} className={styles.item}>
                  {customer.label}
                </span>
              ))}
            </dd>
          </div>
          <div className={styles.cell}>
            <dt className="lg-label">Takes</dt>
            <dd>
              <span className={styles.item}>{pilot.duration}</span>
              <span className={styles.detail}>{pilot.durationDetail}</span>
            </dd>
          </div>
          <div className={styles.cell}>
            <dt className="lg-label">Runs on</dt>
            <dd>
              <span className={styles.item}>{pilot.tools}</span>
            </dd>
          </div>
          <div className={styles.cell}>
            <dt className="lg-label">Fee basis</dt>
            <dd>
              <span className={styles.item}>{pilot.feeBasis}</span>
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
