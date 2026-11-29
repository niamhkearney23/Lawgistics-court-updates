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
 * One service: its status and name, its drawing, then what it is. The same three parts in every tier, so the markup
 * reads the same to a screen reader whichever way the drawing is laid out around it.
 */
function Area({ area }: { area: ServiceArea }) {
  return (
    <article className={cx(styles.item, styles[area.status], styles[area.id])} aria-labelledby={`service-${area.id}`}>
      <header className={styles.head}>
        <ul className={styles.status} aria-label="Status">
          <li>
            <StatusTag status={area.status} label={area.label} />
          </li>
          {area.also?.map((chip) => (
            <li key={chip.label}>
              <StatusTag status={chip.status} label={chip.label} />
            </li>
          ))}
        </ul>
        <h3 className={styles.name} id={`service-${area.id}`}>
          {area.name}
        </h3>
      </header>
      <div className={styles.drawing}>{DRAWINGS[area.id]}</div>
      <div className={styles.words}>
        <p className={styles.line}>{area.line}</p>
        <p className={styles.detail}>{area.detail}</p>
        {area.link ? (
          <Link className={cx("lg-link", styles.link)} href={area.link.href}>
            {area.link.label}
          </Link>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Section 3: what Lawgistics does, and how far along each part is. The line style is the layout. What can be bought
 * today sits in two big panels under a solid rule. What cannot yet is a ruled ledger beneath, each row under the rule
 * for its own status: dashed for in development, dotted for by conversation. The status words stay on every row.
 */
export function Services() {
  const today = serviceAreas.filter((area) => area.status === "now");
  const notYet = serviceAreas.filter((area) => area.status !== "now");
  return (
    <section className={styles.services} data-section="services" id="services" aria-labelledby="services-title">
      <div className="lg-wrap">
        <h2 className={styles.title} id="services-title">
          {servicesHeadline}
        </h2>
        <div className={styles.today}>
          {today.map((area) => (
            <Area key={area.id} area={area} />
          ))}
        </div>
        <div className={styles.ledger}>
          {notYet.map((area) => (
            <Area key={area.id} area={area} />
          ))}
        </div>
      </div>
    </section>
  );
}
