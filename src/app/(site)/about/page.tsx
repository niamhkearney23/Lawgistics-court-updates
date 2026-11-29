import type { Metadata } from "next";
import { CtaBand, PageHero, SectionHead, blockStyles } from "@/components/blocks";
import { Placeholder } from "@/components/placeholder";
import { StatusTag } from "@/components/status-tag";
import { about, activities, otherServices, people, testimonials } from "@/content/proof";
import { site } from "@/content/site";
import { Activities, PeopleList, Testimonials } from "./sections";
import styles from "./about.module.css";

export const metadata: Metadata = {
  title: "About",
  description:
    "Who runs the Practice Operations Pilot: Lawgistics, a business in Malaysia that works for lawyers. It is not a law firm and does not give legal advice.",
  alternates: { canonical: "/about" },
};

const BANDS = ["position", "people", "clients", "services", "activities"] as const;
type Band = (typeof BANDS)[number];

export default function AboutPage() {
  const hasPeople = people.length > 0;
  const hasActivities = activities.length > 0;
  const mainSiteHost = new URL(site.mainSiteUrl).host;
  const allOnMainSite = otherServices.every((service) => new URL(service.href).host === mainSiteHost);

  // Sections alternate between paper and ivory, whichever of the optional ones are present.
  const shown = BANDS.filter((name) => (name === "people" ? hasPeople : name === "activities" ? hasActivities : true));
  const band = (name: Band) => (shown.indexOf(name) % 2 === 0 ? "section section--paper" : "section");

  return (
    <>
      <PageHero
        eyebrow="About"
        title="A business that works for lawyers"
        lede={about.purpose}
        aside={
          <dl className="spec">
            <div>
              <dt>Based in</dt>
              <dd>{site.country}</dd>
            </div>
            <div>
              <dt>Contact</dt>
              <dd>
                <a href={`mailto:${site.contactEmail}`} className={styles.tap}>
                  {site.contactEmail}
                </a>
              </dd>
            </div>
            <div>
              <dt>Main site</dt>
              <dd>
                <a href={site.mainSiteUrl} rel="noopener" className={styles.tap}>
                  {mainSiteHost}
                </a>
              </dd>
            </div>
          </dl>
        }
      />

      <section className={band("position")} aria-labelledby="position-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Where we stand" title="What Lawgistics is, and is not" id="position-title" />
          <div className="stack measure">
            <p className="lede">{about.notALawFirm}</p>
            <p>{about.noShare}</p>
          </div>
        </div>
      </section>

      {hasPeople ? (
        <section className={band("people")} aria-labelledby="people-title">
          <div className="wrap spread">
            <SectionHead eyebrow="People" title="The people you would work with" id="people-title" sticky />
            <PeopleList people={people} />
          </div>
        </section>
      ) : (
        <div className={`wrap ${styles.pending}`}>
          <Placeholder title="the people you would work with">
            No names, roles or photographs have been supplied, so this section is left out. Add the people who deliver the pilot, each with their
            consent, to <code>people</code> in src/content/proof.ts.
          </Placeholder>
        </div>
      )}

      <section className={band("clients")} aria-labelledby="clients-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Client stories" title="What clients say" id="clients-title" />
          {testimonials.length > 0 ? <Testimonials items={testimonials} /> : <p className="muted measure">{about.noTestimonialsYet}</p>}
        </div>
      </section>

      <section className={band("services")} aria-labelledby="services-title">
        <div className="wrap spread">
          <SectionHead eyebrow="Also from Lawgistics" title="What else we run" id="services-title" sticky>
            <p className="muted">Other things Lawgistics runs for the legal community. Each has its limits, and they are stated here.</p>
            {allOnMainSite ? <p className="muted">The links go to our main site, {mainSiteHost}.</p> : null}
          </SectionHead>
          <ul className="ruled">
            {otherServices.map((service) => (
              <li key={service.name} className={`${blockStyles.row} ${blockStyles.rowSplit}`}>
                <div className={styles.rowHead}>
                  <h3 className={blockStyles.rowLead}>
                    <a href={service.href} rel="noopener" className={styles.tap}>
                      {service.name}
                    </a>
                  </h3>
                  <StatusTag status={service.status} label={service.label} />
                </div>
                <p className={blockStyles.rowBody}>{service.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {hasActivities ? (
        <section className={band("activities")} aria-labelledby="activities-title">
          <div className="wrap spread">
            <SectionHead eyebrow="Events" title="Training and community" id="activities-title" sticky />
            <Activities items={activities} />
          </div>
        </section>
      ) : (
        <div className={`wrap ${styles.pending}`}>
          <Placeholder title="training and community">
            No event, workshop or community activity with a real date is recorded, so this section is left out. Add them to{" "}
            <code>activities</code> in src/content/proof.ts.
          </Placeholder>
        </div>
      )}

      <CtaBand />
    </>
  );
}
