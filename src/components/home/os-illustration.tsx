"use client";

import { useEffect, useRef, useState } from "react";
import { osDemo } from "@/content/home";
import { cx } from "./cx";
import styles from "./os.module.css";
import { useHydrated } from "./use-hydrated";

const { sample, words } = osDemo;

/** What is drawn on each step's sheet. Sample data only. */
function Sheet({ id }: { id: (typeof osDemo.steps)[number]["id"] }) {
  switch (id) {
    case "captured":
      return (
        <>
          <p className={styles.sTag}>{words.asReceived}</p>
          <p className={styles.sQuote}>{sample.enquiry}</p>
        </>
      );
    case "reviewed":
      return (
        <>
          <p className={styles.sTag}>{words.toConfirm}</p>
          <ul className={styles.sRows}>
            <li>
              <span className={styles.k}>{words.name}</span>
              <span>{sample.company}</span>
              <i />
            </li>
            <li>
              <span className={styles.k}>{words.name}</span>
              <span>{sample.counterparty}</span>
              <i />
            </li>
            <li>
              <span className={styles.k}>{words.date}</span>
              <span>{sample.date}</span>
              <i />
            </li>
            <li className={styles.sGap}>
              <span className={styles.k}>{words.gap}</span>
              <span>{sample.gap}</span>
              <i />
            </li>
          </ul>
        </>
      );
    case "conflict":
      return (
        <>
          <p className={styles.sTag}>{words.search}</p>
          <ul className={styles.sSearch}>
            <li>
              <span>{sample.company}</span>
              <em>{words.noMatch}</em>
            </li>
            <li>
              <span>{sample.counterparty}</span>
              <em>{words.noMatch}</em>
            </li>
          </ul>
          <p className={styles.sFoot}>{sample.register}</p>
        </>
      );
    case "decision":
      return (
        <>
          <p className={styles.sTag}>{words.decision}</p>
          <p className={styles.sChoice}>
            <span className={styles.sOn}>{words.accept}</span>
            <span>{words.decline}</span>
          </p>
          <p className={styles.sReason}>
            <span className={styles.k}>{words.reason}</span>
            {sample.reason}
          </p>
        </>
      );
    case "opened":
      return (
        <>
          <p className={styles.sTag}>{words.opened}</p>
          <p className={styles.sNumber}>{sample.matter}</p>
          <ul className={styles.sTree}>
            <li>
              <span className={styles.k}>{words.team}</span>
              {sample.principal}
            </li>
            <li>
              <span className={styles.k}>{words.folders}</span>
              {sample.folders}
            </li>
            <li>
              <span className={styles.k}>{words.tasks}</span>
              {sample.task}
            </li>
          </ul>
        </>
      );
  }
}

type Phase = "idle" | "reset";

/** Below this width the route runs down the page, and each step is drawn as it reaches the reader. */
const VERTICAL = "(max-width: 1279px)";

/**
 * The Lawgistics OS workflow, drawn in two lanes: what a person does above the route, what the software does below it.
 * It is an illustration, labelled as one in a tag that is always visible, and every word on its sheets is sample data.
 * In the markup, without scripts and with reduced motion it is fully drawn. With scripts, on a wide screen it draws
 * itself once when it is reached, one step after another on a timer; on a phone or tablet, where the route runs down the
 * page, each step is drawn as that step reaches the reader, so there is no clock to wait on. "Replay the illustration"
 * draws it again either way.
 */
