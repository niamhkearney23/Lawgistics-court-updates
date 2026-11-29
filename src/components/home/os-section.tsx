import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { StatusTag } from "@/components/status-tag";
import { osDemo } from "@/content/home";
import { os } from "@/content/os";
import { OsIllustration } from "./os-illustration";
import styles from "./os.module.css";

/**
 * Section 5: Lawgistics OS, on a night band. It is in development, so it is drawn dashed, labelled as in development,
 * and offered no button, no price and no sign-up. The illustration is a labelled diagram on sample data, never a screenshot.
 */
export function OsSection() {
  return (
    <section className={`lg-night ${styles.os}`} data-night data-section="os" id="os" aria-labelledby="os-title">
      <div className="lg-wrap">
        <header className={styles.head}>
          <p className={`lg-label ${styles.kicker}`}>
            <LogoMark tone="dark" className={styles.mark} />
            <StatusTag status="testing" label={osDemo.kicker} />
          </p>
          <h2 className={styles.title} id="os-title">
            {os.name}
          </h2>
          <p className={styles.lede}>{os.summary}</p>
        </header>

        <OsIllustration />

        <div className={styles.foot}>
          <div className={styles.standing}>
            <h3 className="lg-label">{osDemo.standingHeading}</h3>
            <ul className={styles.standingList}>
              {os.standing.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div className={styles.plainly}>
            <h3 className="lg-label">{osDemo.plainlyHeading}</h3>
            <p>{osDemo.plainly}</p>
            <Link className="lg-link" href={osDemo.more.href}>
              {osDemo.more.label}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
