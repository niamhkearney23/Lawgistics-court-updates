import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cellKey, type Cell } from "@/lib/blocks.ts";
import { formatDayMonth, formatWeekday } from "@/lib/dates.ts";
import type { LawyerSummary } from "@/lib/summary.ts";

type Item = { lawyerId: string; name: string; cell: Cell };

/**
 * A prioritised inbox: check-ins open right now first, then missed blocks,
 * then late confirmations (already resolved, shown for the record).
 */
export function Exceptions({ rows, monday }: { rows: LawyerSummary[]; monday: string }) {
  const open: Item[] = [];
  const missed: Item[] = [];
  const late: Item[] = [];
  for (const r of rows) {
    for (const cell of r.cells) {
      const item = { lawyerId: r.lawyer.id, name: r.lawyer.display_name, cell };
      if (cell.due && cell.isToday) open.push(item);
      else if (cell.state === "missed") missed.push(item);
      else if (cell.state === "late") late.push(item);
    }
  }

  const groups = [
    { key: "due", title: "Open now", phrase: "has a check-in open", items: open },
    { key: "missed", title: "Missed", phrase: "missed a block", items: missed },
    { key: "late", title: "Confirmed late", phrase: "confirmed late", items: late },
  ].filter((g) => g.items.length > 0);
  const actionable = open.length + missed.length;

  return (
    <section className="section" aria-labelledby="exc-heading">
      <div className="section__head">
        <h2 id="exc-heading">Needs attention</h2>
        <span className="section__meta">{actionable} to resolve</span>
      </div>
      {groups.length === 0 ? (
        <div className="empty" style={{ paddingTop: 0 }}>
          <strong>Nothing needs attention</strong>
          <p>No open, missed or late check-ins this week.</p>
        </div>
      ) : (
        groups.map((g) => (
          <div key={g.key} className="exc__group">
            <p className="exc__label">
              <span className="eyebrow">{g.title}</span>
              <span className="exc__count">{g.items.length}</span>
            </p>
            <ul>
              {g.items.map(({ lawyerId, name, cell }) => (
                <li key={`${lawyerId}-${cellKey(cell.date, cell.slot)}`}>
                  <Link className="exc__item" href={`/admin/lawyers/${lawyerId}/${monday}#block-${cellKey(cell.date, cell.slot)}`}>
                    <span className={`exc__icon exc__icon--${g.key}`} aria-hidden="true" />
                    <span style={{ minWidth: 0 }}>
                      <span className="exc__who" style={{ display: "block" }}>
                        {name} <span>{g.phrase}</span>
                      </span>
                      <span className="exc__what">
                        {formatWeekday(cell.date)} {formatDayMonth(cell.date)}, {cell.slot}
                        {cell.matter ? (
                          <>
                            {" · "}
                            <span className="mono">{cell.matter}</span>
                          </>
                        ) : (
                          " · nothing planned"
                        )}
                      </span>
                    </span>
                    <ChevronRight size={16} strokeWidth={1.5} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
