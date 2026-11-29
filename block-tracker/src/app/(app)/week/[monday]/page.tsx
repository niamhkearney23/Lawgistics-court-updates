import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckInHero, OverdueCheckIns } from "@/components/CheckIn";
import { FeeOverview, FeeStatement } from "@/components/Fees";
import { DecideRows, PullForwardRows } from "@/components/matters/DecideRows";
import { MilestoneRows } from "@/components/matters/MilestoneRows";
import { Planner, PlannerLegend } from "@/components/WeekCalendar";
import { WeekNav } from "@/components/WeekNav";
import { PageHeading } from "@/components/ui/PageHeading";
import { WeekSegments } from "@/components/ui/primitives";
import { requireLawyer } from "@/lib/auth";
import { buildWeek, cellKey, countStates } from "@/lib/blocks.ts";
import { checkInQueue } from "@/lib/checkin.ts";
import {
  fetchBlocks,
  fetchMatters,
  fetchMilestones,
  fetchSettings,
} from "@/lib/data";
import {
  formatDayMonthLong,
  formatLongDate,
  greeting,
  isoWeekNumber,
  klMinutes,
  klToday,
  latestMonday,
  parseMonday,
} from "@/lib/dates.ts";
import {
  feePace,
  overdueItems,
  triage,
  weekFees,
  withMatters,
} from "@/lib/fees.ts";
import { BLOCKS_PER_WEEK, settingsForWeek } from "@/lib/money.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Week" };

