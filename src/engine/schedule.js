/**
 * When the daily engine is due (A12). Pure: no database, no clock except the `now` it is given.
 *
 * An edition is due when its local time (Intl.DateTimeFormat in that edition's time zone) is at or after
 * ENGINE_RUN_AT, and the date of its last run is not today's local date. A tick every few minutes therefore
 * runs each edition once a day, catches up after a restart later that day, and never runs it twice.
 */
import { EDITIONS } from '../constants.js';

const formatters = new Map();
function formatter(timeZone) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The local date (YYYY-MM-DD) and time (HH:MM) of an instant in a time zone. */
export function localParts(now, timeZone) {
  const parts = Object.fromEntries(formatter(timeZone).formatToParts(now).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${hour}:${parts.minute}` };
}

/** The time zone of an edition (MY Asia/Kuala_Lumpur, AU Australia/Sydney). */
export const editionTimeZone = (edition) => EDITIONS[edition]?.timeZone ?? null;

/** Today's local date for an edition, YYYY-MM-DD, or '' for an unknown edition. */
export function localDate(now, edition) {
  const tz = editionTimeZone(edition);
  return tz ? localParts(now, tz).date : '';
}

/**
 * The editions due to run now.
 *  now: a Date; lastRuns: { MY: 'YYYY-MM-DD', ... } (the local date of each edition's last run);
 *  cfg: { editions: ['MY', 'AU'], runAt: 'HH:MM' }.
 * Returns the due editions, in the order of cfg.editions.
 */
export function dueEditions(now, lastRuns = {}, cfg = {}) {
  const runAt = String(cfg.runAt ?? '');
  if (!(now instanceof Date) || Number.isNaN(now.getTime()) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(runAt)) return [];
  const out = [];
  for (const ed of Array.isArray(cfg.editions) ? cfg.editions : []) {
    const tz = editionTimeZone(ed);
    if (!tz) continue;
    const { date, time } = localParts(now, tz);
    if (time >= runAt && String(lastRuns?.[ed] ?? '') !== date) out.push(ed);
  }
  return out;
}
