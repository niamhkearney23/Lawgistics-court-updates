import Link from "next/link";
import { StatusTag } from "@/components/status-tag";
import { pilotArtifacts, pilotHome } from "@/content/home";
import { pilot, timeline } from "@/content/pilot";
import { primaryAction } from "@/content/site";
import { cx } from "./cx";
import styles from "./pilot.module.css";

/**
 * Where each of the five phases sits on the six-week drawing, in week columns (0 is the start of week 1, 6 the end of week 6).
 * A span has a bar; a milestone has a mark. `keepsWeek` is the week whose deliverables hang from the axis above the phase.
 */
const SHAPE = [
  { id: "review", kind: "span", from: 0, to: 1, keepsWeek: 1, text: [2, 6] },
  { id: "design", kind: "span", from: 0, to: 2, keepsWeek: 2, text: [3, 7] },
  { id: "live", kind: "mark", at: 2, side: "start", text: [3, 7] },
  { id: "use", kind: "use", from: 2, to: 6, text: [1, 3] },
  { id: "next", kind: "mark", at: 6, side: "end", keepsWeek: 6, text: [4, 7] },
] as const;

/** Mid-week positions of the four weekly check-ins, as a share of the "in use" bar (weeks 3 to 6). */
const CHECKINS = [12.5, 37.5, 62.5, 87.5];

function Keeps({ week }: { week: number }) {
  const items = pilotArtifacts.filter((item) => item.week === week);
  if (items.length === 0) return null;
  return (
    <ul className={cx(styles.keeps, styles[`week${week}`])} aria-label={`What you keep from week ${week}`}>
      {items.map((item) => (
        <li key={item.name} className={styles.keep}>
          <span className={styles.keepName}>{item.name}</span>
          <span className={styles.keepForm}>{item.form}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Section 4: the pilot, the one thing that can be bought today. The six weeks are drawn as a plan: week gridlines
 * behind, the five phases laid out as bars and marks at their real weeks, and the six things the practice keeps hung from
 * the axis at the week each arrives. On a phone the same drawing runs down the page.
 */
export function PilotSection() {
  return (
    <section className={styles.pilot} data-section="pilot" id="pilot" aria-labelledby="pilot-title">
      <div className="lg-wrap">
        <header className={styles.head}>
          <p className={cx("lg-label", styles.kicker)}>
            <StatusTag status="now" label={pilotHome.statusLabel} />
            {pilotHome.kicker}
          </p>
          <h2 className={styles.title} id="pilot-title">
            {pilotHome.titleLines.map((line, i) => (
              <span key={line}>
                {i > 0 ? " " : null}
                <span className={styles.line}>{line}</span>
              </span>
            ))}
          </h2>
          <p className={styles.lede}>{pilot.outcome}</p>
          <ul className={styles.facts}>
            {pilotHome.facts.map((fact) => (
              <li key={fact} className={styles.fact}>
                {fact}
              </li>
            ))}
          </ul>
        </header>

        <div className={styles.build}>
          <p className={styles.key}>
            <span className={styles.keyChip} aria-hidden="true" />
            {pilotHome.journeyKey}
          </p>

          <div className={styles.drawing}>
            <div className={styles.gridlines} aria-hidden="true">
              {[1, 2, 3, 4, 5, 6].map((week) => (
                <span key={week} />
              ))}
            </div>
            <ol className={styles.weeks} aria-hidden="true">
              {[1, 2, 3, 4, 5, 6].map((week) => (
                <li key={week}>Week {week}</li>
              ))}
            </ol>

            <ol className={styles.journey}>
              {timeline.map((phase, i) => {
                const shape = SHAPE[i];
                if (!shape) return null;
                const lane = { "--lane": i + 1 } as React.CSSProperties;
                const place =
                  shape.kind === "mark"
                    ? ({ "--c": shape.at, "--from": shape.at, "--to": shape.at } as React.CSSProperties)
                    : ({ "--from": shape.from, "--to": shape.to } as React.CSSProperties);
                const textPlace = { "--t0": shape.text[0], "--t1": shape.text[1] } as React.CSSProperties;
                return (
                  <li key={phase.title} className={cx(styles.phase, styles[shape.id])} style={{ ...lane, ...place }}>
                    {"keepsWeek" in shape ? <Keeps week={shape.keepsWeek} /> : null}
                    {shape.kind === "mark" ? (
                      <span className={cx(styles.mark, shape.side === "end" && styles.markEnd)} aria-hidden="true" />
                    ) : (
                      <span className={cx(styles.bar, shape.kind === "use" && styles.barUse)} aria-hidden="true">
                        {shape.kind === "use"
                          ? CHECKINS.map((at) => (
                              <i key={at} className={styles.checkin} style={{ left: `${at}%` }}>
                                <span>{pilotHome.checkIn}</span>
                              </i>
                            ))
                          : null}
                      </span>
                    )}
                    <div className={styles.text} style={textPlace}>
                      <p className={styles.when}>{phase.when}</p>
                      <h3 className={styles.phaseTitle}>{phase.title}</h3>
                      <p className={styles.detail}>{phase.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className={styles.close}>
          <div className={styles.intent}>
            <h3 className="lg-label">{pilotHome.meantToChangeHeading}</h3>
            <ul className={styles.changes}>
              {pilotHome.meantToChange.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className={styles.honest}>{pilotHome.honesty}</p>
          </div>

          <div className={styles.foot}>
            <div className={styles.isNotBlock}>
              <h3 className="lg-label">{pilotHome.isNotHeading}</h3>
              <ul className={styles.isNot}>
                {pilotHome.isNot.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <div className={styles.actions}>
              <Link href={primaryAction.href} data-cta="enquiry" className="lg-btn lg-btn--large">
                {primaryAction.label}
              </Link>
              <Link href={pilotHome.more.href} className="lg-link">
                {pilotHome.more.label}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