export function OsIllustration() {
  const hydrated = useHydrated();
  const [phase, setPhase] = useState<Phase>("idle");
  const figure = useRef<HTMLElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const frames = useRef<number[]>([]);
  const stepWatch = useRef<IntersectionObserver | null>(null);

  const stopFrames = () => {
    for (const id of frames.current) cancelAnimationFrame(id);
    frames.current = [];
  };

  const steps = () => Array.from(figure.current?.querySelectorAll<HTMLElement>("[data-step]") ?? []);

  /** Two frames at rest, so the browser has painted the empty state before the drawing begins. */
  const afterRest = (then: () => void) => {
    frames.current.push(
      requestAnimationFrame(() => {
        frames.current.push(requestAnimationFrame(then));
      }),
    );
  };

  const play = () => {
    stopFrames();
    window.clearTimeout(timer.current);
    setPhase("reset");
    if (!window.matchMedia(VERTICAL).matches) {
      afterRest(() => setPhase("idle"));
      return;
    }
    const watch = stepWatch.current;
    for (const step of steps()) delete step.dataset.seen;
    if (!watch) {
      for (const step of steps()) step.dataset.seen = "true";
      afterRest(() => setPhase("idle"));
      return;
    }
    // Ask again which steps are in view: those are drawn now, the others as they come up the window.
    afterRest(() => {
      for (const step of steps()) {
        watch.unobserve(step);
        watch.observe(step);
      }
    });
  };

  useEffect(() => {
    const el = figure.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const pending = timer;
    const vertical = window.matchMedia(VERTICAL);
    const all = () => Array.from(el.querySelectorAll<HTMLElement>("[data-step]"));
    let started = false;
    let io: IntersectionObserver | undefined;

    if (vertical.matches) {
      // A step, and every step above it, is drawn once that step is in the upper 85% of the window.
      const watch = new IntersectionObserver(
        (entries) => {
          const list = all();
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const at = list.indexOf(entry.target as HTMLElement);
            for (let k = 0; k <= at; k++) (list[k] as HTMLElement).dataset.seen = "true";
          }
        },
        { rootMargin: "0px 0px -15% 0px", threshold: 0 },
      );
      stepWatch.current = watch;
      for (const step of all()) watch.observe(step);
      // Start from the empty drawing only when the real one is still below the fold, so nothing flashes on screen.
      if (el.getBoundingClientRect().top > window.innerHeight * 0.7) pending.current = window.setTimeout(() => setPhase("reset"), 0);
    } else {
      io = new IntersectionObserver(
        (entries) => {
          if (started || !entries.some((entry) => entry.isIntersecting)) return;
          started = true;
          io?.disconnect();
          setPhase("idle");
        },
        { threshold: 0.25 },
      );
      // Deferred a frame: the first render stays the complete drawing, which is what the server sent.
      if (el.getBoundingClientRect().top > window.innerHeight * 0.7) {
        pending.current = window.setTimeout(() => setPhase("reset"), 0);
        io.observe(el);
      }
    }

    // Crossing between the two layouts (a turned tablet): show everything, as drawn.
    const crossed = () => {
      stopFrames();
      window.clearTimeout(pending.current);
      for (const step of all()) step.dataset.seen = "true";
      io?.disconnect();
      setPhase("idle");
    };
    vertical.addEventListener("change", crossed);

    return () => {
      vertical.removeEventListener("change", crossed);
      io?.disconnect();
      stepWatch.current?.disconnect();
      stepWatch.current = null;
      stopFrames();
      window.clearTimeout(pending.current);
    };
  }, []);

  return (
    <figure className={styles.fig} data-phase={phase} ref={figure} aria-labelledby="os-illustration-label">
      <figcaption className={styles.caption}>
        <span className={styles.badge} id="os-illustration-label">
          {osDemo.label}
        </span>
        <span className={styles.sample}>{osDemo.sampleNote}</span>
        <button className={styles.replay} type="button" onClick={play} data-ready={hydrated ? "true" : "false"}>
          <span className={styles.playMark} aria-hidden="true" />
          {osDemo.replay}
        </button>
      </figcaption>

      <div className={styles.stage}>
        <p className={cx(styles.lane, styles.lanePerson)}>{osDemo.lanes.person}</p>
        <p className={cx(styles.lane, styles.laneSoftware)}>{osDemo.lanes.software}</p>
        <ol className={styles.steps}>
          {osDemo.steps.map((step, i) => {
            const previous = osDemo.steps[i - 1]?.lane ?? step.lane;
            return (
              <li
                key={step.id}
                className={styles.step}
                data-step
                data-lane={step.lane}
                data-from={previous}
                style={{ "--i": i } as React.CSSProperties}
              >
                <div className={styles.route} aria-hidden="true">
                  <span className={styles.stem} />
                  <span className={styles.seg} />
                  <span className={styles.hop} />
                  <span className={styles.node} />
                </div>
                <div className={styles.body}>
                  <div className={styles.words}>
                    <h3 className={styles.stepTitle}>
                      <span className="lg-vh">{osDemo.lanes[step.lane]}: </span>
                      {step.title}
                    </h3>
                    <p className={styles.stepDetail}>{step.detail}</p>
                  </div>
                  <div className={styles.sheet}>
                    <Sheet id={step.id} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </figure>
  );
}
