import type { CSSProperties } from "react";
import { osDemo } from "@/content/home";
import { Replay } from "./replay";
import styles from "./os.module.css";

/**
 * How the software handles an enquiry, drawn as a swimlane: a person's steps above, the software's below, and
 * one route that runs through all five. It is an illustration and says so. It is never a screenshot: nothing here
 * is an interface, and every name and number comes from `osDemo.sample`, which is plainly sample data.
 *
 * Which lane a step sits in, and what it is called, comes from `osDemo.steps[].lane` and `osDemo.lanes`, the same
 * source the home page uses, so the two pages cannot disagree about who does what: a person pastes the enquiry
 * in, the software picks out names, dates and gaps for a person to confirm, the software searches, the principal
 * decides, and the software opens the matter. Consecutive steps in one lane stay on one unbroken line: the route
 * only crosses between the lanes where the lane changes.
 */

type Sample = typeof osDemo.sample;
type StepId = (typeof osDemo.steps)[number]["id"];

/** The small sample-data note under each step, keyed by step so reordering the steps cannot mislabel one. */
const NOTES: Record<StepId, (sample: Sample) => { label: string; value: string }> = {
  captured: (sample) => ({ label: "Enquiry from", value: sample.client }),
  reviewed: (sample) => ({ label: "Picked out", value: sample.company }),
  conflict: (sample) => ({ label: "Searched for", value: sample.company }),
  decision: (sample) => ({ label: osDemo.words.reason, value: sample.reason }),
  opened: (sample) => ({ label: "Sample number", value: sample.matter }),
};

export function Workflow() {
  const { steps, sample, label, lanes, sampleNote } = osDemo;
  const count = steps.length;

  return (
    <figure className={styles.flow}>
      <figcaption className={styles.flowCaption}>
        <span className={styles.flowTag}>{label}</span>
        <span className={styles.flowSample}>{sampleNote}</span>
      </figcaption>

      <ul className={styles.flowKey} aria-hidden="true">
        <li>
          <span className="lg-swatch" />
          {lanes.person}
        </li>
        <li>
          <span className="lg-swatch lg-swatch--dashed" />
          {lanes.software}
        </li>
      </ul>

      <Replay>
        <div className={styles.lanes} style={{ "--n": count } as CSSProperties}>
          <span className={`${styles.band} ${styles.bandPerson}`} aria-hidden="true" />
          <span className={`${styles.band} ${styles.bandSoftware}`} aria-hidden="true" />
          <span className={`${styles.laneName} ${styles.laneNamePerson}`} aria-hidden="true">
            {lanes.person}
          </span>
          <span className={`${styles.laneName} ${styles.laneNameSoftware}`} aria-hidden="true">
            {lanes.software}
          </span>

          <ol role="list" className={styles.steps}>
            {steps.map((step, i) => {
              const lane = step.lane;
              const stays = i > 0 && steps[i - 1]?.lane === lane;
              const note = NOTES[step.id](sample);
              const classes = [
                styles.step,
                lane === "person" ? "" : styles.stepSoftware,
                i === 0 ? styles.first : "",
                i === count - 1 ? styles.last : "",
                stays ? styles.stay : "",
              ].join(" ");
              return (
                <li
                  key={step.id}
                  className={classes}
                  style={{ gridColumn: i + 2, gridRow: lane === "person" ? 1 : 2, "--d": `${(i * 0.8).toFixed(2)}s` } as CSSProperties}
                >
                  <span className={styles.lineIn} aria-hidden="true" />
                  <span className={styles.lineOut} aria-hidden="true" />
                  <span className={styles.node} aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className={styles.stepBody}>
                    <p className={styles.stepLane}>{lanes[lane]}</p>
                    <h3 className={styles.stepTitle}>{step.title}</h3>
                    <p className={styles.stepDetail}>{step.detail}</p>
                    <p className={styles.sample}>
                      <span>{note.label}</span>
                      {note.value}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>

          {/* A drop between the lanes, only where the route changes lane. */}
          {steps.slice(0, -1).map((step, i) =>
            steps[i + 1]?.lane === step.lane ? null : (
              <span
                key={step.id}
                className={styles.hop}
                aria-hidden="true"
                style={{ gridColumn: i + 2, "--d": `${(i * 0.8 + 0.62).toFixed(2)}s` } as CSSProperties}
              />
            ),
          )}
        </div>
      </Replay>
    </figure>
  );
}
