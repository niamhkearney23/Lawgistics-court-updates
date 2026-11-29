import Link from "next/link";
import { Avatar, Money, Progress } from "@/components/ui/primitives";
import { BLOCKS_PER_WEEK, formatPercent } from "@/lib/money.ts";
import type { FirmTotals, LawyerSummary } from "@/lib/summary.ts";

/** One row per lawyer. Contribution is estimated revenue less cost, signed. */
export function PerformanceTable({ rows, totals, monday }: { rows: LawyerSummary[]; totals: FirmTotals; monday: string }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th scope="col"><span className="eyebrow">Lawyer</span></th>
            <th scope="col" className="r col-blocks"><span className="eyebrow">Blocks</span></th>
            <th scope="col" className="r col-revenue"><span className="eyebrow">Est. revenue</span></th>
            <th scope="col" className="r col-costs"><span className="eyebrow">Costs</span></th>
            <th scope="col" className="r"><span className="eyebrow">Est. contribution</span></th>
            <th scope="col" className="be"><span className="eyebrow">Break-even</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const m = r.money;
            const contribution = m ? m.billed - m.cost : 0;
            return (
              <tr key={r.lawyer.id}>
                <td>
                  <Link className="table__name" href={`/admin/lawyers/${r.lawyer.id}/${monday}`}>
                    <Avatar name={r.lawyer.display_name} />
                    {r.lawyer.display_name}
                  </Link>
                </td>
                <td className="r col-blocks">
                  {r.counts.confirmed}
                  <span className="muted">/{BLOCKS_PER_WEEK}</span>
                </td>
                {m ? (
                  <>
                    <td className="r col-revenue"><Money value={m.billed} flat /></td>
                    <td className="r col-costs"><Money value={m.cost} flat /></td>
                    <td className={`r ${contribution > 0 ? "is-positive" : contribution < 0 ? "is-negative" : ""}`}>
                      <Money value={contribution} signed flat />
                    </td>
                    <td className="be">
                      <div className="table__be">
                        <Progress
                          small
                          tone={m.breakEvenPercent >= 100 ? "success" : "accent"}
                          value={m.breakEvenPercent}
                          label={`${r.lawyer.display_name} break-even`}
                        />
                        {m.breakEvenPercent >= 100 ? (
                          <span className="is-positive">Reached</span>
                        ) : m.blocksToBreakEven !== null ? (
                          <span>
                            {m.blocksToBreakEven} {m.blocksToBreakEven === 1 ? "block" : "blocks"} to go
                          </span>
                        ) : (
                          <span>{formatPercent(m.breakEvenPercent)}</span>
                        )}
                      </div>
                    </td>
                  </>
                ) : (
                  <td colSpan={4} className="muted">No settings for this week</td>
                )}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td>Firm</td>
            <td className="r col-blocks">
              {totals.confirmed}
              <span className="muted">/{totals.capacity}</span>
            </td>
            <td className="r col-revenue"><Money value={totals.estimatedRevenue} flat /></td>
            <td className="r col-costs"><Money value={totals.costs} flat /></td>
            <td className={`r ${totals.profit > 0 ? "is-positive" : totals.profit < 0 ? "is-negative" : ""}`}>
              <Money value={totals.profit} signed flat />
            </td>
            <td className="be">
              <div className="table__be">
                <Progress
                  small
                  tone={totals.costs > 0 && totals.estimatedRevenue >= totals.costs ? "success" : "accent"}
                  value={totals.costs > 0 ? (totals.estimatedRevenue / totals.costs) * 100 : 0}
                  label="Firm break-even"
                />
                <span>
                  {totals.pastBreakEven} of {totals.withSettings} reached
                </span>
              </div>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
