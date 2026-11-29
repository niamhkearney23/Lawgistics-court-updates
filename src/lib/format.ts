/** Dates are stored in UTC and shown in Malaysian time, which is where the people using this are. */

const ZONE = "Asia/Kuala_Lumpur";

const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, day: "numeric", month: "short", year: "numeric" });
const dayTimeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const isoDayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** "2026-12-04" for today in Kuala Lumpur. */
export function todayInMalaysia(now: Date = new Date()): string {
  return isoDayFormat.format(now);
}

/** "4 Dec 2026" from a timestamp. */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "–";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "–" : dayFormat.format(date);
}

/** "4 Dec 2026, 14:05" from a timestamp. */
export function formatDayTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "–" : dayTimeFormat.format(date);
}

/** "4 Dec 2026" from a plain calendar date ("2026-12-04"), with no time-zone shifting. */
export function formatCalendarDay(day: string | null | undefined): string {
  if (!day) return "–";
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? "–" : new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(date);
}

/** Whole days from `from` to `to` (both "YYYY-MM-DD"); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}
