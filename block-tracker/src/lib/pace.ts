import type { Cell } from "./blocks.ts";
import { formatWeekday } from "./dates.ts";

/** Position (1-based) of the block at which the running count reaches `needed`, or null if it never does. */
export function finishPoint(counted: boolean[], needed: number): number | null {
  if (needed <= 0) return null;
  let n = 0;
  for (let i = 0; i < counted.length; i += 1) {
    if (counted[i]) {
      n += 1;
      if (n === needed) return i + 1;
    }
  }
  return null;
}

export const slotLabel = (c: { date: string; slot: string }) => `${formatWeekday(c.date)} ${c.slot}`;

export type FinishAt = { index: number; label: string; /** Blocks left in the week after this one. */ freed: number };

export type Pace = {
  /** Blocks it takes to reach the target. */
  needed: number;
  /** Where the target was actually reached, from confirmed blocks only. */
  reached: FinishAt | null;
  /** Where it would be reached if every planned block is confirmed. */
  projected: FinishAt | null;
  /** Blocks still to plan before a finish point can be shown. */
  missing: number;
};

/**
 * How early in the week the target is hit. The week's blocks are in order,
 * Monday AM first. Reaching the target on block 4 of 10 frees up the 6 after it.
 * Missed blocks never count; planned blocks count only in the projection.
 */
export function targetPace(cells: Cell[], needed: number | null): Pace | null {
  if (needed === null || needed <= 0 || needed > cells.length) return null;
  const done = cells.map((c) => c.state === "confirmed" || c.state === "late");
  const lined = cells.map((c, i) => done[i] || c.state === "planned");
  const at = (index: number | null): FinishAt | null =>
    index === null ? null : { index, label: slotLabel(cells[index - 1]), freed: cells.length - index };
  return {
    needed,
    reached: at(finishPoint(done, needed)),
    projected: at(finishPoint(lined, needed)),
    missing: Math.max(needed - lined.filter(Boolean).length, 0),
  };
}
