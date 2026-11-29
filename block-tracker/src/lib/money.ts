export const BLOCKS_PER_WEEK = 10;

export type Settings = {
  lawyer_id: string;
  effective_from: string;
  /** Kept for reference. Revenue now comes from fee agreements, not from blocks. */
  block_value: number;
  /** What a lawyer costs the firm each week. */
  weekly_cost: number;
  share_percent: number | null;
  /** The fees a lawyer aims to earn in a week, set by admin. */
  weekly_target: number;
};

/** The settings row in force for a week: latest effective_from on or before its Monday. */
export function settingsForWeek<T extends { effective_from: string }>(rows: T[], monday: string): T | null {
  let best: T | null = null;
  for (const row of rows) {
    if (row.effective_from <= monday && (!best || row.effective_from > best.effective_from)) best = row;
  }
  return best;
}

const rm = new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rmWhole = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 0 });

export function formatRM(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}RM ${rm.format(Math.abs(amount))}`;
}

/** Whole ringgit, for axis labels and captions: "RM 5,000". */
export function formatRMShort(amount: number): string {
  return `${amount < 0 ? "-" : ""}RM ${rmWhole.format(Math.abs(Math.round(amount)))}`;
}

export function formatPercent(value: number): string {
  return `${Math.floor(value)}%`;
}

/** A lawyer's share of what they earned beyond their cost, or null when no share is set. */
export function shareOf(earned: number, cost: number, sharePercent: number | null): number | null {
  if (sharePercent === null) return null;
  return (Math.max(earned - cost, 0) * sharePercent) / 100;
}
