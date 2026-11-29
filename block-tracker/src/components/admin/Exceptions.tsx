import Link from "next/link";
import { ChevronRight, CircleCheck } from "lucide-react";
import { cellKey, type Cell } from "@/lib/blocks.ts";
import { formatWeekday } from "@/lib/dates.ts";
import type { LawyerSummary } from "@/lib/summary.ts";
import { EmptyState, StatusLabel } from "@/components/ui/primitives";

type Item = { lawyerId: string; name: string; cell: Cell };

/** What needs attention: check-ins open now, missed blocks, and late confirmations. */
export function Exceptions({ rows, monday }: { rows: LawyerSummary[]; monday: string }) {
  const outstanding: Item[] = [];
  const missed: Item[] = [];
  const late: Item[] = [];
  for (const r of rows) {
    for (const cell of r.cells) {
      const item = { lawyerId: r.lawyer.id, name: r.lawyer.display_name, cell };
      if (cell.due && cell.isToday) outstanding.push(item);
      else if (cell.state === "missed") missed.push(item);
      else if (cell.state === "late") late.push(item);
    }
  }

  const groups = [
    { key: "due" as const, title: "Check-in open now", items: outstanding },
    { key: "missed" as const, title: "Missed", items: missed },
    { key: "late" as const, title: "Confirmed late", items: late },
  ].filter((g) => g.items.length > 0);

  if (groups.length === 0) {
    return (
      <EmptyState icon={<CircleCheck size={24} strokeWidth={1.5} />} title="Nothing needs attention">
        No open, missed or late check-ins this week.
      </EmptyState>
    );
  }

  return (
    <div className="exc">
      {groups.map((g) => (
        <div key={g.key} className="exc__group">
          <p className="exc__label">
            <StatusLabel state={g.key}>{g.title}</StatusLabel>
            <span className="num">{g.items.length}</span>
          </p>
          <ul>
            {g.items.map(({ lawyerId, name, cell }) => (
              <li key={`${lawyerId}-${cellKey(cell.date, cell.slot)}`}>
                <Link className="exc__item" href={`/admin/lawyers/${lawyerId}/${monday}#block-${cellKey(cell.date, cell.slot)}`}>
                  <span>
                    <span className="exc__who">{name}</span>
                    <br />
                    <span className="exc__what">
                      {formatWeekday(cell.date)} {cell.slot}
                      {cell.matter ? (
                        <>
                          {" · "}
                          <span className="mono">{cell.matter}</span>
                        </>
                      ) : (
                        " · no matter planned"
                      )}
                    </span>
                  </span>
                  <ChevronRight size={16} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
