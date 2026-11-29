import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckInHero, OverdueCheckIns } from "@/components/CheckIn";
import { FinanceOverview, FinanceStatement } from "@/components/Finance";
import { Planner, PlannerLegend } from "@/components/WeekCalendar";
import { WeekNav } from "@/components/WeekNav";
import { PageHeading } from "@/components/ui/PageHeading";
import { WeekSegments } from "@/components/ui/primitives";
import { requireLawyer } from "@/lib/auth";
import { buildWeek, cellKey, countStates } from "@/lib/blocks.ts";
import { checkInQueue } from "@/lib/checkin.ts";
import { targetPace } from "@/lib/pace.ts";
import { fetchBlocks, fetchSettings } from "@/lib/data";
import { formatDayMonthLong, formatLongDate, greeting, isoWeekNumber, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
import { BLOCKS_PER_WEEK, computeMoney, settingsForWeek } from "@/lib/money.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Week" };

export default async function WeekPage({ params }: { params: Promise<{ monday: string }> }) {
  const profile = await requireLawyer();
  const monday = parseMonday((await params).monday);
  if (!monday || monday > latestMonday()) redirect("/week");

  const supabase = await createClient();
  const [rows, settingsRows] = await Promise.all([
    fetchBlocks(supabase, monday, profile.id),
    fetchSettings(supabase, profile.id),
  ]);

  const today = klToday();
  const now = klMinutes();
  const cells = buildWeek(monday, rows, today, now);
  const counts = countStates(cells);
  const settings = settingsForWeek(settingsRows, monday);
  const money = settings ? computeMoney(counts.confirmed, settings) : null;
  const picker = weekOptions(monday);
  const isThisWeek = monday === picker.thisMonday;
  const isFuture = monday > picker.thisMonday;
  const queue = checkInQueue(cells, today, now);
  const pace = money ? targetPace(cells, money.breakEvenBlocks) : null;
  const phase = isThisWeek ? "current" : isFuture ? "future" : "past";
  const unplanned = cells.filter((c) => c.state === "empty").length;
  const canPlan = cells.some((c) => c.planEditable);
  const hasLead = isThisWeek || queue.overdue.length > 0;
  const perfect = counts.confirmed === BLOCKS_PER_WEEK && counts.late === 0;
  const exceptions = [counts.missed ? `${counts.missed} missed` : "", counts.late ? `${counts.late} late` : ""].filter(Boolean).join(", ");

  return (
    <main className="page">
      <PageHeading
        className="heading hero"
        eyebrow={isThisWeek ? `${greeting(now)}, ${profile.display_name}` : isFuture ? "Next week" : "Past week"}
        title={`Week of ${formatDayMonthLong(monday)}`}
        lede={isThisWeek ? `${formatLongDate(today)} · Week ${isoWeekNumber(monday)}` : `Week ${isoWeekNumber(monday)}`}
      >
        <WeekNav basePath="/week/" monday={monday} options={picker.options} prev={picker.prev} next={picker.next} />
      </PageHeading>

      <div className="dash">
        <div className="dash__col">
          <section className="section section--ink dash__finance finance" aria-labelledby="finance-heading">
            <h2 id="finance-heading" className="visually-hidden">
              Financial overview
            </h2>
            {money ? <FinanceOverview money={money} pace={pace} phase={phase} /> : <p className="secondary">No block value or weekly cost applies to this week.</p>}
          </section>

          <section className="section dash__blocks" aria-labelledby="blocks-heading">
            <div className="section__head">
              <h2 id="blocks-heading">Blocks</h2>
              {canPlan ? (
                <Link className="link" href={`/week/${monday}/plan`}>
                  {unplanned > 0 ? `Plan ${unplanned} open ${unplanned === 1 ? "block" : "blocks"}` : "Edit plan"}
                </Link>
              ) : null}
            </div>
            <div className="stack">
              <div className="progressline">
                <p className="progressline__top">
                  <span>
                    <strong>{counts.confirmed}</strong> of {BLOCKS_PER_WEEK} confirmed
                  </span>
                  <span className={perfect ? "is-positive" : undefined} style={perfect ? { fontWeight: 500 } : undefined}>{perfect ? "Perfect week" : exceptions}</span>
                </p>
                <WeekSegments cells={cells} />
              </div>
              <Planner
                cells={cells}
                hrefFor={(c) =>
                  c.due && c.isToday ? "/check-in" : c.planEditable ? `/week/${monday}/plan#matter_${cellKey(c.date, c.slot)}` : null
                }
              />
              <PlannerLegend />
            </div>
          </section>
        </div>

        <div className="dash__col dash__col--side">
          {hasLead ? (
            <div className="dash__lead">
              {isThisWeek ? <CheckInHero block={queue.current} moreToday={queue.moreToday} idle={queue.idle} confirmedSoFar={counts.confirmed} /> : null}
              <OverdueCheckIns blocks={queue.overdue} />
            </div>
          ) : null}
          {money && settings ? (
            <section className="section dash__statement" aria-labelledby="statement-heading">
              <div className="section__head">
                <h2 id="statement-heading">Statement</h2>
                <span className="section__meta">Estimate</span>
              </div>
              <FinanceStatement money={money} settings={settings} confirmed={counts.confirmed} />
            </section>
          ) : null}
        </div>
      </div>
    </main>
  );
}
