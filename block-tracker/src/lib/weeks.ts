import { addDays, currentMonday, formatWeekRange, latestMonday } from "./dates.ts";

const HISTORY_WEEKS = 26;

/** Options for the week picker: next week, this week and recent history. */
export function weekOptions(selected: string) {
  const thisMonday = currentMonday();
  const latest = latestMonday();
  const options: { monday: string; label: string }[] = [];
  for (let i = -1; i < HISTORY_WEEKS; i += 1) {
    const monday = addDays(thisMonday, -7 * i);
    const prefix = monday === thisMonday ? "This week: " : monday === latest ? "Next week: " : "";
    options.push({ monday, label: `${prefix}${formatWeekRange(monday)}` });
  }
  if (!options.some((o) => o.monday === selected)) {
    options.push({ monday: selected, label: formatWeekRange(selected) });
    options.sort((a, b) => (a.monday < b.monday ? 1 : -1));
  }
  return {
    options,
    prev: addDays(selected, -7),
    next: selected < latest ? addDays(selected, 7) : null,
    thisMonday,
  };
}
