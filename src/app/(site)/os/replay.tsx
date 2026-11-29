"use client";

import { useState, useSyncExternalStore } from "react";
import styles from "./os.module.css";

const subscribe = () => () => {};

/**
 * Wraps the workflow illustration so it can be drawn again on request.
 *
 * Without JavaScript the illustration is already complete and the control does not exist (the stylesheet removes
 * the row when scripting is off). With reduced motion the control is hidden by the stylesheet, because there is
 * nothing to replay. Before the page has hydrated the row is already in the layout, only invisible and out of the
 * tab order, so the control appearing does not push everything below it down by its own height.
 */
export function Replay({ children }: { children: React.ReactNode }) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [run, setRun] = useState(0);

  return (
    <>
      <div key={run} className={run > 0 ? styles.play : undefined}>
        {children}
      </div>
      <div className={styles.replayRow} data-ready={ready ? "true" : "false"}>
        <button type="button" className={styles.replay} onClick={() => setRun((n) => n + 1)}>
          <span className={styles.replayMark} aria-hidden="true" />
          Replay the illustration
        </button>
      </div>
    </>
  );
}
