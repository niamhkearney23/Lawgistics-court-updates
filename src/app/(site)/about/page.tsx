import type { Metadata } from "next";
import Link from "next/link";
import { Placeholder } from "@/components/placeholder";
import { StatusTag } from "@/components/status-tag";
import { closing } from "@/content/home";
import { about, activities, otherServices, people, testimonials } from "@/content/proof";
import { primaryAction, site } from "@/content/site";
import { Activities, PeopleList, Testimonials } from "./sections";
import styles from "./about.module.css";

export const metadata: Metadata = {
  title: "About",
  // Built from the same sentence as the H1, so the search snippet and the link preview never claim more than the page does.
  description: `About Lawgistics: a business in Malaysia that ${about.purpose.replace(/^Lawgistics /, "")} It is not a law firm and does not give legal advice.`,
  alternates: { canonical: "/about" },
};

/** Whole sentences, in order. The position statements are written as sentences, so each can stand on its own. */
const sentences = (text: string) =>
  text
    .split(/(?<=\.)\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

/** The purpose, split where the means begin, so the statement can be set in two weights. */
function splitPurpose(text: string): [string, string] {
  const at = text.indexOf(" through ");
  return at === -1 ? [text, ""] : [text.slice(0, at), text.slice(at + 1)];
}

/** The state of an outline: solid is available today, dashed is not yet, dotted is planned. */
const RULE = { now: "ruleSolid", testing: "ruleDashed", planned: "ruleDotted" } as const;

export default function AboutPage() {
  const hasPeople = people.length > 0;
  const hasActivities = activities.length > 0;
  const mainSiteHost = new URL(site.mainSiteUrl).host;
  const allOnMainSite = otherServices.every((service) => new URL(service.href).host === mainSiteHost);

  const [purposeLead, purposeMeans] = splitPurpose(about.purpose);

  // "Lawgistics is not a law firm." leads. The sentences after it become the labels on a small plan: what stays
  // outside the practice, what Lawgistics provides across the line, and what is never paid across it.
  const [notLawFirm = about.notALawFirm, ...rest] = sentences(about.notALawFirm);
  const negatives = rest.filter((sentence) => /\bnot\b/i.test(sentence));
  const positives = rest.filter((sentence) => !/\bnot\b/i.test(sentence));
  const fees = sentences(about.noShare);

  return (
    <div className={styles.about}>
      <section className={styles.hero} data-section="hero" aria-labelledby="about-title">
        <div className="lg-wrap">
          <p className="lg-label">About</p>
          <h1 id="about-title" className={styles.purpose}>
            <span>{purposeLead}</span> {purposeMeans ? <span className={styles.purposeMeans}>{purposeMeans}</span> : null}
          </h1>
          <p className={styles.signed}>
            <span className={styles.signedRule} aria-hidden="true" />
            {site.name}, {site.country}
          </p>
        </div>
      </section>

      <section className={`${styles.sec} ${styles.position}`} data-section="position" aria-labelledby="about-position-title">
        <div className="lg-wrap">
          <p className="lg-label">Where we stand</p>
          <h2 id="about-position-title" className={styles.positionTitle}>
            {notLawFirm}
          </h2>
          {/* Drawn as a plan: the practice is the solid wall with a door, Lawgistics stands outside it, and the line between them is what Lawgistics provides. */}
          <div className={styles.plan}>
            <div className={styles.us}>
              <p className={`lg-label ${styles.node}`}>{site.name}</p>
              {negatives.map((sentence) => (
                <p key={sentence} className={styles.statement}>
                  {sentence}
                </p>
              ))}
            </div>
            <div className={styles.link}>
              {positives.map((sentence) => (
                <p key={sentence} className={styles.linkLabel}>
                  {sentence}
                </p>
              ))}
              <span className={styles.linkLine} aria-hidden="true" />
            </div>
            <div className={styles.practice}>
              <span className={styles.door} aria-hidden="true" />
              <p className={styles.practiceLabel}>The practice</p>
            </div>
            <div className={styles.dim}>
              <span className={styles.dimLine} aria-hidden="true" />
              {fees.map((sentence) => (
                <p key={sentence} className={styles.dimLabel}>
                  {sentence}
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>

      {hasPeople ? (
        <section className={`${styles.sec} ${styles.peopleSec}`} data-section="people" aria-labelledby="about-people-title">
          <div className="lg-wrap">
            <p className="lg-label">People</p>
            <h2 id="about-people-title" className={styles.h2}>
              The people you would work with
            </h2>
            <PeopleList people={people} />
          </div>
        </section>
      ) : (
        <div className={`lg-wrap ${styles.pending}`}>
          <Placeholder title="the people you would work with">
            No names, roles or photographs have been supplied, so this section is left out. Add the people who deliver the pilot, each with their
            consent, to <code>people</code> in src/content/proof.ts.
          </Placeholder>
        </div>
      )}

      <section className={`${styles.sec} ${styles.clients}`} data-section="clients" aria-labelledby="about-clients-title">
        <div className={`lg-wrap ${styles.clientsGrid}`}>
          <h2 id="about-clients-title" className={`${styles.h2} ${styles.clientsTitle}`}>
            <span className={`lg-label ${styles.kicker}`}>Client stories</span>
            <span className="lg-vh">: </span>
            None yet.
          </h2>
          {testimonials.length > 0 ? (
            <Testimonials items={testimonials} />
          ) : (
            /* A slot kept open on purpose: dotted is the drawing's mark for planned. */
            <div className={styles.slot}>
              <p className={styles.quiet}>{about.noTestimonialsYet}</p>
            </div>
          )}
        </div>
      </section>

      <section className={`${styles.sec} ${styles.services}`} data-section="services" aria-labelledby="about-services-title">
        <div className="lg-wrap">
          <div className={styles.servicesHead}>
            <div>
              <p className="lg-label">Also from Lawgistics</p>
              <h2 id="about-services-title" className={styles.h2}>
                What else we run
              </h2>
            </div>
            <div className={styles.servicesNote}>
              <p>Other things Lawgistics runs for lawyers. Each has its limits, and they are stated here.</p>
              {allOnMainSite ? <p>The links go to our main site, {mainSiteHost}.</p> : null}
            </div>
          </div>
          <ul className={styles.register}>
            {otherServices.map((service) => (
              <li key={service.name} className={`${styles.entry} ${styles[RULE[service.status]]}`}>
                <div className={styles.entryTag}>
                  <StatusTag status={service.status} label={service.label} />
                </div>
                <h3 className={styles.entryName}>
                  <a href={service.href} rel="noopener" className={`lg-link ${styles.name}`}>
                    {service.name}
                  </a>
                </h3>
                <p className={styles.entryDetail}>{service.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {hasActivities ? (
        <section className={`${styles.sec} ${styles.eventsSec}`} data-section="events" aria-labelledby="about-events-title">
          <div className="lg-wrap">
            <p className="lg-label">Events</p>
            <h2 id="about-events-title" className={styles.h2}>
              Training and community
            </h2>
            <Activities items={activities} />
          </div>
        </section>
      ) : (
        <div className={`lg-wrap ${styles.pending}`}>
          <Placeholder title="training and community">
            No event, workshop or community activity with a real date is recorded, so this section is left out. Add them to{" "}
            <code>activities</code> in src/content/proof.ts.
          </Placeholder>
        </div>
      )}

      <section className={`${styles.sec} ${styles.closing}`} data-section="closing" aria-labelledby="about-closing-title">
        <div className="lg-wrap">
          <h2 id="about-closing-title" className={styles.closingTitle}>
            {closing.headline}
          </h2>
          <div className={styles.closingBody}>
            <p>{closing.body}</p>
            <div className={styles.action}>
              <span className={styles.route} aria-hidden="true" />
              <Link href={primaryAction.href} data-cta="enquiry" className="lg-btn lg-btn--live lg-btn--large">
                {primaryAction.label}
              </Link>
            </div>
          </div>
          <dl className={`${styles.contact} ${site.phone ? styles.contactFour : ""}`}>
            <div>
              <dt className="lg-label">Write to us</dt>
              <dd>
                <a href={`mailto:${site.contactEmail}`} className="lg-link">
                  {site.contactEmail}
                </a>
              </dd>
            </div>
            {site.phone ? (
              <div>
                <dt className="lg-label">Call us</dt>
                <dd>
                  <a href={`tel:${site.phone.replace(/[^\d+]/g, "")}`} className="lg-link">
                    {site.phone}
                  </a>
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="lg-label">Main site</dt>
              <dd>
                <a href={site.mainSiteUrl} rel="noopener" className="lg-link">
                  {mainSiteHost}
                </a>
              </dd>
            </div>
            <div>
              <dt className="lg-label">Based in</dt>
              <dd>{site.country}</dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
