import { Progress } from "@/components/ui/primitives";
import { BLOCKS_PER_WEEK, formatPercent, formatRM } from "@/lib/money.ts";
import type { StandingRow } from "@/lib/standings.ts";
import type { LawyerSummary } from "@/lib/summary.ts";

type Ranked<T> = T & { rank: number };

function Ticks({ filled }: { filled: number }) {
  return (
    <span className="ticks" aria-hidden="true">
      {Array.from({ length: BLOCKS_PER_WEEK }, (_, i) => (
        <i key={i} className={i < filled ? "on" : undefined} style={{ ["--i" as string]: i }} />
      ))}
    </span>
  );
}

/**
 * Blocks confirmed on the day. Only counts and streaks are shown: no money,
 * no matter numbers, and nothing that separates a late block from a missed one.
 */
export function DisciplineBoard({ rows, meId }: { rows: Ranked<StandingRow>[]; meId?: string }) {
  return (
    <ol className="board">
      {rows.map((r) => {
        const you = r.lawyer_id === meId;
        return (
          <li key={r.lawyer_id} className={you ? "board__row board__row--you" : "board__row"} aria-current={you ? "true" : undefined}>
            <span className="board__rank">{r.rank}</span>
            <span className="board__who">
              <span className="board__name">
                {r.display_name}
                {you ? <span className="board__you">You</span> : null}
                {r.on_time === BLOCKS_PER_WEEK ? <span className="board__tag">Perfect week</span> : null}
              </span>
              {r.streak_weeks > 0 ? (
                <span className="board__sub">
                  {r.streak_weeks} {r.streak_weeks === 1 ? "week" : "weeks"} in a row
                </span>
              ) : null}
            </span>
            <span className="board__score">
              <Ticks filled={r.on_time} />
              <span className="board__num">
                {r.on_time}
                <span className="muted">/{BLOCKS_PER_WEEK}</span>
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Admin only: each lawyer's fees earned against their own weekly target. */
export function FeesBoard({ rows }: { rows: Ranked<LawyerSummary>[] }) {
  return (
    <ol className="board">
      {rows.map((r) => {
        const f = r.fees;
        return (
          <li key={r.lawyer.id} className="board__row">
            <span className="board__rank">{r.rank}</span>
            <span className="board__who">
              <span className="board__name">{r.lawyer.display_name}</span>
              <span className="board__sub">{!f ? "No settings for this week" : f.reached ? "Target reached" : `${formatRM(f.remaining).replace(".00", "")} to go`}</span>
            </span>
            <span className="board__score">
              {f ? (
                <>
                  <span className="board__bar">
                    <Progress value={f.percent} tone={f.reached ? "success" : "accent"} label={`${r.lawyer.display_name} fees against target`} />
                  </span>
                  <span className="board__num">{formatPercent(f.percent)}</span>
                </>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
