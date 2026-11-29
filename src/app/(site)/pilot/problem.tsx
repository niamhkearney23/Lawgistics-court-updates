import { patterns, pilot } from "@/content/pilot";
import shared from "./shared.module.css";
import styles from "./problem.module.css";

/** Sets the last clause of the problem sentence in full ink, so the eye lands on what it turns on. */
function splitProblem(text: string): [string, string] {
  const at = Math.max(text.lastIndexOf(" can depend on "), text.lastIndexOf(" depends on "));
  return at === -1 ? [text, ""] : [text.slice(0, at + 1), text.slice(at + 1)];
}

export function Problem() {
  const [head, tail] = splitProblem(pilot.problem);
  return (
    <section className={`${shared.sec} ${shared.white} ${styles.problem}`} data-section="problem" aria-labelledby="problem-title">
      <div className="lg-wrap">
        <h2 id="problem-title" className="lg-label">
          The problem
        </h2>
        <p className={styles.statement}>
          {head}
          {tail ? <span className={styles.tail}>{tail}</span> : null}
        </p>

        <div className={styles.patterns}>
          <div className={styles.caption}>
            <h3 className={styles.captionTitle}>Patterns we expect to find</h3>
            <p className={styles.captionNote}>The review checks which of them are true of your practice.</p>
          </div>
          <ul className={styles.list}>
            {patterns.map((pattern) => (
              <li key={pattern.lead} className={styles.item}>
                <span className={styles.lead}>{pattern.lead}</span>
                <span className={styles.body}>{pattern.body}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
