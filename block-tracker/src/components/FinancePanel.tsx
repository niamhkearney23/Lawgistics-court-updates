import { BreakEvenTrack, Money } from "@/components/ui/primitives";
import { BLOCKS_PER_WEEK, formatPercent, formatRM, type Money as MoneyModel, type Settings } from "@/lib/money.ts";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Break-even is the milestone. Before it, the panel says how many more blocks
 * are needed; after it, how much estimated contribution has built up.
 * Every figure is an estimate derived from confirmed blocks, and says so.
 */
export function FinancePanel({ money, settings, confirmed }: { money: MoneyModel | null; settings: Settings | null; confirmed: number }) {
  if (!money || !settings) {
    return (
      <section className="card" aria-labelledby="finance-heading">
        <div className="card__head">
          <h2 id="finance-heading">Break-even</h2>
        </div>
        <div className="card__body muted">No block value or weekly cost applies to this week.</div>
      </section>
    );
  }

  const reached = money.breakEvenPercent >= 100;
  const toGo = money.blocksToBreakEven;
  const at = money.breakEvenBlocks;
  const reachable = at !== null && at <= BLOCKS_PER_WEEK;

  return (
    <section className="card finance" aria-labelledby="finance-heading">
      <div className="card__head">
        <h2 id="finance-heading">Break-even</h2>
        <span className="overline">Estimate</span>
      </div>
      <div className="card__body">
        {reached ? (
          <>
            <p className="finance__headline">
              <span className="finance__big is-positive">
                <Money value={Math.max(money.profit, 0)} compact />
              </span>
              <span className="finance__label">estimated contribution</span>
            </p>
            <p className="finance__caption">
              Break-even reached{at !== null ? ` at block ${at}` : ""}.{" "}
              {money.fullWeekTarget > 0 ? `${formatPercent(money.targetPercent)} of the ${formatRM(money.fullWeekTarget)} full-week target.` : ""}
            </p>
          </>
        ) : toGo !== null && reachable ? (
          <>
            <p className="finance__headline">
              <span className="finance__big">{toGo}</span>
              <span className="finance__label">more {toGo === 1 ? "block" : "blocks"} to break-even</span>
            </p>
            <p className="finance__caption">
              <span className="num">{formatRM(money.remaining)}</span> of this week&rsquo;s costs still to cover. Break-even falls at block {at} of {BLOCKS_PER_WEEK}.
            </p>
          </>
        ) : (
          <>
            <p className="finance__headline">
              <span className="finance__big num">{formatPercent(money.breakEvenPercent)}</span>
              <span className="finance__label">of break-even</span>
            </p>
            <p className="finance__caption">
              <span className="num">{formatRM(money.remaining)}</span> of this week&rsquo;s costs still to cover.
              {at !== null && !reachable ? " A full week does not cover costs at the current block value." : ""}
            </p>
          </>
        )}

        <BreakEvenTrack revenue={money.billed} cost={money.cost} fullWeek={money.fullWeekRevenue} />

        <dl className="statlist">
          <div>
            <dt>
              Estimated revenue
              <small className="num">
                {plural(confirmed, "confirmed block")} x {formatRM(settings.block_value)}
              </small>
            </dt>
            <dd>
              <Money value={money.billed} />
            </dd>
          </div>
          <div>
            <dt>Operating costs</dt>
            <dd>
              <Money value={money.cost} />
            </dd>
          </div>
          {money.inProfit ? (
            <div className="statlist__total">
              <dt>Estimated contribution</dt>
              <dd className="is-positive">
                <Money value={money.profit} />
              </dd>
            </div>
          ) : (
            <div className="statlist__total">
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
      <p className="card__foot">Estimated from confirmed blocks. Not invoiced revenue or payment collected.</p>
    </section>
  );
}
