"use client";

import { useState, useSyncExternalStore } from "react";
import styles from "./os.module.css";

const subscribe = () => () => {};

/**
 * Wraps the workflow illustration so it can be drawn again on request.
 *
 * Without JavaScript the illustration is already complete and the control does not exist (it is only rendered
 * once the page has hydrated). With reduced motion the control is hidden by the stylesheet, because there is
 * nothing to replay.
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
      {ready ? (
        <div className={styles.replayRow}>
          <button type="button" className={styles.replay} onClick={() => setRun((n) => n + 1)}>
            <span className={styles.replayMark} aria-hidden="true" />
            Replay the illustration
          </button>
        </div>
      ) : null}
    </>
  );
}
