import { config } from './config.js';

const tz = config.timezone;
const f = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...opts });
const long = f({ day: 'numeric', month: 'long', year: 'numeric' });
const dayMonth = f({ day: 'numeric', month: 'short' });
const weekday = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dateTime = f({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const time = f({ hour: 'numeric', minute: '2-digit', hour12: true });

function toDate(v) {
  if (!v) return null;
  // Plain dates (YYYY-MM-DD) are calendar dates, not instants: anchor at noon UTC so no timezone can shift the day.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
const fmt = (formatter) => (v) => {
  const d = toDate(v);
  return d ? formatter.format(d) : '';
};

export const fmtDate = fmt(long);
export const fmtDayMonth = fmt(dayMonth);
export const fmtWeekday = fmt(weekday);
export const fmtDateTime = fmt(dateTime);
export const fmtTime = fmt(time);
export const fmtYear = (v) => (toDate(v) ? String(toDate(v).getUTCFullYear()) : '');

export function rm(cents) {
  if (cents === null || cents === undefined) return '';
  const n = Number(cents) / 100;
  return `RM${n.toLocaleString('en-MY', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** Value for <input type="datetime-local"> in Malaysia time (UTC+8, no daylight saving). */
export function toLocalInput(iso) {
  const d = toDate(iso);
  if (!d) return '';
  return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 16);
}
/** Interpret a datetime-local value as Malaysia time. */
export function fromLocalInput(v) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v || '')) return '';
  const d = new Date(`${v.slice(0, 16)}:00+08:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}
