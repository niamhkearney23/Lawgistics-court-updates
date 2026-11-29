/** A row from the standings() database function: the only thing lawyers can see about each other. */
export type StandingRow = {
  lawyer_id: string;
  display_name: string;
  /** Blocks confirmed on the day this week, out of 10. */
  on_time: number;
  /** Consecutive perfect weeks (all 10 confirmed on the day), including this one if it is already perfect. */
  streak_weeks: number;
};

/**
 * Competition ranking: equal scores share a place and the next place is skipped
 * (1, 2, 2, 4). The input must already be sorted best first.
 */
export function assignRanks<T>(sorted: T[], score: (item: T) => number): (T & { rank: number })[] {
  let rank = 0;
  let previous: number | null = null;
  return sorted.map((item, index) => {
    const s = score(item);
    if (previous === null || s !== previous) rank = index + 1;
    previous = s;
    return { ...item, rank };
  });
}

/** Ranked by blocks confirmed on the day. Ties share a place and are listed by streak, then name. */
export function rankStandings(rows: StandingRow[]) {
  const sorted = [...rows].sort(
    (a, b) => b.on_time - a.on_time || b.streak_weeks - a.streak_weeks || a.display_name.localeCompare(b.display_name),
  );
  return assignRanks(sorted, (r) => r.on_time);
}

/** 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th, 21st. */
export function ordinal(n: number): string {
  const suffixes = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]);
}

type RankedStanding = StandingRow & { rank: number };

/**
 * One friendly line about where a lawyer stands. Always framed as what is next
 * or what they achieved; it never singles out the lowest place.
 * live: the week is under way. final: the week is over.
 */
export function nudge(rows: RankedStanding[], meId: string, mode: "live" | "final"): string | null {
  const me = rows.find((r) => r.lawyer_id === meId);
  if (!me) return null;
  if (mode === "final") return me.rank === 1 ? "You finished first." : `You finished ${ordinal(me.rank)}.`;
  if (rows.every((r) => r.on_time === 0)) return "Everyone is level. The first block confirmed on the day takes the lead.";
  if (me.on_time === 10) return "A perfect week. Well played.";
  if (me.rank === 1) {
    const sharing = rows.filter((r) => r.rank === 1).length > 1;
    return sharing ? "Level at the top. Your next block on the day takes the lead." : "You are out in front. Keep it going.";
  }
  const higher = rows.filter((r) => r.on_time > me.on_time);
  const next = Math.min(...higher.map((r) => r.on_time));
  const target = higher.find((r) => r.on_time === next)!;
  const gap = next - me.on_time;
  return `${gap} ${gap === 1 ? "block" : "blocks"} from ${ordinal(target.rank)} place.`;
}
