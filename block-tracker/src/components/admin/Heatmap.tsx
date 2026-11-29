import Link from "next/link";
import { Check, Clock, X } from "lucide-react";
import { STATE_LABEL, cellKey, type Cell } from "@/lib/blocks.ts";
import { formatWeekday, weekDates } from "@/lib/dates.ts";
import { BLOCKS_PER_WEEK } from "@/lib/money.ts";
import type { LawyerSummary } from "@/lib/summary.ts";
import { StatusLabel } from "@/components/ui/primitives";

function glyph(cell: Cell) {
  if (cell.state === "confirmed") return <Check size={12} strokeWidth={3} />;
  if (cell.state === "late") return <Clock size={12} strokeWidth={2.75} />;
  if (cell.state === "missed") return <X size={12} strokeWidth={3} />;
  if (cell.due) return <span style={{ width: 6, height: 6, borderRadius: 99, background: "currentColor" }} />;
  return null;
}

/** Lawyers as rows, the week's ten blocks as columns. Each cell opens that block in the lawyer's week. */
export function Heatmap({ rows, monday, today }: { rows: LawyerSummary[]; monday: string; today: string }) {
  const dates = weekDates(monday);
  return (
    <div className="stack">
      <div>
      <table className="heat">
        <thead>
          <tr>
            <th className="heat__name" />
            {dates.map((d) => (
              <th key={d} colSpan={2} scope="colgroup" className={d === today ? "is-today" : undefined}>
                <span className="eyebrow">{formatWeekday(d)}</span>
              </th>
            ))}
            <th className="heat__total">
              <span className="visually-hidden">Confirmed</span>
            </th>
          </tr>
          <tr aria-hidden="true" className="heat__slots">
            <th />
            {dates.flatMap((d) => [
              <th key={`${d}a`} className="heat__slot">AM</th>,
              <th key={`${d}p`} className="heat__slot">PM</th>,
            ])}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.lawyer.id}>
              <th scope="row" className="heat__name">
                <Link href={`/admin/lawyers/${r.lawyer.id}/${monday}`}>{r.lawyer.display_name}</Link>
              </th>
              {r.cells.map((cell, i) => {
                const state = cell.due && cell.isToday ? "due" : cell.state;
                const label = cell.due && cell.isToday ? "Check-in due" : STATE_LABEL[cell.state];
                const tip = `${formatWeekday(cell.date)} ${cell.slot} · ${cell.matter ?? "No matter"} · ${label}`;
                return (
                  <td key={cellKey(cell.date, cell.slot)} className={i > 0 && i % 2 === 0 ? "heat__gap" : undefined}>
                    <Link
                      href={`/admin/lawyers/${r.lawyer.id}/${monday}#block-${cellKey(cell.date, cell.slot)}`}
                      className={`heat__cell heat__cell--${state}`}
                      data-tip={tip}
                      aria-label={`${r.lawyer.display_name}, ${tip}`}
                    >
                      {glyph(cell)}
                    </Link>
                  </td>
                );
              })}
              <td className="heat__total">
                <strong>{r.counts.confirmed}</strong>/{BLOCKS_PER_WEEK}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="legend" aria-hidden="true">
        <StatusLabel state="confirmed" />
        <StatusLabel state="late" />
        <StatusLabel state="missed" />
        <StatusLabel state="due" />
        <StatusLabel state="planned" />
        <StatusLabel state="empty" />
      </div>
    </div>
  );
}
