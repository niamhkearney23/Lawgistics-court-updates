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
