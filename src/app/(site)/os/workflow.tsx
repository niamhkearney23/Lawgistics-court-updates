import type { CSSProperties } from "react";
import { osDemo } from "@/content/home";
import { Replay } from "./replay";
import styles from "./os.module.css";

/**
 * How the software handles an enquiry, drawn as a swimlane: a person's steps above, the software's below, and
 * one route that crosses between them. It is an illustration and says so. It is never a screenshot: nothing here
 * is an interface, and every name and number comes from `osDemo.sample`, which is plainly sample data.
 *
 * The steps alternate between the two lanes because that is what the copy describes: the software captures,
 * a person reviews, the software searches, the principal decides, the software opens the matter.
 */

const LANE = { person: "A person", software: "The software" } as const;

type Sample = typeof osDemo.sample;

/** A small sample-data note under each step. Index matches osDemo.steps. */
function sampleFor(index: number, sample: Sample): { label: string; value: string } | null {
  const notes = [
    { label: "Enquiry from", value: sample.client },
    { label: "Picked out", value: sample.company },
    { label: "Searched for", value: sample.company },
    { label: "Reason", value: "Sample reason" },
    { label: "Sample number", value: sample.matter },
  ];
  return notes[index] ?? null;
}

export function Workflow() {
  const { steps, sample, label } = osDemo;
  const count = steps.length;
  const lanes = steps.map((_, i) => (i % 2 === 0 ? "software" : "person") as keyof typeof LANE);

  return (
    <figure className={styles.flow}>
      <figcaption className={styles.flowCaption}>
        <span className={styles.flowTag}>{label}</span>
        <span className={styles.flowSample}>Every name and number is sample data.</span>
      </figcaption>

      <ul className={styles.flowKey} aria-hidden="true">
        <li>
          <span className="lg-swatch" />
          {LANE.person}
        </li>
        <li>
          <span className="lg-swatch lg-swatch--dashed" />
          {LANE.software}
        </li>
      </ul>

      <Replay>
        <div className={styles.lanes} style={{ "--n": count } as CSSProperties}>
          <span className={`${styles.band} ${styles.bandPerson}`} aria-hidden="true" />
          <span className={`${styles.band} ${styles.bandSoftware}`} aria-hidden="true" />
          <span className={`${styles.laneName} ${styles.laneNamePerson}`} aria-hidden="true">
            {LANE.person}
          </span>
          <span className={`${styles.laneName} ${styles.laneNameSoftware}`} aria-hidden="true">
            {LANE.software}
          </span>

          <ol role="list" className={styles.steps}>
            {steps.map((step, i) => {
              const lane = lanes[i] ?? "software";
              const note = sampleFor(i, sample);
              const classes = [
                styles.step,
                lane === "person" ? styles.stepPerson : styles.stepSoftware,
                i === 0 ? styles.first : "",
                i === count - 1 ? styles.last : "",
              ].join(" ");
              return (
                <li
                  key={step.title}
                  className={classes}
                  style={{ gridColumn: i + 2, gridRow: lane === "person" ? 1 : 2, "--d": `${(i * 0.8).toFixed(2)}s` } as CSSProperties}
                >
                  <span className={styles.lineIn} aria-hidden="true" />
                  <span className={styles.lineOut} aria-hidden="true" />
                  <span className={styles.node} aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className={styles.stepBody}>
                    <p className={styles.stepLane}>{LANE[lane]}</p>
                    <h3 className={styles.stepTitle}>{step.title}</h3>
                    <p className={styles.stepDetail}>{step.detail}</p>
                    {note ? (
                      <p className={styles.sample}>
                        <span>{note.label}</span>
                        {note.value}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>

          {steps.slice(0, -1).map((step, i) => (
            <span
              key={step.title}
              className={styles.hop}
              aria-hidden="true"
              style={{ gridColumn: i + 2, "--d": `${(i * 0.8 + 0.62).toFixed(2)}s` } as CSSProperties}
            />
          ))}
        </div>
      </Replay>
    </figure>
  );
}
