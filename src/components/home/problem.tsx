import { fragments, problem, workflowSteps, type Fragment } from "@/content/home";
import styles from "./problem.module.css";
import { SurveyMotion } from "./survey-motion";

/**
 * Where each scrap would like to start when the section scrolls into view, and how it tilts. fx and fy are fractions of
 * the empty field above the route (so a scrap can never land on the headline or the body); r is its tilt there. On a phone
 * there is no field: mx is how far a scrap sits to one side of its place (negative is left) and mr how far it is tilted
 * until its own step reaches the middle of the window. Scraps of one step tilt the same way, so their corners keep clear
 * of each other. These are only first choices: the script that moves the scraps measures the drawing, and moves a start
 * position when it would let one scrap touch another on its way to its place. All of it is only the start of the
 * movement: the markup, and the page without scripts, show every scrap in its place.
 */
const START: Record<string, { fx: number; fy: number; r: number; mx: number; mr: number }> = {
  whatsapp: { fx: 0.74, fy: 0.06, r: 5, mx: 30, mr: 4 },
  call: { fx: 0.4, fy: 0.9, r: -6, mx: -12, mr: 4 },
  email: { fx: 0.05, fy: 0.46, r: -7, mx: 34, mr: -5 },
  note: { fx: 0.62, fy: 0.62, r: 7, mx: -14, mr: -5 },
  letter: { fx: 0.3, fy: 0.04, r: 9, mx: 38, mr: 6 },
  sheet: { fx: 0.96, fy: 0.46, r: -10, mx: 40, mr: -5 },
  task: { fx: 0.18, fy: 0.9, r: -4, mx: 30, mr: 4 },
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
 * The track and the stage change nothing until the script has measured the screen: on a screen wide and tall enough it
 * pins the stage for a stretch of scrolling, so the scattered pieces and the headline are seen together first. Where the
 * script will certainly pin, the stylesheet has already made room for that stretch, so nothing below moves when it runs.
 */
export function Problem() {
  return (
    <section className={styles.problem} data-section="problem" id="problem" aria-labelledby="problem-title">
      <div className="lg-wrap">
        <div className={styles.track} data-track>
          <div className={styles.stage} data-stage>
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

            <div className={styles.survey} id="problem-survey">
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
        </div>
      </div>
      <SurveyMotion rootId="problem-survey" />
    </section>
  );
}
