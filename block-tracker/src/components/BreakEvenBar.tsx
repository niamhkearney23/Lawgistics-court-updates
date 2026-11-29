import { formatPercent, formatRM, type Money } from "@/lib/money.ts";

/**
 * Before break-even: billed against weekly cost.
 * After break-even: profit building towards the full-week target.
 */
export function BreakEvenBar({ money, small = false }: { money: Money; small?: boolean }) {
  const profitPhase = money.inProfit;
  const percent = profitPhase ? money.targetPercent : money.breakEvenPercent;
  const label = profitPhase ? "Profit towards full-week target" : "Progress to break-even";
  const className = ["meter", profitPhase ? "meter--profit" : "", small ? "meter--small" : ""].join(" ").trim();

  return (
    <div className={className}>
      {small ? null : (
        <div className="meter__head">
          <span className="label">{label}</span>
          <span className="meter__percent">{formatPercent(percent)}</span>
        </div>
      )}
      <div
        className="meter__track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(percent)}
        aria-valuetext={
          profitPhase
            ? `${formatRM(money.profit)} profit of ${formatRM(money.fullWeekTarget)} full-week target`
            : `${formatRM(money.billed)} billed of ${formatRM(money.cost)} cost`
        }
      >
        <div className="meter__fill" style={{ width: `${percent}%` }} />
      </div>
      {small ? null : profitPhase ? (
        <div className="meter__scale">
          <span>
            Profit <span className="mono">{formatRM(money.profit)}</span>
          </span>
          <span>
            Full-week target <span className="mono">{formatRM(money.fullWeekTarget)}</span>
          </span>
        </div>
      ) : (
        <div className="meter__scale">
          <span>
            Billed <span className="mono">{formatRM(money.billed)}</span>
          </span>
          <span>
            Cost <span className="mono">{formatRM(money.cost)}</span>
          </span>
        </div>
      )}
    </div>
  );
}
