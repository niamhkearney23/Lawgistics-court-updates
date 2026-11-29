import type { CSSProperties } from "react";
import { fragments, problem, workflowSteps, type Fragment } from "@/content/home";
import styles from "./problem.module.css";
import { SurveyMotion } from "./survey-motion";

/**
 * Where each scrap starts when the section is scrolled into view, and how it tilts.
 * fx and fy are fractions of the empty field above the route (so a scrap can never land on the headline or the body);
 * mx and mr are how far, and at what angle, a scrap comes in from the side on a phone. All of it is only the start of
 * the movement: the markup, and the page without scripts, show every scrap already in its place.
 */
const START: Record<string, { fx: number; fy: number; r: number; mx: number; mr: number }> = {
  whatsapp: { fx: 0.58, fy: 0.04, r: 5, mx: 34, mr: 4 },
  call: { fx: 0.84, fy: 0.62, r: -6, mx: 46, mr: -5 },
  email: { fx: 0.12, fy: 0.5, r: -7, mx: 40, mr: -6 },
  note: { fx: 0.46, fy: 0.68, r: 7, mx: 30, mr: 5 },
  letter: { fx: 0.3, fy: 0.02, r: 9, mx: 38, mr: -5 },
  sheet: { fx: 0.9, fy: 0.26, r: -10, mx: 44, mr: 4 },
  task: { fx: 0.03, fy: 0.74, r: -4, mx: 36, mr: -3 },
};

function Scrap({ fragment }: { fragment: Fragment }) {
  const start = START[fragment.id] ?? { fx: 0.5, fy: 0.5, r: 0, mx: 30, mr: 0 };
  const data = {
    "data-find": "",
    "data-fx": start.fx,
    "data-fy": start.fy,
    "data-r": start.r,
    "data-mx": start.mx,
    "data-mr": start.mr,
  };
  const className = `${styles.find} ${styles[fragment.kind]}`;

  switch (fragment.kind) {
    case "message":
      return (
        <li className={className} {...data}>
          <span className={styles.tag}>{fragment.label}</span>
          <span className={styles.text}>{fragment.text}</span>
        </li>
      );
    case "email":
      return (
        <li className={className} {...data}>
          <svg className={styles.flap} viewBox="0 0 100 13" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path d="M0 0L50 12L100 0" />
          </svg>
          <span className={styles.tag}>{fragment.label}</span>
          <span className={`${styles.text} ${styles.strong}`}>{fragment.text}</span>
        </li>
      );
    case "call":
      return (
        <li className={className} {...data}>
          <span className={styles.callIcon} aria-hidden="true" />
          <span className={styles.text}>
            <span className="lg-vh">{fragment.label}: </span>
            {fragment.text}
          </span>
        </li>
      );
    case "document":
      return (
        <li className={className} {...data}>
          <svg className={styles.page} viewBox="0 0 104 132" aria-hidden="true" focusable="false">
            <path d="M.5.5h79l24 24v107H.5z" />
            <path className={styles.thin} d="M79.5.5v24h24M14 40h46M14 56h76M14 68h76M14 80h60M14 96h76M14 108h40" />
          </svg>
          <span className={styles.file}>
            <span className="lg-vh">{fragment.label}: </span>
            {fragment.text}
          </span>
        </li>
      );
    case "spreadsheet":
      return (
        <li className={className} {...data}>
          <svg className={styles.grid} viewBox="0 0 168 80" aria-hidden="true" focusable="false">
            <path d="M.5.5h167v79H.5z" />
            <path className={styles.thin} d="M.5 16.5h167M.5 32.5h167M.5 48.5h167M.5 64.5h167M28.5.5v79M74.5.5v79M120.5.5v79" />
          </svg>
          <span className={styles.file}>
            <span className="lg-vh">{fragment.label}: </span>
            {fragment.text}
          </span>
        </li>
      );
    case "task":
      return (
        <li className={className} {...data}>
          <span className={styles.box} aria-hidden="true" />
          <span className={styles.text}>
            <span className="lg-vh">{fragment.label}: </span>
            {fragment.text}
          </span>
        </li>
      );
    case "note":
      return (
        <li className={className} {...data}>
          <span className={styles.text}>
            <span className="lg-vh">{fragment.label}: </span>
            {fragment.text}
          </span>
        </li>
      );
  }
}

/**
 * Section 2: the problem. Scraps of one enquiry are scattered across the page; as the visitor scrolls, they are drawn
 * onto one route through five steps. In the markup, without scripts and with reduced motion, the route is already drawn.
 */
export function Problem() {
  return (
    <section className={styles.problem} data-section="problem" id="problem" aria-labelledby="problem-title">
      <div className="lg-wrap">
        <header className={styles.intro}>
          <p className={`lg-label ${styles.kicker}`}>{problem.kicker}</p>
          <h2 className={styles.title} id="problem-title">
            {problem.headlineLines.map((line, i) => (
              <span key={line}>
                {i > 0 ? " " : null}
                <span className={styles.line}>{line}</span>
              </span>
            ))}
          </h2>
          <p className={styles.body}>{problem.body}</p>
        </header>

        <div className={styles.survey} id="problem-survey" style={{ "--finds-h": "340px" } as CSSProperties}>
          <div className={styles.route} aria-hidden="true" data-route>
            <span className={styles.routeBase} />
            <span className={styles.routeLive} />
          </div>
          <ol className={styles.stations}>
            {workflowSteps.map((step, i) => (
              <li key={step} className={styles.station} data-station={i}>
                <p className={styles.stationName}>
                  <span className={styles.dot} data-dot aria-hidden="true" />
                  {step}
                </p>
                <ul className={styles.finds}>
                  {fragments
                    .filter((fragment) => fragment.settles === i)
                    .map((fragment) => (
                      <Scrap key={fragment.id} fragment={fragment} />
                    ))}
                </ul>
              </li>
            ))}
          </ol>
        </div>

        <div className={styles.outro} data-outro>
          <p className={styles.resolve}>
            <span className={styles.live}>{problem.resolutionParts[0]}</span> {problem.resolutionParts[1]}
          </p>
          <p className={styles.smallPrint}>{problem.smallPrint}</p>
        </div>
      </div>
      <SurveyMotion rootId="problem-survey" />
    </section>
  );
}
