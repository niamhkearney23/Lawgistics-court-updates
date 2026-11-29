"use client";

import { useEffect, useRef, useState } from "react";
import { Money } from "@/components/ui/primitives";
import { dueLabel, planCoverage, type DueItem } from "@/lib/fees.ts";

type Props = {
  variant: "ledger" | "bar";
  /** Milestones due this week or overdue, not yet completed. */
  items: DueItem[];
  /** Matter numbers already in this week's confirmed blocks. */
  doneMatters: string[];
  /** Matter numbers typed into the plan when the page loads. */
  initialMatters: string[];
  today: string;
};

/** Reads the matter numbers typed into the surrounding form, live. */
function useTypedMatters(initial: string[]) {
  const ref = useRef<HTMLElement>(null);
  const [typed, setTyped] = useState<string[]>(initial);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const read = () =>
      setTyped(Array.from(form.querySelectorAll<HTMLInputElement>('input[name^="matter_"]')).map((i) => i.value.trim()).filter(Boolean));
    form.addEventListener("input", read);
    read();
    return () => form.removeEventListener("input", read);
  }, []);
  return [ref, typed] as const;
}

/**
 * What this week's due milestones are worth, and which of them the plan gives a block to.
 * A milestone only gets done if someone works on its matter, so a matter with a fee due and no
 * block is the thing to fix before saving.
 */
export function PlanCoverage({ variant, items, doneMatters, initialMatters, today }: Props) {
  const [ref, typed] = useTypedMatters(initialMatters);
  const cover = planCoverage(items, [...doneMatters, ...typed]);
  const total = items.length;

  if (variant === "bar") {
    return (
      <span ref={ref} className="plan__bar">
        {total === 0 ? (
          "Nothing due this week"
        ) : (
          <>
            <strong className="num">
              {cover.covered.length} of {total}
            </strong>{" "}
            due have a block
          </>
        )}
      </span>
    );
  }

  return (
    <section ref={ref} className="section section--ink plan__value" aria-labelledby="plan-value-heading" aria-live="polite">
      <h2 id="plan-value-heading" className="visually-hidden">
        Due milestones and your plan
      </h2>
      {total === 0 ? (
        <p className="secondary">Nothing is due or overdue on your matters, so there is nothing to plan blocks around yet.</p>
      ) : (
        <>
          <div className="figures" style={{ ["--cols" as string]: 3 }}>
            <div className="figure">
              <p className="eyebrow">Due or overdue</p>
              <p className="figure__value">
                <Money value={cover.coveredFees + cover.uncoveredFees} compact />
              </p>
              <p className="figure__note num">
                {total} {total === 1 ? "milestone" : "milestones"}
              </p>
            </div>
            <div className="figure">
              <p className="eyebrow">Has a block</p>
              <p className="figure__value is-positive">
                <Money value={cover.coveredFees} compact />
              </p>
              <p className="figure__note num">
                {cover.covered.length} {cover.covered.length === 1 ? "milestone" : "milestones"}
              </p>
            </div>
            <div className="figure">
              <p className="eyebrow">No block yet</p>
              <p className={cover.uncovered.length ? "figure__value is-negative" : "figure__value"}>
                <Money value={cover.uncoveredFees} compact />
              </p>
              <p className="figure__note num">
                {cover.uncovered.length} {cover.uncovered.length === 1 ? "milestone" : "milestones"}
              </p>
            </div>
          </div>
          <div className="milestone">
            <p className="finance__headline">
              {cover.uncovered.length === 0
                ? "Every milestone due has a block."
                : `${cover.uncovered.length === 1 ? "One milestone has" : `${cover.uncovered.length} milestones have`} no block yet. Give them one before you save.`}
            </p>
            {cover.uncovered.length ? (
              <ul className="coverage">
                {cover.uncovered.map((i) => (
                  <li key={i.id}>
                    <span className="mono">{i.matter_no}</span>
                    <span className="coverage__what">{i.description}</span>
                    <span className="coverage__due">{dueLabel(i.due_date, today)}</span>
                    <span className="num">{i.fee_amount > 0 ? <Money value={i.fee_amount} flat /> : <span className="muted">No fee</span>}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="footnote">A fee is earned when its milestone is completed, and that takes a block on the matter.</p>
          </div>
        </>
      )}
    </section>
  );
}
