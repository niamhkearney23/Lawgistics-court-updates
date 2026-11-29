import type { Profile } from "./auth";
import { buildWeek, countStates, type BlockRow, type Cell, type Counts } from "./blocks.ts";
import { BLOCKS_PER_WEEK, computeMoney, settingsForWeek, type Money, type Settings } from "./money.ts";

export type LawyerSummary = {
  lawyer: Profile;
  cells: Cell[];
  counts: Counts;
  settings: Settings | null;
  money: Money | null;
  /** Blocks whose check-in has opened (confirmed or not). */
  elapsed: number;
};

export function summariseLawyer(
  lawyer: Profile,
  monday: string,
  blocks: BlockRow[],
  settingsRows: Settings[],
  today: string,
  nowMinutes: number,
): LawyerSummary {
  const cells = buildWeek(monday, blocks.filter((b) => b.lawyer_id === lawyer.id), today, nowMinutes);
  const counts = countStates(cells);
  const settings = settingsForWeek(settingsRows.filter((s) => s.lawyer_id === lawyer.id), monday);
  const money = settings ? computeMoney(counts.confirmed, settings) : null;
  const elapsed = cells.filter((c) => c.due || c.state === "confirmed" || c.state === "late").length;
  return { lawyer, cells, counts, settings, money, elapsed };
}

export type FirmTotals = {
  /** Sum of confirmed blocks x block value. An estimate, not invoiced revenue. */
  estimatedRevenue: number;
  /** Sum of weekly costs. */
  costs: number;
  /** estimatedRevenue - costs. Negative until the firm as a whole passes break-even. */
  profit: number;
  /** Sum of 10 x block value: estimated revenue if every block were confirmed. */
  fullWeekRevenue: number;
  /** Sum of each lawyer's full-week profit target: (10 x block value) - weekly cost. */
  fullWeekProfit: number;
  confirmed: number;
  late: number;
  missed: number;
  elapsed: number;
  capacity: number;
  pastBreakEven: number;
  withSettings: number;
};

export function firmTotals(rows: LawyerSummary[]): FirmTotals {
  const t: FirmTotals = {
    estimatedRevenue: 0, costs: 0, profit: 0, fullWeekRevenue: 0, fullWeekProfit: 0, confirmed: 0, late: 0, missed: 0,
    elapsed: 0, capacity: rows.length * BLOCKS_PER_WEEK, pastBreakEven: 0, withSettings: 0,
  };
  for (const r of rows) {
    t.confirmed += r.counts.confirmed;
    t.late += r.counts.late;
    t.missed += r.counts.missed;
    t.elapsed += r.elapsed;
    if (r.money) {
      t.withSettings += 1;
      t.estimatedRevenue += r.money.billed;
      t.costs += r.money.cost;
      t.fullWeekRevenue += r.money.fullWeekRevenue;
      t.fullWeekProfit += r.money.fullWeekTarget;
      if (r.money.breakEvenPercent >= 100) t.pastBreakEven += 1;
    }
  }
  t.profit = t.estimatedRevenue - t.costs;
  return t;
}