export default async function WeekPage({
  params,
}: {
  params: Promise<{ monday: string }>;
}) {
  const profile = await requireLawyer();
  const monday = parseMonday((await params).monday);
  if (!monday || monday > latestMonday()) redirect("/week");

  const supabase = await createClient();
  const [rows, settingsRows, matters, milestones] = await Promise.all([
    fetchBlocks(supabase, monday, profile.id),
    fetchSettings(supabase, profile.id),
    fetchMatters(supabase),
    fetchMilestones(supabase),
  ]);

  const today = klToday();
  const now = klMinutes();
  const cells = buildWeek(monday, rows, today, now);
  const counts = countStates(cells);
  const settings = settingsForWeek(settingsRows, monday);
  const items = withMatters(milestones, matters);
  const fees = settings
    ? weekFees(items, monday, settings.weekly_target)
    : null;
  const pace = fees ? feePace(fees, monday, today) : null;
  const picker = weekOptions(monday);
  const isThisWeek = monday === picker.thisMonday;
  const isFuture = monday > picker.thisMonday;
  const phase = isThisWeek ? "current" : isFuture ? "future" : "past";
  const queue = checkInQueue(cells, today, now);
  const unplanned = cells.filter((c) => c.state === "empty").length;
  const canPlan = cells.some((c) => c.planEditable);
  const hasLead = isThisWeek || queue.overdue.length > 0;
  const perfect = counts.confirmed === BLOCKS_PER_WEEK && counts.late === 0;
  const exceptions = [
    counts.missed ? `${counts.missed} missed` : "",
    counts.late ? `${counts.late} late` : "",
  ]
    .filter(Boolean)
    .join(", ");

  // What to do: anything overdue from earlier, then what is due this week.
  const sorted = phase === "past" ? null : triage(items, monday, today);
  const dueList = sorted?.earns ?? [];
  const overdue = dueList.filter(
    (i) => i.due_date !== null && i.due_date < today,
  );

  return (
    <main className="page">
      <PageHeading
        className="heading hero"
        eyebrow={
          isThisWeek
            ? `${greeting(now)}, ${profile.display_name}`
            : isFuture
              ? "Next week"
              : "Past week"
        }
        title={`Week of ${formatDayMonthLong(monday)}`}
        lede={
          isThisWeek
            ? `${formatLongDate(today)} · Week ${isoWeekNumber(monday)}`
            : `Week ${isoWeekNumber(monday)}`
        }
      >
        <WeekNav
          basePath="/week/"
          monday={monday}
          options={picker.options}
          prev={picker.prev}
          next={picker.next}
        />
      </PageHeading>

      <div className="dash">
        <div className="dash__col">
          <section
            className="section section--ink dash__finance finance"
            aria-labelledby="finance-heading"
          >
            <h2 id="finance-heading" className="visually-hidden">
              Fees against target
            </h2>
            {fees ? (
              <FeeOverview fees={fees} pace={pace} phase={phase} />
            ) : (
              <p className="secondary">
                No weekly target applies to this week.
              </p>
            )}
          </section>

          {phase !== "past" ? (
            <section
              className="section dash__due"
              aria-labelledby="due-heading"
            >
              <div className="section__head">
                <h2 id="due-heading">
                  Due{overdue.length ? " and overdue" : " this week"}
                </h2>
                <Link className="link" href="/matters">
                  All matters
                </Link>
              </div>
              <MilestoneRows
                items={dueList}
                today={today}
                empty="Nothing is due. Check Matters for what is coming up."
              />
            </section>
          ) : null}

          {sorted && sorted.decide.length ? (
            <section
              className="section dash__due"
              aria-labelledby="decide-heading"
            >
              <div className="section__head">
                <h2 id="decide-heading">No fee: decide</h2>
                <span className="section__meta">{sorted.decide.length}</span>
              </div>
              <p className="secondary small">
                A deadline with no fee takes a block and earns nothing. Do it,
                move it, or hand it on.
              </p>
              <DecideRows items={sorted.decide} today={today} />
            </section>
          ) : null}

          {sorted && sorted.pullForward.length ? (
            <section className="section" aria-labelledby="pull-heading">
              <div className="section__head">
                <h2 id="pull-heading">Fees with no deadline</h2>
                <span className="section__meta">
                  RM {sorted.pullForwardFees.toLocaleString("en-MY")} waiting
                </span>
              </div>
              <p className="secondary small">
                {fees && fees.gap > 0
                  ? `What is due falls RM ${fees.gap.toLocaleString("en-MY")} short of the target. These could make up the difference.`
                  : "Nothing forces these this week. Use a spare block to bring one forward."}
              </p>
              <PullForwardRows items={sorted.pullForward} />
            </section>
          ) : null}

          <section
            className="section dash__blocks"
            aria-labelledby="blocks-heading"
          >
            <div className="section__head">
              <h2 id="blocks-heading">Blocks</h2>
              {canPlan ? (
                <Link className="link" href={`/week/${monday}/plan`}>
                  {unplanned > 0
                    ? `Plan ${unplanned} open ${unplanned === 1 ? "block" : "blocks"}`
                    : "Edit plan"}
                </Link>
              ) : null}
            </div>
            <div className="stack">
              <div className="progressline">
                <p className="progressline__top">
                  <span>
                    <strong>{counts.confirmed}</strong> of {BLOCKS_PER_WEEK}{" "}
                    confirmed
                  </span>
                  <span
                    className={perfect ? "is-positive" : undefined}
                    style={perfect ? { fontWeight: 500 } : undefined}
                  >
                    {perfect ? "Perfect week" : exceptions}
                  </span>
                </p>
                <WeekSegments cells={cells} />
              </div>
              <Planner
                cells={cells}
                hrefFor={(c) =>
                  c.due && c.isToday
                    ? "/check-in"
                    : c.planEditable
                      ? `/week/${monday}/plan#matter_${cellKey(c.date, c.slot)}`
                      : null
                }
              />
              <PlannerLegend />
            </div>
          </section>
        </div>

        <div className="dash__col dash__col--side">
          {hasLead ? (
            <div className="dash__lead">
              {isThisWeek ? (
                <CheckInHero
                  block={queue.current}
                  moreToday={queue.moreToday}
                  idle={queue.idle}
                  confirmedSoFar={counts.confirmed}
                />
              ) : null}
              <OverdueCheckIns blocks={queue.overdue} />
            </div>
          ) : null}
          {fees && settings ? (
            <section
              className="section dash__statement"
              aria-labelledby="statement-heading"
            >
              <div className="section__head">
                <h2 id="statement-heading">Statement</h2>
                <span className="section__meta">Earned</span>
              </div>
              <FeeStatement fees={fees} settings={settings} />
            </section>
          ) : null}
          {fees && fees.completed.length ? (
            <section
              className="section dash__earned"
              aria-labelledby="earned-heading"
            >
              <div className="section__head">
                <h2 id="earned-heading">Completed this week</h2>
              </div>
              <MilestoneRows items={fees.completed} today={today} />
            </section>
          ) : null}
        </div>
      </div>
    </main>
  );
}
