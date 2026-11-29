import type { Metadata } from "next";
import Link from "next/link";
import { CtaBand, JourneyFigure, PageHero, Schedule, SectionHead, blockStyles } from "@/components/blocks";
import { StatusTag } from "@/components/status-tag";
import {
  afterwards,
  customers,
  deliverables,
  faqs,
  feeStatement,
  goodFit,
  inScope,
  notYet,
  outOfScope,
  pilot,
  responsibilities,
} from "@/content/pilot";
import { primaryAction } from "@/content/site";

export const metadata: Metadata = {
  title: `The ${pilot.name}`,
  description:
    "What the Lawgistics Practice Operations Pilot covers: who it suits, the six deliverables, the six-week timeline, what you need to provide, what is excluded and what happens afterwards.",
  alternates: { canonical: "/pilot" },
};

export default function PilotPage() {
  return (
    <>
      <PageHero
        eyebrow="The offer"
        title={
          <>
            The {pilot.name}
          </>
        }
        lede={pilot.outcome}
        actions={
          <>
            <Link href={primaryAction.href} className="button">
              {primaryAction.label}
            </Link>
            <StatusTag status="now" />
          </>
        }
        aside={
          <dl className="spec">
            <div>
              <dt>For</dt>
              <dd>
                {customers[0].label}, and {customers[1].label.toLowerCase()}
              </dd>
            </div>
            <div>
              <dt>The problem</dt>
              <dd>{pilot.problem}</dd>
            </div>
            <div>
              <dt>Takes</dt>
              <dd>
                {pilot.duration}. {pilot.durationDetail}
              </dd>
            </div>
            <div>
              <dt>Runs on</dt>
              <dd>{pilot.tools}</dd>
            </div>
            <div>
              <dt>Fee</dt>
              <dd>{pilot.feeBasis}</dd>
            </div>
          </dl>
        }
      />

      <section className="section section--paper" aria-labelledby="fit-title">
        <div className="wrap stack--loose">
          <SectionHead eyebrow="Who it suits" title="Is this for you?" id="fit-title">
            <p className="muted">It is for two kinds of practice, and we would rather tell you now if you are neither.</p>
          </SectionHead>
          <div className={blockStyles.columns}>
            <div>
              <h3 className={blockStyles.columnTitle}>A good fit</h3>
              <ul className={blockStyles.columnList}>
                {goodFit.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className={blockStyles.columnTitle}>Not the right time</h3>
              <ul className={blockStyles.columnList}>
                {notYet.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="receive-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Deliverables" title="What you receive" id="receive-title" sticky>
            <p className="muted">Six things, each ending in something you keep. All of it stays in your own accounts.</p>
          </SectionHead>
          <ol className="ruled">
            {deliverables.map((item) => (
              <li key={item.id}>
                <h3 className={blockStyles.rowLead}>{item.title}</h3>
                <p className={blockStyles.rowBody}>{item.work}</p>
                <p className={blockStyles.rowKeep}>
                  <b>You keep</b>
                  {item.keep}
                </p>
              </li>
            ))}
          </ol>
        </div>
        <div className="wrap">
          <JourneyFigure />
        </div>
      </section>

      <section className="section section--paper" aria-labelledby="timeline-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Process" title="An indicative timeline" id="timeline-title" sticky>
            <p className="muted">
              {pilot.duration}: {pilot.durationDetail.toLowerCase()}.
            </p>
          </SectionHead>
          <Schedule />
        </div>
      </section>

      <section className="section" aria-labelledby="need-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Your part" title="What we need from you" id="need-title" sticky>
            <p className="muted">The pilot only works if the practice does its share. This is all of it.</p>
          </SectionHead>
          <ul className="ruled">
            {responsibilities.map((line) => (
              <li key={line} className="measure">
                {line}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--paper" aria-labelledby="scope-title">
        <div className="wrap stack--loose">
          <SectionHead eyebrow="Scope" title="Where the pilot stops" id="scope-title">
            <p className="muted">One workflow done properly is the point. These are the edges.</p>
          </SectionHead>
          <div className={blockStyles.columns}>
            <div>
              <h3 className={blockStyles.columnTitle}>Included</h3>
              <ul className={blockStyles.columnList}>
                {inScope.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className={blockStyles.columnTitle}>Not included</h3>
              <ul className={blockStyles.columnList}>
                {outOfScope.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="after-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Afterwards" title="When the six weeks end" id="after-title" sticky>
            <p className="muted">You choose one of three routes. Whichever you choose, everything we set up stays with you.</p>
          </SectionHead>
          <div className="stack--loose">
            <ul className="ruled">
              {afterwards.map((route) => (
                <li key={route.title} className={`${blockStyles.row} ${blockStyles.rowSplit}`}>
                  <span className={blockStyles.rowLead}>{route.title}</span>
                  <span className={blockStyles.rowBody}>{route.detail}</span>
                </li>
              ))}
            </ul>
            <div className="stack measure">
              <h3>The fee</h3>
              <p>{feeStatement.basis}</p>
              <p>{feeStatement.whyNoPrice}</p>
              <p>{feeStatement.noShare}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--paper" aria-labelledby="faq-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Questions" title="What lawyers ask first" id="faq-title" sticky />
          <div className="faq">
            {faqs.map((faq) => (
              <details key={faq.question}>
                <summary>{faq.question}</summary>
                <div>
                  {faq.answer.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <CtaBand title="Start with a conversation about your practice." />
    </>
  );
}
