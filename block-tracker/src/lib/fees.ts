import { addDays, formatDayMonth, formatWeekday, isoWeekday, mondayOf, weekDates } from "./dates.ts";

export type Matter = {
  id: string;
  matter_no: string;
  title: string;
  client: string | null;
  lawyer_id: string | null;
  status: "open" | "closed";
  fee_file_path: string | null;
  fee_file_name: string | null;
  imanage_ref: string | null;
};

/** One stage of a fee agreement, or a plain deadline when fee_amount is 0. */
export type Milestone = {
  id: string;
  matter_id: string;
  description: string;
  due_date: string | null;
  fee_amount: number;
  completed_on: string | null;
  /** Only for deadlines with no fee: do (keep) or delegate. Defer simply moves the date. */
  decision?: "do" | "delegate" | null;
  delegated_to?: string | null;
  original_due?: string | null;
  source: "manual" | "import";
};

export type DueItem = Milestone & { matter_no: string; title: string; lawyer_id: string | null };

/** Matter numbers are compared ignoring case and spaces, as the database does. */
export const normaliseMatterNo = (s: string) => s.trim().replace(/\s+/g, "").toUpperCase();

export function withMatters(milestones: Milestone[], matters: Matter[]): DueItem[] {
  const byId = new Map(matters.map((m) => [m.id, m]));
  const out: DueItem[] = [];
  for (const ms of milestones) {
    const m = byId.get(ms.matter_id);
    if (m) out.push({ ...ms, matter_no: m.matter_no, title: m.title, lawyer_id: m.lawyer_id });
  }
  return out;
}

const byDate = (a: string | null, b: string | null) => (a ?? "9999-12-31").localeCompare(b ?? "9999-12-31");

export type WeekFees = {
  target: number;
  /** Fees from milestones completed this week. Earned under the fee agreement: not invoiced, not collected. */
  earned: number;
  completed: DueItem[];
  /** Not yet completed and due this week, earliest first. */
  dueOpen: DueItem[];
  dueOpenFees: number;
  remaining: number;
  over: number;
  percent: number;
  reached: boolean;
  /** Earned plus everything still due this week. */
  potential: number;
  /** How far short of the target even that would fall. */
  gap: number;
};

/** The week's figure: milestones completed in the week against the lawyer's target. */
export function weekFees(items: DueItem[], monday: string, target: number): WeekFees {
  const completed = items
    .filter((i) => i.completed_on && mondayOf(i.completed_on) === monday)
    .sort((a, b) => byDate(a.completed_on, b.completed_on) || a.matter_no.localeCompare(b.matter_no));
  const dueOpen = items
    .filter((i) => !i.completed_on && i.decision !== "delegate" && i.due_date && mondayOf(i.due_date) === monday)
    .sort((a, b) => byDate(a.due_date, b.due_date) || a.matter_no.localeCompare(b.matter_no));
  const earned = completed.reduce((n, i) => n + Number(i.fee_amount), 0);
  const dueOpenFees = dueOpen.reduce((n, i) => n + Number(i.fee_amount), 0);
  const potential = earned + dueOpenFees;
  return {
    target,
    earned,
    completed,
    dueOpen,
    dueOpenFees,
    remaining: Math.max(target - earned, 0),
    over: Math.max(earned - target, 0),
    // Rounded to two places so floating point never turns 29% into 28.999...%.
    percent: target <= 0 ? 100 : Math.min(100, Math.round((earned / target) * 10000) / 100),
    reached: target > 0 && earned >= target,
    potential,
    gap: Math.max(target - potential, 0),
  };
}

/** Not completed and due before today, wherever in the calendar they fall. */
export function overdueItems(items: DueItem[], today: string): DueItem[] {
  return items
    .filter((i) => !i.completed_on && i.decision !== "delegate" && i.due_date && i.due_date < today)
    .sort((a, b) => byDate(a.due_date, b.due_date) || a.matter_no.localeCompare(b.matter_no));
}

export type FinishDay = { date: string; label: string; /** Blocks on the days after it, Monday to Friday. */ freed: number };

export type FeePace = {
  /** The day the target was actually reached, from completed milestones. */
  reachedOn: FinishDay | null;
  /** The day it would be reached if everything still due is completed when due (or today if overdue). */
  projectedOn: FinishDay | null;
};

