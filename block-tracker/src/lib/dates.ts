// All calendar logic is done on ISO date strings (YYYY-MM-DD) in Asia/Kuala_Lumpur.

export const TIME_ZONE = "Asia/Kuala_Lumpur";

/** Minutes after midnight (Kuala Lumpur) at which each check-in opens. */
export const CHECK_IN_OPENS = { AM: 12 * 60, PM: 17 * 60 } as const;

export type Slot = "AM" | "PM";
export const SLOTS: Slot[] = ["AM", "PM"];

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function toUTC(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function fromUTC(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isIsoDate(value: string): boolean {
  return ISO.test(value) && !Number.isNaN(toUTC(value).getTime()) && fromUTC(toUTC(value)) === value;
}

/** Today's date in Kuala Lumpur. */
export function klToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Minutes after midnight in Kuala Lumpur. */
export function klMinutes(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

export function addDays(iso: string, days: number): string {
  const d = toUTC(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUTC(d);
}

/** 1 = Monday ... 7 = Sunday. */
export function isoWeekday(iso: string): number {
  const day = toUTC(iso).getUTCDay();
  return day === 0 ? 7 : day;
}

/** The Monday of the week containing the date. Weekends belong to the week just ended. */
export function mondayOf(iso: string): string {
  return addDays(iso, 1 - isoWeekday(iso));
}

export function isMonday(iso: string): boolean {
  return isIsoDate(iso) && isoWeekday(iso) === 1;
}

/** Monday to Friday of the given week. */
export function weekDates(monday: string): string[] {
  return [0, 1, 2, 3, 4].map((n) => addDays(monday, n));
}

export function currentMonday(now: Date = new Date()): string {
  return mondayOf(klToday(now));
}

const dayName = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const dayNameLong = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayMonthYear = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export const formatWeekday = (iso: string) => dayName.format(toUTC(iso));
export const formatWeekdayLong = (iso: string) => dayNameLong.format(toUTC(iso));
export const formatDayMonth = (iso: string) => dayMonth.format(toUTC(iso));
export const formatFullDate = (iso: string) => dayMonthYear.format(toUTC(iso));

/** "30 Nov to 4 Dec 2026" */
export function formatWeekRange(monday: string): string {
  return `${formatDayMonth(monday)} to ${formatFullDate(addDays(monday, 4))}`;
}

/** Resolve a route parameter to a valid Monday, or null if it is not one. */
export function parseMonday(param: string): string | null {
  return isMonday(param) ? param : null;
}

/** The latest week a user may open: next week, so the plan can be set ahead. */
export function latestMonday(now: Date = new Date()): string {
  return addDays(currentMonday(now), 7);
}

/** "30 Nov \u2013 4 Dec" */
export function formatWeekShort(monday: string): string {
  return `${formatDayMonth(monday)} \u2013 ${formatDayMonth(addDays(monday, 4))}`;
}

const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
/** "Wednesday, 2 December" */
export const formatLongDate = (iso: string) => longDate.format(new Date(`${iso}T00:00:00Z`)).replace(/^(\w+) /, "$1, ");

export function greeting(minutes: number): string {
  if (minutes < 12 * 60) return "Good morning";
  if (minutes < 18 * 60) return "Good afternoon";
  return "Good evening";
}

export const formatClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** ISO 8601 week number of the week starting on this Monday. */
export function isoWeekNumber(monday: string): number {
  const d = new Date(`${monday}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3); // Thursday decides the year
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const jan4Monday = new Date(jan4);
  jan4Monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7));
  return 1 + Math.round((d.getTime() - 3 * 86400000 - jan4Monday.getTime()) / (7 * 86400000));
}

const monthDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
/** "30 November" */
export const formatDayMonthLong = (iso: string) => monthDay.format(new Date(`${iso}T00:00:00Z`));
