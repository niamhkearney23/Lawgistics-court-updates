import { BreakEvenTrack, Money } from "@/components/ui/primitives";
import { BLOCKS_PER_WEEK, formatPercent, formatRM, type Money as MoneyModel, type Settings } from "@/lib/money.ts";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The financial overview: three large figures, then the break-even milestone
 * as a sentence and a track. On a phone the sentence leads and the figures
 * are left to the statement below.
 */
export function FinanceOverview({ money }: { money: MoneyModel }) {
  const reached = money.breakEvenPercent >= 100;
  const toGo = money.blocksToBreakEven;
  const at = money.breakEvenBlocks;
  const reachable = at !== null && at <= BLOCKS_PER_WEEK;

  return (
    <>
      <div className="figures figures--lawyer" style={{ ["--cols" as string]: 3 }}>
        <div className="figure">
          <p className="eyebrow">Estimated revenue</p>
          <p className="figure__value">
            <Money value={money.billed} compact />
          </p>
        </div>
        <div className="figure">
          <p className="eyebrow">Operating costs</p>
          <p className="figure__value">
            <Money value={money.cost} compact />
          </p>
        </div>
        <div className="figure">
          <p className="eyebrow">{money.inProfit ? "Estimated contribution" : "To break-even"}</p>
          <p className={money.inProfit ? "figure__value is-positive" : "figure__value"}>
            <Money value={money.inProfit ? money.profit : money.remaining} compact />
          </p>
        </div>
      </div>

      <div className="milestone">
        <div className="milestone__line">
          {reached ? (
            <p className="finance__headline finance__headline--stack">
              <span>Break-even reached. </span>
              <span className="finance__big is-positive">
                <Money value={Math.max(money.profit, 0)} compact flat />
              </span>{" "}
              <span>estimated contribution</span>
            </p>
          ) : toGo !== null && reachable ? (
            <p className="finance__headline">
              <span className="finance__big">{toGo}</span> more {toGo === 1 ? "block" : "blocks"} to break-even
            </p>
          ) : (
            <p className="finance__headline">
              <span className="finance__big">{formatPercent(money.breakEvenPercent)}</span> of break-even
            </p>
          )}
          <p className="finance__caption num">
            {reached
              ? `${at !== null ? `Passed at block ${at}. ` : ""}${money.fullWeekTarget > 0 ? `${formatPercent(money.targetPercent)} of the ${formatRM(money.fullWeekTarget)} full-week target.` : ""}`
              : at !== null && reachable
                ? `Break-even falls at block ${at} of ${BLOCKS_PER_WEEK}.`
                : at !== null
                  ? "A full week does not cover costs at the current block value."
                  : ""}
          </p>
        </div>
        <BreakEvenTrack revenue={money.billed} cost={money.cost} fullWeek={money.fullWeekRevenue} fullWeekProfit={money.fullWeekTarget} />
      </div>
    </>
  );
}

/** The derivation, set as a financial statement: lines, a ruled total, a footnote. */
export function FinanceStatement({ money, settings, confirmed }: { money: MoneyModel; settings: Settings; confirmed: number }) {
  return (
    <>
      <dl className="statement statlist">
        <div className="statement__row">
          <dt>
            Estimated revenue
            <small>
              {plural(confirmed, "confirmed block")} &times; {formatRM(settings.block_value)}
            </small>
          </dt>
          <dd>
            <Money value={money.billed} flat />
          </dd>
        </div>
        <div className="statement__row">
          <dt>
            Operating costs
            <small>Weekly</small>
          </dt>
          <dd>
            <Money value={money.cost} flat />
          </dd>
        </div>
        {money.inProfit ? (
          <div className="statement__row statement__row--total">
            <dt>Estimated contribution</dt>
            <dd className="is-positive">
              <Money value={money.profit} flat />
            </dd>
          </div>
        ) : (
          <div className="statement__row statement__row--total">
            <dt>To break-even</dt>
            <dd>
              <Money value={money.remaining} flat />
            </dd>
          </div>
        )}
        <div className="statement__row">
          <dt>
            Full-week profit target
            <small>
              {BLOCKS_PER_WEEK} blocks &times; {formatRM(settings.block_value)} &minus; {formatRM(money.cost)}
            </small>
          </dt>
          <dd>
            <Money value={money.fullWeekTarget} flat />
          </dd>
        </div>
        {money.share !== null ? (
          <div className="statement__row">
            <dt>
              Your share
              <small>{money.sharePercent}% of contribution</small>
            </dt>
            <dd>
              <Money value={money.share} flat />
            </dd>
          </div>
        ) : null}
      </dl>
      <p className="footnote">Estimated from confirmed blocks. Not invoiced revenue or payment collected.</p>
    </>
  );
}
