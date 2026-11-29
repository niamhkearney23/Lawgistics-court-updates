import Link from "next/link";
import { timeline, timelineNote } from "@/content/pilot";
import { primaryAction, site } from "@/content/site";
import styles from "./blocks.module.css";

export { styles as blockStyles };

/** The opening of a page: heading and lede on the left, a supporting panel on the right. */
export function PageHero({
  eyebrow,
  title,
  lede,
  actions,
  aside,
}: {
  eyebrow: string;
  title: React.ReactNode;
  lede: React.ReactNode;
  actions?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className={styles.hero}>
      <div className={`wrap ${styles.heroGrid}`}>
        <div className={styles.heroCopy}>
          <span className={`eyebrow ${styles.mark}`}>{eyebrow}</span>
          <h1>{title}</h1>
          <p className={styles.heroLede}>{lede}</p>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </div>
        {aside ? <div className={styles.heroAside}>{aside}</div> : null}
      </div>
    </section>
  );
}

/** The margin column of a section: a small label, the heading, and an optional introduction. */
export function SectionHead({
  eyebrow,
  title,
  children,
  sticky = false,
  id,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  children?: React.ReactNode;
  sticky?: boolean;
  id?: string;
}) {
  return (
    <div className={`${styles.head} ${sticky ? styles.headSticky : ""}`}>
      {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
      <h2 id={id}>{title}</h2>
      {children}
    </div>
  );
}

/** The pilot's six weeks as a ruled schedule. The left column is a real date range, not decoration. */
export function Schedule() {
  return (
    <div>
      <ol className={styles.schedule}>
        {timeline.map((phase) => (
          <li key={phase.title} className={styles.scheduleRow}>
            <span className={styles.scheduleWhen}>{phase.when}</span>
            <span className={styles.scheduleTitle}>{phase.title}</span>
            <span className={styles.scheduleDetail}>{phase.detail}</span>
          </li>
        ))}
      </ol>
      <p className={styles.scheduleNote}>{timelineNote}</p>
    </div>
  );
}

const JOURNEY = [
  { name: "Enquiry", note: "Recorded once, in one register, however it arrived." },
  { name: "Conflict check", note: "Searched, decided by the principal, and logged." },
  { name: "Engagement", note: "Sent from a checklist, so nothing is left out." },
  { name: "File opened", note: "A folder made the same way every time." },
  { name: "First tasks", note: "Each with an owner and a date." },
] as const;

/** The workflow the pilot sets up by default, drawn as the path an enquiry takes. */
export function JourneyFigure() {
  return (
    <figure className={styles.journey}>
      <ol className={styles.journeyTrack}>
        {JOURNEY.map((step) => (
          <li key={step.name} className={styles.journeyStep}>
            <span className={styles.journeyName}>{step.name}</span>
            <span className={styles.journeyNote}>{step.note}</span>
          </li>
        ))}
      </ol>
      <figcaption className={styles.journeyCaption}>
        The default workflow: first enquiry to open matter. Your version is agreed with you and uses your own steps and names.
      </figcaption>
    </figure>
  );
}

/** The one enquiry action, repeated at the foot of each page. */
export function CtaBand({
  title = "Tell us how enquiries reach you today.",
  children,
}: {
  title?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={styles.cta} aria-labelledby="cta-title">
      <div className={`wrap ${styles.ctaInner}`}>
        <h2 id="cta-title">{title}</h2>
        <div className="stack">
          <p>
            {children ?? (
              <>
                The form takes about three minutes. We reply {site.replyPromise} and, if the pilot looks like a fit, arrange a{" "}
                {site.firstCallLength} call. If it is not right for you, we will say so.
              </>
            )}
          </p>
          <p>
            <Link href={primaryAction.href} className="button">
              {primaryAction.label}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
