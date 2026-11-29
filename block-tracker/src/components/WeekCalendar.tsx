import Link from "next/link";
import { Check, Clock, Minus, Plus, X } from "lucide-react";
import { STATE_LABEL, cellKey, type BlockState, type Cell } from "@/lib/blocks.ts";
import { formatWeekday, formatWeekdayLong } from "@/lib/dates.ts";
import { StatusLabel } from "@/components/ui/primitives";

const ICON: Record<BlockState, React.ReactNode> = {
  confirmed: <Check size={12} strokeWidth={2.75} />,
  late: <Clock size={12} strokeWidth={2.5} />,
  missed: <X size={12} strokeWidth={2.75} />,
  planned: <Minus size={12} strokeWidth={2.5} />,
  empty: <Plus size={12} strokeWidth={2.5} />,
};

const SHORT: Record<BlockState, string> = {
  confirmed: "Confirmed",
  late: "Late",
  missed: "Missed",
  planned: "Planned",
  empty: "Open",
};

/**
 * The week's ten blocks. One structure, two layouts: a row per day on a phone
 * (large, thumb-sized cells) and a column per day from tablet width.
 * hrefFor makes cells navigable (to the plan for a lawyer, to the editor for admin).
 */
export function Planner({ cells, hrefFor }: { cells: Cell[]; hrefFor?: (cell: Cell) => string | null }) {
  const days = [0, 2, 4, 6, 8].map((i) => cells.slice(i, i + 2));

  return (
    <div className="planner cal">
      {days.map((pair) => {
        const day = pair[0];
        return (
          <div key={day.date} className={day.isToday ? "planner__day is-today" : "planner__day"} role="group" aria-label={formatWeekdayLong(day.date)}>
            <div className="planner__label" aria-current={day.isToday ? "date" : undefined}>
              <span className="planner__dow">{formatWeekday(day.date)}</span>
              <span className="planner__date">{Number(day.date.slice(8))}</span>
            </div>
            {pair.map((cell) => {
              const dueNow = cell.due && cell.isToday;
              const cls = `slot slot--${cell.state}${dueNow ? " slot--due" : ""}`;
              const inner = (
                <>
                  <span className="slot__meta">
                    <span className="slot__ampm">{cell.slot}</span>
                    <span className="slot__status">
                      {dueNow ? null : ICON[cell.state]}
                      <span>{dueNow ? "Check in" : SHORT[cell.state]}</span>
                    </span>
                  </span>
                  <span className="slot__matter">{cell.matter ?? (cell.state === "missed" ? "No matter" : "Add matter")}</span>
                  <span className="visually-hidden">{dueNow ? "Check-in due" : STATE_LABEL[cell.state]}</span>
                </>
              );
              const href = hrefFor?.(cell) ?? null;
              return href ? (
                <Link key={cellKey(cell.date, cell.slot)} href={href} className={cls}>
                  {inner}
                </Link>
              ) : (
                <div key={cellKey(cell.date, cell.slot)} className={cls}>
                  {inner}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function PlannerLegend() {
  return (
    <div className="legend" aria-hidden="true">
      <StatusLabel state="confirmed" />
      <StatusLabel state="late" />
      <StatusLabel state="missed" />
      <StatusLabel state="due" />
    </div>
  );
}
