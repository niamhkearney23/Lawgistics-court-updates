import type { Cell } from "./blocks.ts";
import { CHECK_IN_OPENS, formatClock, formatDayMonth, formatWeekdayLong, isoWeekday } from "./dates.ts";

export type DueBlock = { date: string; slot: "AM" | "PM"; planned: string | null; dayLabel: string };

const toDue = (c: Cell): DueBlock => ({
  date: c.date,
  slot: c.slot,
  planned: c.row?.planned_matter ?? null,
  dayLabel: c.isToday ? "Today" : `${formatWeekdayLong(c.date)} ${formatDayMonth(c.date)}`,
});

/** Splits waiting check-ins into the one to act on now, the rest of today, and overdue ones. */
export function checkInQueue(cells: Cell[], today: string, nowMinutes: number) {
  const dueToday = cells.filter((c) => c.due && c.isToday).map(toDue);
  const overdue = cells.filter((c) => c.due && !c.isToday).map(toDue);
  const todays = cells.filter((c) => c.isToday);

  let idle: { title: string; detail: string; tone: "done" | "waiting" };
  if (isoWeekday(today) > 5 || todays.length === 0) {
    idle = overdue.length
      ? { title: "No check-in due today", detail: "You still have overdue blocks below.", tone: "waiting" }
      : { title: "You're up to date", detail: "Nothing is waiting for a check-in.", tone: "done" };
  } else {
    const next = todays.find((c) => c.state !== "confirmed" && c.state !== "late" && nowMinutes < CHECK_IN_OPENS[c.slot]);
    idle = next
      ? { title: "Nothing to confirm right now", detail: `${next.slot} check-in opens at ${formatClock(CHECK_IN_OPENS[next.slot])}.`, tone: "waiting" }
      : { title: "Today's blocks are confirmed", detail: "Nothing else is due today.", tone: "done" };
  }
  return { current: dueToday[0] ?? null, moreToday: Math.max(dueToday.length - 1, 0), overdue, idle, total: dueToday.length + overdue.length };
}
