"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { StatusTag } from "@/components/status-tag";
import { planCopy, practiceLegend, practiceStages, type PracticeStage } from "@/content/home";
import { cx } from "./cx";
import styles from "./plan.module.css";
import { TallPlan, WidePlan } from "./plan-drawings";
import { TALL_ROUTE, TALL_WALK, WIDE_ROUTE, WIDE_WALK, type RoomId } from "./plan-geometry";
import { useHydrated } from "./use-hydrated";

const ids = practiceStages.map((stage) => stage.id as RoomId);

/** What is printed under a room says "OS: in testing"; spoken, after "Lawgistics OS," it must not say "OS" twice. */
const withoutOs = (short: string) => short.replace(/^OS:\s*/, "");

/** Today's status in words, for the spoken label: only a "now" status is "available today". */
const todaySpoken = (stage: PracticeStage) => (stage.today.status === "now" ? practiceLegend.today : practiceLegend.byConversation);

function Readout({ stage, hidden }: { stage: PracticeStage; hidden: boolean }) {
  const { today, os } = stage;
  return (
    <article className={styles.note} id={`stage-${stage.id}`} hidden={hidden}>
      <h3 className={styles.noteRoom}>{stage.name}</h3>
      <p className={styles.noteWhat}>{stage.happens}</p>
      <dl className={styles.noteList}>
        <div className={cx(styles.noteRow, styles.noteToday)} data-status={today.status}>
          <dt>
            <span className={cx("lg-swatch", today.status === "now" ? "lg-swatch--live" : "lg-swatch--dotted")} aria-hidden="true" />
            {planCopy.today}
          </dt>
          <dd>
            <span className={styles.chip}>
              <StatusTag status={today.status} label={today.label} />
            </span>
            <span className={styles.noteOffer}>{today.offer}.</span> {today.detail}
            {today.link ? (
              <>
                {" "}
                {today.link.href.startsWith("/") ? (
                  <Link className={cx("lg-link", styles.noteLink)} href={today.link.href}>
                    {today.link.label}
                  </Link>
                ) : (
                  <a className={cx("lg-link", styles.noteLink)} href={today.link.href}>
                    {today.link.label}
                  </a>
                )}
              </>
            ) : null}
          </dd>
        </div>
        <div className={cx(styles.noteRow, styles.noteOs)}>
          <dt>
            <span className="lg-swatch lg-swatch--dashed" aria-hidden="true" />
            {planCopy.os}
          </dt>
          <dd>
            <span className={styles.chip}>
              <StatusTag status={os.status} label={os.label} />
            </span>
            {os.detail}
          </dd>
        </div>
      </dl>
    </article>
  );
}

/**
 * The interactive plan of a practice. Five rooms, one route. Choosing a room (click, tap, or the arrow keys, Home and End
 * while focus is in the group) walks the marker along the route to it, lights the room, and swaps the readout beside it.
 * Until the page has hydrated, and without JavaScript at all, all five readouts are listed in full.
 */
export function Plan() {
  const [selected, setSelected] = useState<RoomId>("enquiry");
  const live = useHydrated();
  const group = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLDivElement>(null);

  const choose = (id: RoomId) => setSelected(id);

  /**
   * On a phone the readout sits under the plan, out of sight of the room that was just chosen. A deliberate tap or click
   * on a room (not a key press, and never on load) brings it into view, by the least scrolling that does it. It follows
   * the visitor's motion setting: smooth only when they have not asked for less.
   */
  const reveal = () => {
    if (!window.matchMedia("(max-width: 719px)").matches) return;
    const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    // after React has swapped the readout in
    requestAnimationFrame(() => readout.current?.scrollIntoView({ block: "nearest", behavior }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next = ids[event.key === "Home" ? 0 : ids.length - 1];
    if (!next) return;
    choose(next);
    group.current?.querySelector<HTMLInputElement>(`input[value="${next}"]`)?.focus();
  };

  const walk = { "--walk-w": WIDE_WALK[selected], "--walk-t": TALL_WALK[selected] } as CSSProperties;
  const routes = { "--route-wide": `path("${WIDE_ROUTE}")`, "--route-tall": `path("${TALL_ROUTE}")` } as CSSProperties;

  return (
    <div className={styles.root} data-live={live}>
      <div className={styles.planCol}>
        <div className={styles.head}>
          <h2 className={styles.title} id="plan-title">
            {planCopy.title}
          </h2>
          <p className={styles.hint}>{planCopy.hint}</p>
          <ul className={styles.legend} aria-label="Key">
            <li>
              <span className="lg-swatch" aria-hidden="true" />
              {practiceLegend.today}
            </li>
            <li>
              <span className="lg-swatch lg-swatch--dashed" aria-hidden="true" />
              {practiceLegend.os}
            </li>
            <li>
              <span className="lg-swatch lg-swatch--dotted" aria-hidden="true" />
              {practiceLegend.byConversation}
            </li>
          </ul>
        </div>

        <div
          className={styles.plan}
          role="radiogroup"
          aria-labelledby="plan-title"
          ref={group}
          onKeyDown={onKeyDown}
          style={{ ...walk, ...routes }}
        >
          <WidePlan selected={selected} route={WIDE_ROUTE} />
          <TallPlan selected={selected} route={TALL_ROUTE} />

          {practiceStages.map((stage) => (
            <span key={stage.id} className={cx(styles.roomWrap, styles[stage.id])}>
              <input
                className={styles.radio}
                type="radio"
                name="room"
                id={`room-${stage.id}`}
                value={stage.id}
                checked={selected === stage.id}
                disabled={!live}
                onChange={() => choose(stage.id as RoomId)}
              />
              <label className={styles.room} htmlFor={`room-${stage.id}`} onClick={reveal}>
                <span className={styles.name}>{stage.name}</span>
                <span className="lg-vh">. </span>
                <span className={styles.status}>
                  <span className={styles.today} data-status={stage.today.status}>
                    <span className="lg-vh">{todaySpoken(stage)}: </span>
                    {stage.today.short}
                    <span className="lg-vh">. </span>
                  </span>
                  <span className={styles.os}>
                    <span className="lg-vh">Lawgistics OS, </span>
                    <span aria-hidden="true">{stage.os.short}</span>
                    <span className="lg-vh">{withoutOs(stage.os.short)}.</span>
                  </span>
                </span>
              </label>
            </span>
          ))}
        </div>
      </div>

      <div className={styles.readout} aria-live="polite" ref={readout}>
        {practiceStages.map((stage) => (
          <Readout key={stage.id} stage={stage} hidden={live && stage.id !== selected} />
        ))}
      </div>
    </div>
  );
}
