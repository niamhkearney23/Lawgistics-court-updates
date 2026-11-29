import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckInHero, OverdueCheckIns } from "@/components/CheckIn";
import { FinancePanel } from "@/components/FinancePanel";
import { CalendarLegend, WeekCalendar } from "@/components/WeekCalendar";
import { WeekNav } from "@/components/WeekNav";
import { WeekSegments } from "@/components/ui/primitives";
import { requireLawyer } from "@/lib/auth";
import { buildWeek, cellKey, countStates } from "@/lib/blocks.ts";
import { checkInQueue } from "@/lib/checkin.ts";
import { fetchBlocks, fetchSettings } from "@/lib/data";
import { formatLongDate, formatWeekRange, greeting, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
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
  const unplanned = cells.filter((c) => c.state === "empty").length;
  const canPlan = cells.some((c) => c.planEditable);

  return (
    <main className="page">
      <header className="hero">
        <div className="hero__text">
          <p className="overline">{isThisWeek ? formatLongDate(today) : isFuture ? "Next week" : "Past week"}</p>
          <h1>{isThisWeek ? `${greeting(now)}, ${profile.display_name}` : formatWeekRange(monday)}</h1>
        </div>
        <div className="hero__progress">
          <p className="hero__progress-top">
            <span>
              <strong>{counts.confirmed}</strong> of {BLOCKS_PER_WEEK} blocks confirmed
            </span>
            <span>
              {[counts.missed ? `${counts.missed} missed` : "", counts.late ? `${counts.late} late` : ""].filter(Boolean).join(", ")}
            </span>
          </p>
          <WeekSegments cells={cells} />
        </div>
      </header>

      <div className="dash">
        <div className="dash__main">
          {isThisWeek ? <CheckInHero block={queue.current} moreToday={queue.moreToday} idle={queue.idle} /> : null}
          <OverdueCheckIns blocks={queue.overdue} />

          <section className="card" aria-labelledby="blocks-heading">
            <div className="card__head">
              <h2 id="blocks-heading">Week</h2>
              <WeekNav basePath="/week/" monday={monday} options={picker.options} prev={picker.prev} next={picker.next} />
            </div>
            <div className="card__body card__body--cal stack">
              <WeekCalendar
                cells={cells}
                hrefFor={(c) => (c.planEditable ? `/week/${monday}/plan#matter_${cellKey(c.date, c.slot)}` : null)}
              />
              <div className="row row--between">
                <CalendarLegend />
                {canPlan ? (
                  <Link className="link" href={`/week/${monday}/plan`}>
                    {unplanned > 0 ? `Plan ${unplanned} open ${unplanned === 1 ? "block" : "blocks"}` : "Edit plan"}
                  </Link>
                ) : null}
              </div>
            </div>
          </section>
        </div>

        <aside className="dash__side">
          <FinancePanel money={money} settings={settings} confirmed={counts.confirmed} />
        </aside>
      </div>
    </main>
  );
}
