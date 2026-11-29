import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DisciplineBoard, FeesBoard } from "@/components/Standings";
import { WeekNav } from "@/components/WeekNav";
import { PageHeading } from "@/components/ui/PageHeading";
import { requireProfile } from "@/lib/auth";
import { fetchBlocks, fetchLawyers, fetchMatters, fetchMilestones, fetchSettings } from "@/lib/data";
import { withMatters } from "@/lib/fees.ts";
import { formatDayMonthLong, isoWeekNumber, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
import { assignRanks, nudge, rankStandings, type StandingRow } from "@/lib/standings.ts";
import { summariseLawyer } from "@/lib/summary.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Standings" };

export default async function StandingsPage({ params }: { params: Promise<{ monday: string }> }) {
  const profile = await requireProfile();
  const monday = parseMonday((await params).monday);
  if (!monday || monday > latestMonday()) redirect("/standings");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("standings", { p_week: monday });
  if (error) throw new Error(error.message);
  const board = rankStandings((data ?? []) as StandingRow[]);
  const picker = weekOptions(monday);
  const admin = profile.role === "admin";
  const line = admin ? null : nudge(board, profile.id, monday < picker.thisMonday ? "final" : "live");

  // The fees board is admin only: lawyers only ever see block counts.
  let feesBoard = null;
  if (admin) {
    const [lawyers, blocks, settingsRows, matters, milestones] = await Promise.all([
      fetchLawyers(supabase), fetchBlocks(supabase, monday), fetchSettings(supabase), fetchMatters(supabase), fetchMilestones(supabase),
    ]);
    const items = withMatters(milestones, matters);
    const today = klToday();
    const now = klMinutes();
    const summaries = lawyers
      .filter((l) => l.active)
      .map((l) => summariseLawyer(l, monday, blocks, settingsRows, items, today, now))
      .sort((a, b) => (b.fees?.percent ?? -1) - (a.fees?.percent ?? -1) || a.lawyer.display_name.localeCompare(b.lawyer.display_name));
    feesBoard = assignRanks(summaries, (s) => Math.floor(s.fees?.percent ?? -1));
  }

  return (
    <main className="page page--medium">
      <PageHeading
        eyebrow={`Week ${isoWeekNumber(monday)} · ${formatDayMonthLong(monday)}`}
        title="Standings"
        lede="Who is on top of their blocks? Confirm each block on the day to climb. A streak is a run of weeks with all 10 confirmed on the day. Ties share a place."
      >
        <WeekNav basePath="/standings/" monday={monday} options={picker.options} prev={picker.prev} next={picker.next} />
      </PageHeading>

      <section className="section section--ink" aria-labelledby="discipline-heading">
        <div className="section__head">
          <h2 id="discipline-heading">Confirmed on the day</h2>
          <span className="section__meta">Out of 10 blocks</span>
        </div>
        {line ? <p className="board__nudge">{line}</p> : null}
        <DisciplineBoard rows={board} meId={admin ? undefined : profile.id} />
        <p className="footnote" style={{ marginTop: "var(--lg-4)" }}>
          {admin
            ? "Lawyers see this board. They see block counts and streaks only: no money and no matter numbers."
            : "Only block counts and streaks are shared between colleagues. Money and matter numbers stay private."}
        </p>
      </section>

      {feesBoard ? (
        <section className="section" aria-labelledby="breakeven-heading">
          <div className="section__head">
            <h2 id="breakeven-heading">Fees against target</h2>
            <span className="section__meta">Admin only</span>
          </div>
          <FeesBoard rows={feesBoard} />
          <p className="footnote" style={{ marginTop: "var(--lg-4)" }}>
            Fees earned this week as a share of each lawyer&rsquo;s own target. Earned when a milestone is completed; not invoiced or collected. Lawyers do not see this board.
          </p>
        </section>
      ) : null}
    </main>
  );
}
