import Link from "next/link";
import { Check, Circle, Clock, Plus, X } from "lucide-react";
import { STATE_LABEL, cellKey, type BlockState, type Cell } from "@/lib/blocks.ts";
import { formatWeekday, formatWeekdayLong } from "@/lib/dates.ts";
import { StatusLabel } from "@/components/ui/primitives";

const ICON: Record<BlockState, React.ReactNode> = {
  confirmed: <Check size={12} strokeWidth={2.75} />,
  late: <Clock size={12} strokeWidth={2.5} />,
  missed: <X size={12} strokeWidth={2.75} />,
  planned: <Circle size={10} strokeWidth={2.5} />,
  empty: <Plus size={12} strokeWidth={2.25} />,
};

/**
 * Five days by two blocks. Each cell shows the matter number with a discreet
 * status glyph; the label text appears from tablet width upwards.
 * hrefFor makes cells navigable (to the plan for a lawyer, to the editor for admin).
 */
export function WeekCalendar({ cells, hrefFor }: { cells: Cell[]; hrefFor?: (cell: Cell) => string | null }) {
  const days = [0, 2, 4, 6, 8].map((i) => cells[i]);
  const rows = [cells.filter((c) => c.slot === "AM"), cells.filter((c) => c.slot === "PM")];

  return (
    <div className="cal" role="table" aria-label="Blocks this week">
      <div role="row" style={{ display: "contents" }}>
        <span role="columnheader" />
        {days.map((d) => (
          <div key={d.date} role="columnheader" className={d.isToday ? "cal__day cal__day--today" : "cal__day"} aria-current={d.isToday ? "date" : undefined}>
            <span aria-hidden="true">{formatWeekday(d.date)}</span>
            <span className="visually-hidden">{formatWeekdayLong(d.date)}</span>
            <span className="cal__date">{Number(d.date.slice(8))}</span>
          </div>
        ))}
      </div>
      {rows.map((row) => (
        <div key={row[0].slot} role="row" style={{ display: "contents" }}>
          <span role="rowheader" className="cal__slotlabel">
            {row[0].slot}
          </span>
          {row.map((cell) => {
            const cls = `slot slot--${cell.state}${cell.due && cell.isToday ? " slot--due" : ""}`;
            const label = cell.due && cell.isToday ? "Check-in due" : STATE_LABEL[cell.state];
            const inner = (
              <>
                <span className="slot__status">
                  {ICON[cell.state]}
                  <span>{cell.due && cell.isToday ? "Due" : cell.state === "late" ? "Late" : STATE_LABEL[cell.state]}</span>
                </span>
                <span className="slot__matter">{cell.matter ?? (cell.state === "missed" ? "No matter" : "Add")}</span>
                <span className="visually-hidden">{label}</span>
              </>
            );
            const href = hrefFor?.(cell) ?? null;
            return href ? (
              <Link key={cellKey(cell.date, cell.slot)} role="cell" href={href} className={cls}>
                {inner}
              </Link>
            ) : (
              <div key={cellKey(cell.date, cell.slot)} role="cell" className={cls}>
                {inner}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function CalendarLegend() {
  return (
    <div className="legend" aria-hidden="true">
      <StatusLabel state="confirmed" />
      <StatusLabel state="late" />
      <StatusLabel state="missed" />
      <StatusLabel state="planned" />
    </div>
  );
}
