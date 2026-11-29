import { STATE_LABEL, type Cell } from "@/lib/blocks.ts";
import { formatDayMonth, formatWeekday, formatWeekdayLong } from "@/lib/dates.ts";

/** The week as five days of two blocks. Rows on a phone, columns on wider screens. */
export function BlockStrip({ cells }: { cells: Cell[] }) {
  const days: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 2) days.push(cells.slice(i, i + 2));

  return (
    <div className="strip">
      {days.map((pair) => {
        const date = pair[0].date;
        const today = pair[0].isToday;
        return (
          <div key={date} className={today ? "day day--today" : "day"} aria-current={today ? "date" : undefined}>
            <div className="day__label">
              <span className="day__name">
                <span aria-hidden="true">{formatWeekday(date)}</span>
                <span className="visually-hidden">{formatWeekdayLong(date)}</span>
              </span>
              <span className="day__date">{formatDayMonth(date)}</span>
              {today ? <span className="day__today">Today</span> : null}
            </div>
            {pair.map((cell) => (
              <div key={cell.slot} className={`cell cell--${cell.state}`}>
                <span className="cell__slot">{cell.slot}</span>
                <span className="cell__matter">{cell.matter ?? "No matter"}</span>
                <span className="cell__state">{STATE_LABEL[cell.state]}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function MiniStrip({ cells }: { cells: Cell[] }) {
  const summary = cells
    .map((c) => `${formatWeekday(c.date)} ${c.slot} ${STATE_LABEL[c.state].toLowerCase()}`)
    .join(", ");
  return (
    <div className="ministrip" role="img" aria-label={`Blocks: ${summary}`}>
      {cells.map((c) => (
        <span
          key={`${c.date}${c.slot}`}
          className={`ministrip__cell ministrip__cell--${c.state}`}
          title={`${formatWeekday(c.date)} ${c.slot}: ${STATE_LABEL[c.state]}${c.matter ? `, ${c.matter}` : ""}`}
        />
      ))}
    </div>
  );
}

export function StripLegend() {
  const items = ["confirmed", "late", "missed", "planned", "empty"] as const;
  return (
    <div className="legend" aria-hidden="true">
      {items.map((s) => (
        <span key={s} className="legend__item">
          <span className={`ministrip__cell ministrip__cell--${s}`} />
          {STATE_LABEL[s]}
        </span>
      ))}
    </div>
  );
}
