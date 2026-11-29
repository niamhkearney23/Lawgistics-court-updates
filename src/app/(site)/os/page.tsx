import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { Placeholder } from "@/components/placeholder";
import { StatusTag } from "@/components/status-tag";
import { built, notYetTrue, os, planned, screenshots, securityFact } from "@/content/os";
import { primaryAction } from "@/content/site";
import { CapabilityMap, PlannedWing, Tracks } from "./parts";
import { Screenshots } from "./screenshots";
import { Workflow } from "./workflow";
import styles from "./os.module.css";

export const metadata: Metadata = {
  title: os.name,
  description:
    "Lawgistics OS is a practice operations platform for independent lawyers and small firms. It is in development: built and tested on sample data, not yet used on live client work, and not yet available to firms.",
  alternates: { canonical: "/os" },
};

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const count = (n: number) => WORDS[n] ?? String(n);

export default function OsPage() {
  return (
    <div className={styles.os}>
      {/* The product's name, and exactly where it stands. */}
      <section className={`lg-night ${styles.night} ${styles.hero}`} data-night data-section="hero" aria-labelledby="os-title">
        <div className="lg-wrap">
          <div className={styles.heroTop}>
            <div className={styles.heroId}>
              {/* The software's mark. It is in development, and the status beside it says so. */}
              <LogoMark tone="dark" className={styles.heroMark} />
              <p className="lg-label">
                <span className="lg-swatch lg-swatch--dashed" aria-hidden="true" />
                In development
              </p>
            </div>
            <StatusTag status="testing" />
          </div>

          <h1 id="os-title" className={`lg-display ${styles.name}`}>
            {os.name}
          </h1>
          <span className={styles.dim} aria-hidden="true" />

          <div className={styles.heroLow}>
            <div className={styles.heroText}>
              <p className={styles.summary}>{os.summary}</p>
            </div>
            <div className={styles.standing}>
              <h2 className="lg-vh">Where it stands</h2>
              <ul>
                {[...os.standing, securityFact].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* One enquiry, drawn as an illustration in two lanes. */}
      <section className={`lg-night ${styles.night} ${styles.sec} ${styles.workflow}`} data-night data-section="workflow" aria-labelledby="os-workflow-title">
        <div className="lg-wrap">
          <div className={styles.head}>
            <p className="lg-label">The software, illustrated</p>
            <h2 id="os-workflow-title" className={styles.h2}>
              How it handles an enquiry
            </h2>
          </div>
          <Workflow />
        </div>
      </section>

      {/* What exists: a section through the software. */}
      <section className={`lg-night ${styles.night} ${styles.sec} ${styles.builtSec}`} data-night data-section="built" aria-labelledby="os-built-title">
        <div className="lg-wrap">
          <div className={`${styles.head} ${styles.headSplit}`}>
            <div>
              <p className="lg-label">What exists</p>
              <h2 id="os-built-title" className={styles.h2}>
                What is built
              </h2>
            </div>
            <div className={styles.headAside}>
              <p className={styles.lede}>
                {count(built.length)} capabilities, each built and tested on sample data. None has yet been used by a firm.
              </p>
              <ul className={styles.key} aria-label="Key to the drawing">
                <li>
                  <span className="lg-swatch lg-swatch--dashed" aria-hidden="true" />
                  Built, in testing
                </li>
                <li>
                  <span className="lg-swatch lg-swatch--dotted" aria-hidden="true" />
                  Planned
                </li>
              </ul>
            </div>
          </div>

          <CapabilityMap items={built} />

          {screenshots.length > 0 ? (
            <Screenshots shots={screenshots} />
          ) : (
            <Placeholder title="product screenshots">
              No screenshots are shown, because none has been approved for publication. When the owner approves specific images of the software
              running on sample data, add them to <code>screenshots</code> in src/content/os.ts and they will appear below the drawing of what is built.
            </Placeholder>
          )}
        </div>
      </section>

      {/* What does not exist yet: dotted, and quieter. */}
      <section className={`lg-night ${styles.night} ${styles.sec}`} data-night data-section="planned" aria-labelledby="os-planned-title">
        <div className="lg-wrap">
          <div className={`${styles.head} ${styles.headSplit}`}>
            <div>
              <p className="lg-label">Later</p>
              <h2 id="os-planned-title" className={`${styles.h2} ${styles.h2Quiet}`}>
                What is planned
              </h2>
            </div>
            <p className={`${styles.headAside} ${styles.lede}`}>None of this is finished. The one item already in development is marked.</p>
          </div>
          <PlannedWing items={planned} />
        </div>
      </section>

      {/* The page's most important passage, on the paper. */}
      <section className={`${styles.paper} ${styles.sec}`} data-section="limits" aria-labelledby="os-limits-title">
        <div className="lg-wrap">
          <div className={styles.limitsHead}>
            <p className="lg-label">Said plainly</p>
            <h2 id="os-limits-title" className={styles.limitsTitle}>
              What we cannot tell you yet
            </h2>
            <p className={styles.limitsIntro}>The questions a careful lawyer asks first. These are the answers as they stand today.</p>
          </div>
          <ul className={styles.limitList}>
            {notYetTrue.map((line) => (
              <li key={line}>
                <svg className={styles.cross} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
                  <path d="M7 7L33 33M33 7L7 33" />
                </svg>
                <p>{line}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* How the software relates to the pilot: two separate routes. */}
      <section className={`lg-night ${styles.night} ${styles.sec}`} data-night data-section="relation" aria-labelledby="os-relation-title">
        <div className="lg-wrap">
          <div className={styles.relationHead}>
            <p className="lg-label">How they relate</p>
            <h2 id="os-relation-title" className={`${styles.h2} ${styles.relationTitle}`}>
              The Practice Operations Pilot and the software are separate
            </h2>
          </div>
          <Tracks />
          <div className={styles.relationText}>
            {os.relationToPilot.map((paragraph, index) => (
              <p key={paragraph} className={index === 0 ? styles.relationLead : undefined}>
                {paragraph}
              </p>
            ))}
            <p>
              <Link href="/pilot" className="lg-link">
                See what the pilot covers
              </Link>
            </p>
          </div>
        </div>
      </section>

      {/* The one way in: an enquiry about the pilot, which is the only thing that can be had today. */}
      <section className={`${styles.paper} ${styles.sec}`} data-section="enquiry" aria-labelledby="os-enquiry-title">
        <div className="lg-wrap">
          <h2 id="os-enquiry-title" className={styles.enquiryTitle}>
            The pilot is what is available today.
          </h2>
          <div className={styles.enquiryBody}>
            <p>The Practice Operations Pilot stands on its own. It does not need the software.</p>
            <Link href={primaryAction.href} data-cta="enquiry" className="lg-btn lg-btn--live lg-btn--large">
              {primaryAction.label}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
