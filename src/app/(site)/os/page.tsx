import type { Metadata } from "next";
import Link from "next/link";
import { CtaBand, PageHero, SectionHead, blockStyles } from "@/components/blocks";
import { Placeholder } from "@/components/placeholder";
import { StatusTag } from "@/components/status-tag";
import { built, designedFor, notYetTrue, os, planned, screenshots } from "@/content/os";
import { Screenshots } from "./screenshots";
import styles from "./os.module.css";

export const metadata: Metadata = {
  title: os.name,
  description:
    "Lawgistics OS is a practice operations platform for independent lawyers and small firms. It is in development: built and tested on sample data, not yet used on live client work, and not yet available to firms.",
  alternates: { canonical: "/os" },
};

export default function OsPage() {
  return (
    <>
      <PageHero
        eyebrow="In development"
        title={os.name}
        lede={os.summary}
        actions={
          <>
            <a href="#built" className={`arrow-link ${styles.tap}`}>
              See what is built so far
            </a>
            <StatusTag status="testing" />
          </>
        }
        aside={
          <>
            <h2 className={blockStyles.asideTitle}>Where it stands</h2>
            <ul className={`ruled ${styles.standing}`}>
              {os.standing.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className={`small muted ${styles.designed}`}>{designedFor}</p>
          </>
        }
      />

      <section id="built" className="section section--paper" aria-labelledby="built-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Today" title="What is built" id="built-title" sticky>
            <p className="muted">These are built and tested on sample data. None has yet been used by a firm.</p>
          </SectionHead>
          <div className="stack">
            <ul className="ruled">
              {built.map((item) => (
                <li key={item.title} className={`${blockStyles.row} ${blockStyles.rowSplit}`}>
                  <div className={styles.capability}>
                    <h3 className={blockStyles.rowLead}>{item.title}</h3>
                    <StatusTag status={item.status} label={item.label} />
                  </div>
                  <p className={blockStyles.rowBody}>{item.detail}</p>
                </li>
              ))}
            </ul>
            {screenshots.length > 0 ? null : (
              <Placeholder title="product screenshots">
                No screenshots are shown, because none has been approved for publication. When the owner approves specific images of the software
                running on sample data, add them to <code>screenshots</code> in src/content/os.ts and they will appear below this list.
              </Placeholder>
            )}
          </div>
        </div>
        {screenshots.length > 0 ? <Screenshots shots={screenshots} /> : null}
      </section>

      <section className="section" aria-labelledby="planned-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Later" title="What is planned" id="planned-title" sticky>
            <p className="muted">Planned, or still in development. Each row says which.</p>
          </SectionHead>
          <ul className={`ruled ${styles.planned}`}>
            {planned.map((item) => (
              <li key={item.title} className={`${blockStyles.row} ${blockStyles.rowSplit}`}>
                <div className={styles.capability}>
                  <h3 className={styles.plannedTitle}>{item.title}</h3>
                  <StatusTag status={item.status} label={item.label} />
                </div>
                <p className={`${blockStyles.rowBody} ${styles.plannedDetail}`}>{item.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--dark on-dark" aria-labelledby="cannot-title">
        <div className="wrap spread spread--even">
          <SectionHead eyebrow="Said plainly" title="What we cannot tell you yet" id="cannot-title">
            <p className="lede">The questions a careful lawyer asks first. These are the answers as they stand today.</p>
          </SectionHead>
          <ul className={`ruled ${styles.cannot}`}>
            {notYetTrue.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--paper" aria-labelledby="relation-title">
        <div className="wrap spread">
          <SectionHead eyebrow="The pilot and the software" title="How the software supports the service" id="relation-title" />
          <div className="stack measure">
            {os.relationToPilot.map((paragraph, index) => (
              <p key={paragraph} className={index === 0 ? "lede" : undefined}>
                {paragraph}
              </p>
            ))}
            <p>
              <Link href="/pilot" className={`arrow-link ${styles.tap}`}>
                See what the pilot covers
              </Link>
            </p>
          </div>
        </div>
      </section>

      <CtaBand title="Interested in the software? Start with your practice.">
        The way to register interest in the software is to mention it in the enquiry form. The pilot stands on its own: you do not need the
        software to benefit from it.
      </CtaBand>
    </>
  );
}
