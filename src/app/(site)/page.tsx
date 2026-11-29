import type { Metadata } from "next";
import Link from "next/link";
import { CtaBand, JourneyFigure, PageHero, Schedule, SectionHead, blockStyles } from "@/components/blocks";
import { Placeholder } from "@/components/placeholder";
import { StatusTag } from "@/components/status-tag";
import { os } from "@/content/os";
import { customers, deliverables, patterns, pilot } from "@/content/pilot";
import { about, people } from "@/content/proof";
import { primaryAction } from "@/content/site";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function HomePage() {
  return (
    <>
      <PageHero
        eyebrow="For independent lawyers and small firms in Malaysia"
        title={
          <>
            The enquiry came in on WhatsApp. <em>Where is it now?</em>
          </>
        }
        lede={
          <>
            We help small practices set up one dependable way of turning an enquiry into an open matter: who records it, who checks for conflicts,
            when the engagement letter goes out, where the file lives. Reviewed, set up, written down and taught to your team in about six weeks.
          </>
        }
        actions={
          <>
            <Link href={primaryAction.href} className="button">
              {primaryAction.label}
            </Link>
            <Link href="/pilot" className="arrow-link">
              See what the pilot covers
            </Link>
          </>
        }
        aside={
          <>
            <h2 className={blockStyles.asideTitle}>The pilot at a glance</h2>
            <dl className="spec">
              <div>
                <dt>Who it is for</dt>
                <dd>
                  {customers[0].label}, and {customers[1].label.toLowerCase()} of up to about 15 people
                </dd>
              </div>
              <div>
                <dt>What you buy</dt>
                <dd>The {pilot.name}: one workflow, reviewed, set up and trained</dd>
              </div>
              <div>
                <dt>How long</dt>
                <dd>
                  {pilot.duration}. {pilot.durationDetail}
                </dd>
              </div>
              <div>
                <dt>Where it runs</dt>
                <dd>{pilot.tools}</dd>
              </div>
              <div>
                <dt>The fee</dt>
                <dd>{pilot.feeBasis}</dd>
              </div>
            </dl>
          </>
        }
      />

      <section className="section section--paper" aria-labelledby="week-title">
        <div className="wrap spread">
          <SectionHead eyebrow="The problem" title="If this sounds like your week" id="week-title" sticky>
            <p className="muted">
              These are the patterns we expect to find in a small practice. The pilot begins by checking which of them are true of yours.
            </p>
          </SectionHead>
          <div className="stack">
            <ul className="ruled">
              {patterns.map((pattern) => (
                <li key={pattern.lead} className={`${blockStyles.row} ${blockStyles.rowSplit}`}>
                  <span className={blockStyles.rowLead}>{pattern.lead}</span>
                  <span className={blockStyles.rowBody}>{pattern.body}</span>
                </li>
              ))}
            </ul>
            <p className="measure">
              The pilot takes the first of these and settles it properly. The others become easier once one process holds.
            </p>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="buy-title">
        <div className="wrap">
          <div className="spread spread--even">
            <SectionHead
              eyebrow={
                <>
                  What you can buy now <StatusTag status="now" />
                </>
              }
              title={`The ${pilot.name}`}
              id="buy-title"
            >
              <p>
                A fixed-scope engagement for one practice and one workflow. By default that workflow is the path from first enquiry to open matter,
                because everything else in a practice depends on it.
              </p>
              <p>You finish with {pilot.outcome.charAt(0).toLowerCase() + pilot.outcome.slice(1)}</p>
              <p>
                <Link href="/pilot" className="arrow-link">
                  Read the full scope
                </Link>
              </p>
            </SectionHead>
            <div>
              <h3 className={blockStyles.asideTitle}>What you receive</h3>
              <ol className="ruled">
                {deliverables.map((item) => (
                  <li key={item.id} className={blockStyles.rowLead}>
                    {item.title}
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <JourneyFigure />
        </div>
      </section>

      <section className="section section--paper" aria-labelledby="runs-title">
        <div className="wrap spread">
          <SectionHead eyebrow="How it runs" title="Six weeks, start to finish" id="runs-title" sticky>
            <p className="muted">Two weeks to review and set up. Four weeks of real enquiries going through the new process. Then a written review.</p>
          </SectionHead>
          <Schedule />
        </div>
      </section>

      <section className="section section--dark on-dark" aria-labelledby="os-title">
        <div className="wrap spread spread--even">
          <SectionHead eyebrow="In development" title="The software we are building alongside" id="os-title">
            <p className="lede">{os.summary}</p>
            <p>
              <Link href="/os" className="arrow-link">
                What is built and what is planned
              </Link>
            </p>
          </SectionHead>
          <div className="stack">
            <ul className={`stack--tight ${blockStyles.standing}`}>
              {os.standing.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p>The pilot does not depend on the software. It uses the same sequence the software is built around, so the work you do now is the groundwork if you join later.</p>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="who-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Who you would be working with" title="A business that works for lawyers" id="who-title" />
          <div className="stack measure">
            <p className="lede">{about.purpose}</p>
            <p>{about.notALawFirm}</p>
            <p>{about.noShare}</p>
            {people.length > 0 ? (
              <ul className="ruled">
                {people.map((person) => (
                  <li key={person.name}>
                    <span className={blockStyles.rowLead}>{person.name}</span>
                    <span className="muted"> {person.role}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Placeholder title="the people who deliver the pilot">
                No names, roles or photographs have been supplied, so none are shown. Add them to <code>people</code> in src/content/proof.ts.
              </Placeholder>
            )}
            <p>
              <Link href="/about" className="arrow-link">
                About Lawgistics
              </Link>
            </p>
          </div>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
