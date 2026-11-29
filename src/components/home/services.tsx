import Link from "next/link";
import { StatusTag } from "@/components/status-tag";
import { serviceAreas, servicesHeadline, type ServiceArea } from "@/content/home";
import { cx } from "./cx";
import {
  CloakFigure,
  GrowthFigure,
  ImprovingFigure,
  OsStackFigure,
  StartingFigure,
  TrainingFigure,
} from "./service-figures";
import styles from "./services.module.css";

function Words({ area }: { area: ServiceArea }) {
  return (
    <div className={styles.words}>
      <p className={styles.status}>
        <StatusTag status={area.status} label={area.label} />
      </p>
      <h3 className={styles.name} id={`service-${area.id}`}>
        {area.name}
      </h3>
      <p className={styles.line}>{area.line}</p>
      <p className={styles.detail}>{area.detail}</p>
      {area.link ? (
        <Link className={cx("lg-link", styles.link)} href={area.link.href}>
          {area.link.label}
        </Link>
      ) : null}
    </div>
  );
}

const DRAWINGS: Record<ServiceArea["id"], React.ReactNode> = {
  starting: <StartingFigure />,
  improving: <ImprovingFigure />,
  technology: (
    <div className={styles.pair}>
      <OsStackFigure />
      <CloakFigure />
    </div>
  ),
  training: <TrainingFigure />,
  growth: <GrowthFigure />,
};

/**
 * Section 3: what Lawgistics does, and how far along each part is. Five drawings, each its own composition and each in
 * its own place on a staggered layout, because the five are at five different stages of readiness.
 */
export function Services() {
  return (
    <section className={styles.services} data-section="services" id="services" aria-labelledby="services-title">
      <div className="lg-wrap">
        <h2 className={styles.title} id="services-title">
          {servicesHeadline}
        </h2>
        <div className={styles.items}>
          {serviceAreas.map((area) => (
            <article key={area.id} className={cx(styles.item, styles[area.id])} aria-labelledby={`service-${area.id}`}>
              <div className={styles.drawing}>{DRAWINGS[area.id]}</div>
              <Words area={area} />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
