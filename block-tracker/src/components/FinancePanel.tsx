import { Money, Progress } from "@/components/ui/primitives";
import { formatPercent, formatRM, type Money as MoneyModel, type Settings } from "@/lib/money.ts";

/**
 * Break-even first, then contribution towards the full-week target.
 * Every figure is an estimate derived from confirmed blocks, and says so.
 */
export function FinancePanel({ money, settings, confirmed }: { money: MoneyModel | null; settings: Settings | null; confirmed: number }) {
  if (!money || !settings) {
    return (
      <section className="card" aria-labelledby="finance-heading">
        <div className="card__head">
          <h2 id="finance-heading">Financial performance</h2>
        </div>
        <div className="card__body muted">No block value or weekly cost applies to this week.</div>
      </section>
    );
  }

  const profitPhase = money.inProfit;
  return (
    <section className="card" aria-labelledby="finance-heading">
      <div className="card__head">
        <h2 id="finance-heading">Financial performance</h2>
        <p>Estimate</p>
      </div>
      <div className="card__body">
        {profitPhase ? (
          <>
            <div className="finance__headline">
              <span className="finance__value is-positive">
                <Money value={money.profit} />
              </span>
              <span className="finance__label">contribution</span>
            </div>
            <div className="finance__meter">
              <Progress
                tone="success"
                value={money.targetPercent}
                label="Contribution towards full-week target"
                valueText={`${formatRM(money.profit)} of ${formatRM(money.fullWeekTarget)}`}
              />
              <p className="finance__caption">
                Break-even passed. {formatPercent(money.targetPercent)} of the{" "}
                <span className="num">{formatRM(money.fullWeekTarget)}</span> full-week target.
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="finance__headline">
              <span className="finance__value">{formatPercent(money.breakEvenPercent)}</span>
              <span className="finance__label">of break-even</span>
            </div>
            <div className="finance__meter">
              <Progress
                value={money.breakEvenPercent}
                label="Progress to break-even"
                valueText={`${formatRM(money.billed)} of ${formatRM(money.cost)}`}
              />
              <p className="finance__caption">
                <span className="num">{formatRM(money.remaining)}</span> more to cover this week&rsquo;s costs.
              </p>
            </div>
          </>
        )}

        <dl className="statlist">
          <div>
            <dt>
              Estimated revenue
              <small className="num">
                {confirmed} {confirmed === 1 ? "block" : "blocks"} x {formatRM(settings.block_value)}
              </small>
            </dt>
            <dd>
              <Money value={money.billed} />
            </dd>
          </div>
          <div>
            <dt>Costs</dt>
            <dd>
              <Money value={money.cost} />
            </dd>
          </div>
          {profitPhase ? (
            <div>
              <dt>Contribution</dt>
              <dd className="is-positive">
                <Money value={money.profit} />
              </dd>
            </div>
          ) : (
            <div>
              <dt>To break-even</dt>
              <dd>
                <Money value={money.remaining} />
              </dd>
            </div>
          )}
          {money.share !== null ? (
            <div>
              <dt>
                Your share
                <small className="num">{money.sharePercent}% of contribution</small>
              </dt>
              <dd>
                <Money value={money.share} />
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
      <p className="card__foot">
        Estimated from confirmed blocks. This is not invoiced revenue or payment collected.
      </p>
    </section>
  );
}
