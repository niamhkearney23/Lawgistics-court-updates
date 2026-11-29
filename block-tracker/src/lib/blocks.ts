import { CHECK_IN_OPENS, SLOTS, type Slot, weekDates } from "./dates.ts";

export type BlockRow = {
  id: string;
  lawyer_id: string;
  block_date: string;
  slot: Slot;
  week_start: string;
  planned_matter: string | null;
  confirmed_matter: string | null;
  confirmed_at: string | null;
  is_late: boolean;
};

/**
 * confirmed: confirmed on the day.
 * late: confirmed after the end of the block's day.
 * missed: not confirmed and the day has ended.
 * planned: has a planned matter, day not over.
 * empty: nothing planned yet, day not over.
 */
export type BlockState = "confirmed" | "late" | "missed" | "planned" | "empty";

export const STATE_LABEL: Record<BlockState, string> = {
  confirmed: "Confirmed",
  late: "Confirmed late",
  missed: "Missed",
  planned: "Planned",
  empty: "Not planned",
};

export type Cell = {
  date: string;
  slot: Slot;
  row: BlockRow | null;
  state: BlockState;
  /** The matter to display: confirmed if there is one, otherwise planned. */
  matter: string | null;
  isToday: boolean;
  /** Check-in is open and the block is still unconfirmed. */
  due: boolean;
  /** The lawyer may still edit the plan for this block. */
  planEditable: boolean;
};

export function cellKey(date: string, slot: Slot): string {
  return `${date}_${slot}`;
}

export function buildWeek(monday: string, rows: BlockRow[], today: string, nowMinutes: number): Cell[] {
  const byKey = new Map(rows.map((r) => [cellKey(r.block_date, r.slot), r]));
  const cells: Cell[] = [];
  for (const date of weekDates(monday)) {
    for (const slot of SLOTS) {
      const row = byKey.get(cellKey(date, slot)) ?? null;
      const confirmed = Boolean(row?.confirmed_at);
      const past = date < today;
      const isToday = date === today;
      let state: BlockState;
      if (confirmed) state = row!.is_late ? "late" : "confirmed";
      else if (past) state = "missed";
      else state = row?.planned_matter ? "planned" : "empty";
      const open = past || (isToday && nowMinutes >= CHECK_IN_OPENS[slot]);
      cells.push({
        date,
        slot,
        row,
        state,
        matter: row?.confirmed_matter ?? row?.planned_matter ?? null,
        isToday,
        due: !confirmed && open,
        planEditable: !confirmed && !past,
      });
    }
  }
  return cells;
}

export type Counts = { confirmed: number; late: number; missed: number };

/** confirmed includes late confirmations: both are billed. */
export function countStates(cells: Cell[]): Counts {
  let confirmed = 0;
  let late = 0;
  let missed = 0;
  for (const c of cells) {
    if (c.state === "confirmed") confirmed += 1;
    else if (c.state === "late") {
      confirmed += 1;
      late += 1;
    } else if (c.state === "missed") missed += 1;
  }
  return { confirmed, late, missed };
}
