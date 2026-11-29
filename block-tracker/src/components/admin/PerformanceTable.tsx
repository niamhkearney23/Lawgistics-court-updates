import Link from "next/link";
import { Avatar, Money, Progress } from "@/components/ui/primitives";
import { BLOCKS_PER_WEEK, formatPercent, formatRM } from "@/lib/money.ts";
import type { FirmTotals, LawyerSummary } from "@/lib/summary.ts";

/** One row per lawyer: fees earned against their own target. Columns drop away as the table narrows. */
export function PerformanceTable({ rows, totals, monday }: { rows: LawyerSummary[]; totals: FirmTotals; monday: string }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col"><span className="eyebrow">Lawyer</span></th>
            <th scope="col" className="r"><span className="eyebrow">Fees earned</span></th>
            <th scope="col" className="r col-revenue"><span className="eyebrow">Target</span></th>
            <th scope="col" className="be"><span className="eyebrow">Progress</span></th>
            <th scope="col" className="r col-costs"><span className="eyebrow">Due this week</span></th>
            <th scope="col" className="r col-blocks"><span className="eyebrow">Blocks</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const f = r.fees;
            return (
              <tr key={r.lawyer.id}>
                <td>
                  <Link className="table__name" href={`/admin/lawyers/${r.lawyer.id}/${monday}`}>
                    <Avatar name={r.lawyer.display_name} />
                    {r.lawyer.display_name}
                  </Link>
                </td>
                {f ? (
                  <>
                    <td className="r"><Money value={f.earned} flat /></td>
                    <td className="r col-revenue"><Money value={f.target} flat /></td>
                    <td className="be">
                      <div className="table__be">
                        <Progress small tone={f.reached ? "success" : "accent"} value={f.percent} label={`${r.lawyer.display_name} fees against target`} />
                        {f.reached ? <span className="is-positive">Reached</span> : <span>{formatRM(f.remaining).replace(".00", "")} to go</span>}
                      </div>
                    </td>
                    <td className="r col-costs"><Money value={f.dueOpenFees} flat /></td>
                  </>
                ) : (
                  <td colSpan={4} className="muted">No settings for this week</td>
                )}
                <td className="r col-blocks">
                  {r.counts.confirmed}
                  <span className="muted">/{BLOCKS_PER_WEEK}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td>Firm</td>
            <td className="r"><Money value={totals.earned} flat /></td>
            <td className="r col-revenue"><Money value={totals.target} flat /></td>
            <td className="be">
              <div className="table__be">
                <Progress small tone={totals.target > 0 && totals.earned >= totals.target ? "success" : "accent"} value={totals.target > 0 ? Math.min(100, (totals.earned / totals.target) * 100) : 0} label="Firm fees against target" />
                <span>
                  {totals.reached} of {totals.withSettings} reached
                </span>
              </div>
            </td>
            <td className="r col-costs"><Money value={totals.dueOpenFees} flat /></td>
            <td className="r col-blocks">
              {totals.confirmed}
              <span className="muted">/{totals.capacity}</span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