const finishDay = (date: string, monday: string): FinishDay => {
  const days = weekDates(monday);
  const later = days.filter((d) => d > date).length;
  return { date, label: isoWeekday(date) > 5 ? "the weekend" : formatWeekday(date), freed: later * 2 };
};

/**
 * Reaching the target early frees up the days after it: target reached on
 * Tuesday leaves Wednesday to Friday, six blocks. Day-level, because a
 * milestone is completed on a date, not in a block.
 */
export function feePace(w: WeekFees, monday: string, today: string): FeePace {
  if (w.target <= 0) return { reachedOn: null, projectedOn: null };
  let running = 0;
  let reachedOn: FinishDay | null = null;
  for (const i of w.completed) {
    running += Number(i.fee_amount);
    if (running >= w.target && !reachedOn) reachedOn = finishDay(i.completed_on!, monday);
  }
  if (reachedOn) return { reachedOn, projectedOn: null };

  // An overdue item can only be completed from today on.
  const effective = (i: DueItem) => (i.due_date! < today ? today : i.due_date!);
  const upcoming = [...w.dueOpen].sort((a, b) => effective(a).localeCompare(effective(b)));
  running = w.earned;
  let projectedOn: FinishDay | null = null;
  for (const i of upcoming) {
    running += Number(i.fee_amount);
    if (running >= w.target && !projectedOn) projectedOn = finishDay(effective(i), monday);
  }
  return { reachedOn: null, projectedOn };
}

export type PlanCoverage = {
  /** Open milestones due this week whose matter has a block planned or done this week. */
  covered: DueItem[];
  /** Open milestones due this week whose matter has no block at all. */
  uncovered: DueItem[];
  coveredFees: number;
  uncoveredFees: number;
};

/** Which of this week's due milestones the plan gives time to. matterNos are the matter numbers in the week's blocks. */
export function planCoverage(dueOpen: DueItem[], matterNos: string[]): PlanCoverage {
  const planned = new Set(matterNos.map(normaliseMatterNo).filter(Boolean));
  const covered = dueOpen.filter((i) => planned.has(normaliseMatterNo(i.matter_no)));
  const uncovered = dueOpen.filter((i) => !planned.has(normaliseMatterNo(i.matter_no)));
  const sum = (xs: DueItem[]) => xs.reduce((n, i) => n + Number(i.fee_amount), 0);
  return { covered, uncovered, coveredFees: sum(covered), uncoveredFees: sum(uncovered) };
}

/** First day of the week after this one, for "due next week" lists. */
export const nextMonday = (monday: string) => addDays(monday, 7);

/** "Today", "Tomorrow", "Thu 3 Dec", or "Overdue, Tue 1 Dec". */
export function dueLabel(due: string | null, today: string): string {
  if (!due) return "No date";
  if (due === today) return "Today";
  if (due === addDays(today, 1)) return "Tomorrow";
  const day = `${formatWeekday(due)} ${formatDayMonth(due)}`;
  return due < today ? `Overdue, ${day}` : day;
}

export type Triage = {
  /** Deadlines with a fee, plus no-fee deadlines the lawyer chose to do. Overdue first. */
  earns: DueItem[];
  /** Deadlines with no fee and no decision yet: defer or delegate, or choose to do. */
  decide: DueItem[];
  /** Fees waiting with no deadline, biggest first: what could be pulled forward to close a gap. */
  pullForward: DueItem[];
  pullForwardFees: number;
};

/** Sorts what is due (and overdue) into the three kinds of work. */
export function triage(items: DueItem[], monday: string, today: string): Triage {
  const due = items.filter(
    (i) => !i.completed_on && i.decision !== "delegate" && i.due_date && (i.due_date < today || mondayOf(i.due_date) === monday),
  );
  const sorted = [...due].sort((a, b) => byDate(a.due_date, b.due_date) || a.matter_no.localeCompare(b.matter_no));
  const earns = sorted.filter((i) => i.fee_amount > 0 || i.decision === "do");
  const decide = sorted.filter((i) => i.fee_amount <= 0 && !i.decision);
  const pullForward = items
    .filter((i) => !i.completed_on && !i.due_date && i.fee_amount > 0)
    .sort((a, b) => b.fee_amount - a.fee_amount || a.matter_no.localeCompare(b.matter_no));
  return { earns, decide, pullForward, pullForwardFees: pullForward.reduce((n, i) => n + Number(i.fee_amount), 0) };
}
