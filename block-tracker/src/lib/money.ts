export const BLOCKS_PER_WEEK = 10;

export type Settings = {
  lawyer_id: string;
  effective_from: string;
  block_value: number;
  weekly_cost: number;
  share_percent: number | null;
};

export type Money = {
  billed: number;
  cost: number;
  /** billed / cost, capped at 100. */
  breakEvenPercent: number;
  /** True once billed exceeds cost. */
  inProfit: boolean;
  /** billed - cost. Negative before break-even. */
  profit: number;
  /** Amount still needed to cover cost. Zero once covered. */
  remaining: number;
  /** (10 x block_value) - cost. */
  fullWeekTarget: number;
  /** profit / fullWeekTarget, 0 to 100. */
  targetPercent: number;
  /** Whole blocks needed to cover weekly cost: ceil(cost / block value). Null when block value is 0. */
  breakEvenBlocks: number | null;
  /** Additional confirmed blocks needed to reach break-even. 0 once reached. Null when it cannot be derived. */
  blocksToBreakEven: number | null;
  /** 10 x block value: estimated revenue if every block is confirmed. */
  fullWeekRevenue: number;
  /** Lawyer's share of profit, or null when share_percent is not set. */
  share: number | null;
  sharePercent: number | null;
};

export function computeMoney(confirmedBlocks: number, s: Pick<Settings, "block_value" | "weekly_cost" | "share_percent">): Money {
  const blockValue = Number(s.block_value);
  const cost = Number(s.weekly_cost);
  const billed = confirmedBlocks * blockValue;
  const profit = billed - cost;
  const inProfit = billed > cost;
  const fullWeekTarget = BLOCKS_PER_WEEK * blockValue - cost;
  const breakEvenPercent = cost <= 0 ? 100 : Math.min(100, (billed / cost) * 100);
  const targetPercent =
    inProfit && fullWeekTarget > 0 ? Math.min(100, (profit / fullWeekTarget) * 100) : 0;
  const sharePercent = s.share_percent === null || s.share_percent === undefined ? null : Number(s.share_percent);
  const share = sharePercent === null ? null : (Math.max(profit, 0) * sharePercent) / 100;
  const breakEvenBlocks = blockValue > 0 ? Math.ceil(cost / blockValue) : null;
  const blocksToBreakEven = breakEvenBlocks === null ? null : Math.max(breakEvenBlocks - confirmedBlocks, 0);
  return {
    breakEvenBlocks,
    blocksToBreakEven,
    fullWeekRevenue: BLOCKS_PER_WEEK * blockValue,
    billed,
    cost,
    breakEvenPercent,
    inProfit,
    profit,
    remaining: Math.max(cost - billed, 0),
    fullWeekTarget,
    targetPercent,
    share,
    sharePercent,
  };
}

/** The settings row in force for a week: latest effective_from on or before its Monday. */
export function settingsForWeek<T extends { effective_from: string }>(rows: T[], monday: string): T | null {
  let best: T | null = null;
  for (const row of rows) {
    if (row.effective_from <= monday && (!best || row.effective_from > best.effective_from)) best = row;
  }
  return best;
}

const rm = new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatRM(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}RM\u00a0${rm.format(Math.abs(amount))}`;
}

export function formatPercent(value: number): string {
  return `${Math.floor(value)}%`;
}

const rmWhole = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 0 });

/** Whole ringgit, for axis labels and captions: "RM 5,000". */
export function formatRMShort(amount: number): string {
  return `${amount < 0 ? "-" : ""}RM\u00a0${rmWhole.format(Math.abs(Math.round(amount)))}`;
}

export type PlanProjection = {
  /** Blocks done plus blocks planned. */
  total: number;
  money: Money;
  /** Planned revenue covers the week's costs. */
  reached: boolean;
  /** Additional planned blocks needed to reach break-even. 0 once reached. */
  blocksToGo: number;
  /** Break-even is still possible if every open block were filled and confirmed. */
  breakEvenReachable: boolean;
  /** What the open blocks are worth if filled: open x block value. */
  openValue: number;
};

/**
 * What a weekly plan is worth if every planned block is confirmed.
 * done: blocks already confirmed. planned: upcoming blocks with a matter.
 * open: upcoming blocks still empty. Missed blocks are gone and count for nothing.
 * A projection, never billing.
 */
export function planProjection(
  done: number,
  planned: number,
  open: number,
  s: Pick<Settings, "block_value" | "weekly_cost" | "share_percent">,
): PlanProjection {
  const total = done + planned;
  const money = computeMoney(total, s);
  const reached = money.breakEvenPercent >= 100;
  return {
    total,
    money,
    reached,
    blocksToGo: money.blocksToBreakEven ?? 0,
    breakEvenReachable: money.breakEvenBlocks !== null && money.breakEvenBlocks <= total + open,
    openValue: open * Number(s.block_value),
  };
}
