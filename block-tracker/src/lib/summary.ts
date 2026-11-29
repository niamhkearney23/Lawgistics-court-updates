import type { Profile } from "./auth";
import { buildWeek, countStates, type BlockRow, type Cell, type Counts } from "./blocks.ts";
import { feePace, overdueItems, weekFees, type DueItem, type FeePace, type WeekFees } from "./fees.ts";
import { BLOCKS_PER_WEEK, settingsForWeek, type Settings } from "./money.ts";

export type LawyerSummary = {
  lawyer: Profile;
  cells: Cell[];
  counts: Counts;
  settings: Settings | null;
  /** Fees earned against target. Null when no settings apply to the week. */
  fees: WeekFees | null;
  pace: FeePace | null;
  /** Blocks whose check-in has opened (confirmed or not). */
  elapsed: number;
  overdue: DueItem[];
};

export function summariseLawyer(
  lawyer: Profile,
  monday: string,
  blocks: BlockRow[],
  settingsRows: Settings[],
  items: DueItem[],
  today: string,
  nowMinutes: number,
): LawyerSummary {
  const cells = buildWeek(monday, blocks.filter((b) => b.lawyer_id === lawyer.id), today, nowMinutes);
  const counts = countStates(cells);
  const settings = settingsForWeek(settingsRows.filter((s) => s.lawyer_id === lawyer.id), monday);
  const mine = items.filter((i) => i.lawyer_id === lawyer.id);
  const fees = settings ? weekFees(mine, monday, settings.weekly_target) : null;
  const elapsed = cells.filter((c) => c.due || c.state === "confirmed" || c.state === "late").length;
  return { lawyer, cells, counts, settings, fees, pace: fees ? feePace(fees, monday, today) : null, elapsed, overdue: overdueItems(mine, today) };
}

export type FirmTotals = {
  /** Fees from milestones completed this week, across lawyers. Earned, not invoiced or collected. */
  earned: number;
  /** The sum of the lawyers' targets. */
  target: number;
  /** Still to earn: the sum of each lawyer's shortfall (a lawyer over target does not offset another). */
  remaining: number;
  /** Open milestones due this week, across lawyers. */
  dueOpenFees: number;
  confirmed: number;
  late: number;
  missed: number;
  elapsed: number;
  capacity: number;
  reached: number;
  withSettings: number;
};

export function firmTotals(rows: LawyerSummary[]): FirmTotals {
  const t: FirmTotals = {
    earned: 0, target: 0, remaining: 0, dueOpenFees: 0, confirmed: 0, late: 0, missed: 0,
    elapsed: 0, capacity: rows.length * BLOCKS_PER_WEEK, reached: 0, withSettings: 0,
  };
  for (const r of rows) {
    t.confirmed += r.counts.confirmed;
    t.late += r.counts.late;
    t.missed += r.counts.missed;
    t.elapsed += r.elapsed;
    if (r.fees) {
      t.withSettings += 1;
      t.earned += r.fees.earned;
      t.target += r.fees.target;
      t.remaining += r.fees.remaining;
      t.dueOpenFees += r.fees.dueOpenFees;
      if (r.fees.reached) t.reached += 1;
    }
  }
  return t;
}
