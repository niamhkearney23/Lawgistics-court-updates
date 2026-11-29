"use client";

import { useEffect, useRef, useState } from "react";
import { Money } from "@/components/ui/primitives";
import { BLOCKS_PER_WEEK, formatPercent, formatRM, planProjection } from "@/lib/money.ts";
import { finishPoint } from "@/lib/pace.ts";

type Props = {
  /** ledger: the full summary at the top of the form. bar: one line beside the save button. */
  variant: "ledger" | "bar";
  /** Blocks already confirmed this week. */
  done: number;
  /** Keys of the upcoming blocks that have a matter when the page loads. */
  initialFilled: string[];
  /** Upcoming blocks that can still be edited (each has an input). */
  editable: number;
  settings: { block_value: number; weekly_cost: number; share_percent: number | null } | null;
  /** The week's ten blocks in order: confirmed (done), editable (input) or gone (none). */
  slots: { key: string; label: string; kind: "done" | "input" | "none" }[];
};

/** Tracks which matter fields in the surrounding form are filled, and keeps that live as people type. */
function useFilledSlots(initial: string[]) {
  const ref = useRef<HTMLElement>(null);
  const [filled, setFilled] = useState<string[]>(initial);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const read = () =>
      setFilled(
        Array.from(form.querySelectorAll<HTMLInputElement>('input[name^="matter_"]'))
          .filter((i) => i.value.trim() !== "")
          .map((i) => i.name.slice("matter_".length)),
      );
    form.addEventListener("input", read);
    read();
    return () => form.removeEventListener("input", read);
  }, []);
  return [ref, filled] as const;
}

/** The value of the plan as it stands, as a projection. Never billing. */
export function PlanValue({ variant, done, initialFilled, editable, settings, slots }: Props) {
  const [ref, filled] = useFilledSlots(initialFilled);
  const planned = filled.length;
  const open = Math.max(editable - planned, 0);
  const total = done + planned;
  const p = settings ? planProjection(done, planned, open, settings) : null;
  const counted = slots.map((s) => s.kind === "done" || (s.kind === "input" && filled.includes(s.key)));
  const needed = p?.money.breakEvenBlocks ?? null;
  const at = needed ? finishPoint(counted, needed) : null;
  const doneOnly = needed ? finishPoint(slots.map((s) => s.kind === "done"), needed) : null;
  const pace =
    at && needed
      ? doneOnly
        ? `Break-even reached by ${slots[doneOnly - 1].label}, block ${doneOnly}. That leaves ${BLOCKS_PER_WEEK - doneOnly} blocks free.`
        : `At break-even by ${slots[at - 1].label}, block ${at}. That would leave ${BLOCKS_PER_WEEK - at} ${BLOCKS_PER_WEEK - at === 1 ? "block" : "blocks"} free.`
      : null;

  if (variant === "bar") {
    return (
      <span ref={ref} className="plan__bar">
        <strong className="num">
          {total} of {BLOCKS_PER_WEEK}
        </strong>{" "}
        lined up{p ? <>, <Money value={p.money.billed} compact flat /> projected</> : null}
      </span>
    );
  }

  return (
    <section ref={ref} className="section section--ink plan__value" aria-labelledby="plan-value-heading" aria-live="polite">
      <h2 id="plan-value-heading" className="visually-hidden">
        Value of this plan
      </h2>
      {p && settings ? (
        <>
          <div className="figures" style={{ ["--cols" as string]: 3 }}>
            <div className="figure">
              <p className="eyebrow">Projected revenue</p>
              <p className="figure__value">
                <Money value={p.money.billed} compact />
              </p>
              <p className="figure__note num">
                {total} of {BLOCKS_PER_WEEK} blocks &times; {formatRM(settings.block_value)}
              </p>
            </div>
            <div className="figure">
              <p className="eyebrow">{p.reached ? "Projected contribution" : "Short of break-even"}</p>
              <p className={p.reached ? "figure__value is-positive" : "figure__value"}>
                <Money value={p.reached ? Math.max(p.money.profit, 0) : p.money.remaining} compact />
              </p>
              <p className="figure__note num">
                {p.reached
                  ? p.money.fullWeekTarget > 0
                    ? `${formatPercent(p.money.targetPercent)} of the ${formatRM(p.money.fullWeekTarget)} target`
                    : "Costs covered"
                  : `${p.blocksToGo} more ${p.blocksToGo === 1 ? "block" : "blocks"}`}
              </p>
            </div>
            <div className="figure">
              <p className="eyebrow">Still open</p>
              <p className="figure__value">
                {open}
                <small>{open === 1 ? "block" : "blocks"}</small>
              </p>
              <p className="figure__note num">{open > 0 ? `Worth up to ${formatRM(p.openValue)}` : "Every block is lined up"}</p>
            </div>
          </div>
          <div className="milestone">
            <p className="finance__headline">
              {p.reached
                ? "This plan passes break-even."
                : p.breakEvenReachable
                  ? `Plan ${p.blocksToGo} more ${p.blocksToGo === 1 ? "block" : "blocks"} to cover this week's costs.`
                  : "Break-even is out of reach this week with the blocks left."}
            </p>
            {pace ? <p className="finance__pace">{pace}</p> : null}
            <p className="footnote">A projection, not billing. It assumes every planned block is confirmed.</p>
          </div>
        </>
      ) : (
        <p className="secondary">
          {total} of {BLOCKS_PER_WEEK} blocks lined up. No block value or weekly cost applies to this week, so there is no value to show.
        </p>
      )}
    </section>
  );
}
