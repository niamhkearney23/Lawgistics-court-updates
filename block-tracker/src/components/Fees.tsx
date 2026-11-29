import { Money, TargetTrack } from "@/components/ui/primitives";
import {
  formatRMShort as rmShort,
  shareOf,
  type Settings,
} from "@/lib/money.ts";
import type { FeePace, WeekFees } from "@/lib/fees.ts";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export type WeekPhase = "past" | "current" | "future";

/**
 * Reaching the target early frees up the days after it: target reached on Tuesday
 * leaves Wednesday to Friday, six blocks. Says where it was reached, or where it
 * would be if everything due this week is completed on time.
 */
export function paceSentence(
  fees: WeekFees,
  pace: FeePace | null,
  phase: WeekPhase,
): string | null {
  if (!pace) return null;
  if (pace.reachedOn) {
    const { label, freed } = pace.reachedOn;
    if (freed === 0)
      return `Target reached ${label === "the weekend" ? "at the weekend" : `on ${label}`}, the last day of the week.`;
    return `Target reached on ${label}. That ${phase === "past" ? "left" : "leaves"} ${plural(freed, "block")} free.`;
  }
  if (phase === "past") return null;
  if (pace.projectedOn) {
    const { label, freed } = pace.projectedOn;
    return `Complete what is due and you reach the target on ${label}${freed > 0 ? `, leaving ${plural(freed, "block")} free` : ""}.`;
  }
  if (fees.dueOpen.length === 0)
    return "Nothing is due this week to earn towards the target.";
  return `What is due this week adds up to ${rmShort(fees.dueOpenFees)}, which is ${rmShort(fees.gap)} short of the target.`;
}

/**
 * The financial overview: fees earned against the weekly target. On a phone the
 * sentence leads and the figures are left to the statement below.
 */
export function FeeOverview({
  fees,
  pace,
  phase,
}: {
  fees: WeekFees;
  pace: FeePace | null;
  phase: WeekPhase;
}) {
  const sentence = paceSentence(fees, pace, phase);
  const free = pace?.reachedOn
    ? { ...pace.reachedOn, actual: true }
    : phase !== "past" && pace?.projectedOn
      ? { ...pace.projectedOn, actual: false }
      : null;
  const done = fees.completed.length;

  return (
    <>
      <div
        className="figures figures--lawyer"
        style={{ ["--cols" as string]: 3 }}
      >
        <div className="figure">
          <p className="eyebrow">Fees earned</p>
          <p className="figure__value">
            <Money value={fees.earned} compact />
          </p>
        </div>
        <div className="figure">
          <p className="eyebrow">Weekly target</p>
          <p className="figure__value">
            <Money value={fees.target} compact />
          </p>
        </div>
        <div className="figure">
          <p className="eyebrow">{fees.reached ? "Over target" : "To go"}</p>
          <p
            className={
              fees.reached ? "figure__value is-positive" : "figure__value"
            }
          >
            <Money value={fees.reached ? fees.over : fees.remaining} compact />
          </p>
        </div>
      </div>

      <div className="milestone">
        <div className="milestone__line">
          {fees.reached ? (
            <p className="finance__headline finance__headline--stack">
              <span>Target reached. </span>
              <span className="finance__big is-positive">
                <Money value={fees.over} compact flat />
              </span>{" "}
              <span>over</span>
            </p>
          ) : (
            <p className="finance__headline finance__headline--stack">
              <span className="finance__big">
                <Money value={fees.remaining} compact flat />
              </span>{" "}
              <span>to the {rmShort(fees.target)} target</span>
            </p>
          )}
          <p className="finance__caption num">
            {plural(done, "milestone")} completed
            {fees.dueOpenFees > 0 && phase !== "past"
              ? `. ${rmShort(fees.dueOpenFees)} more is due this week`
              : ""}
            .
          </p>
        </div>
        <TargetTrack
          earned={fees.earned}
          dueOpen={phase === "past" ? 0 : fees.dueOpenFees}
          target={fees.target}
        />
        {sentence ? (
          free && free.freed > 0 ? (
            <div className="pace">
              <span className="pace__n">{free.freed}</span>
              <div className="pace__body">
                <p className="eyebrow">
                  {free.actual
                    ? free.freed === 1
                      ? "Block free"
                      : "Blocks free"
                    : "Free if all due is done"}
                </p>
                <p className="finance__pace">{sentence}</p>
              </div>
            </div>
          ) : (
            <p className="finance__pace">{sentence}</p>
          )
        ) : null}
      </div>
    </>
  );
}

/** The derivation, set as a financial statement: lines, a ruled total, a footnote. */
export function FeeStatement({
  fees,
  settings,
}: {
  fees: WeekFees;
  settings: Pick<Settings, "weekly_cost" | "share_percent">;
}) {
  const net = fees.earned - settings.weekly_cost;
  const share = shareOf(
    fees.earned,
    settings.weekly_cost,
    settings.share_percent,
  );
  return (
    <>
      <dl className="statement statlist">
        <div className="statement__row">
          <dt>
            Fees earned
            <small>
              {plural(fees.completed.length, "milestone")} completed
            </small>
          </dt>
          <dd>
            <Money value={fees.earned} flat />
          </dd>
        </div>
        <div className="statement__row">
          <dt>
            Weekly target
            <small>
              {fees.reached ? "Reached" : `${rmShort(fees.remaining)} to go`}
            </small>
          </dt>
          <dd>
            <Money value={fees.target} flat />
          </dd>
        </div>
        {share !== null ? (
          <>
            <div className="statement__row">
              <dt>
                Operating costs
                <small>Weekly</small>
              </dt>
              <dd>
                <Money value={settings.weekly_cost} flat />
              </dd>
            </div>
            <div className="statement__row statement__row--total">
              <dt>Fees less costs</dt>
              <dd
                className={
                  net > 0 ? "is-positive" : net < 0 ? "is-negative" : undefined
                }
              >
                <Money value={net} flat />
              </dd>
            </div>
            <div className="statement__row">
              <dt>
                Your share
                <small>{settings.share_percent}% of fees beyond costs</small>
              </dt>
              <dd>
                <Money value={share} flat />
              </dd>
            </div>
          </>
        ) : null}
      </dl>
      <p className="footnote">
        Fees are earned when a milestone in the fee agreement is completed. Not
        invoiced and not collected.
      </p>
    </>
  );
}
