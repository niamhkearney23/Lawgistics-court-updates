import type { Metadata } from "next";
import Link from "next/link";
import { CheckInHero, OverdueCheckIns } from "@/components/CheckIn";
import { PageHeading } from "@/components/ui/PageHeading";
import { StatusLabel } from "@/components/ui/primitives";
import { requireLawyer } from "@/lib/auth";
import { buildWeek, countStates } from "@/lib/blocks.ts";
import { checkInQueue } from "@/lib/checkin.ts";
import { fetchBlocks } from "@/lib/data";
import { CHECK_IN_OPENS, currentMonday, formatClock, formatLongDate, klMinutes, klToday } from "@/lib/dates.ts";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Check-in" };
export const dynamic = "force-dynamic";

export default async function CheckInPage() {
  const profile = await requireLawyer();
  const monday = currentMonday();
  const today = klToday();
  const now = klMinutes();
  const supabase = await createClient();
  const cells = buildWeek(monday, await fetchBlocks(supabase, monday, profile.id), today, now);
  const queue = checkInQueue(cells, today, now);
  const todays = cells.filter((c) => c.isToday);

  return (
    <main className="page page--narrow">
      <PageHeading eyebrow={formatLongDate(today)} title="Check-in" />

      <div className="dash__lead" style={{ paddingBottom: "var(--lg-6)" }}>
        <CheckInHero block={queue.current} moreToday={queue.moreToday} idle={queue.idle} confirmedSoFar={countStates(cells).confirmed} />
        <OverdueCheckIns blocks={queue.overdue} defaultOpen={!queue.current} />
      </div>

      {todays.length ? (
        <section className="section" aria-labelledby="today-heading">
          <div className="section__head">
            <h2 id="today-heading">Today</h2>
          </div>
          <dl className="statement">
            {todays.map((c) => (
              <div key={c.slot} className="statement__row">
                <dt>
                  {c.slot} block
                  <small>
                    {c.state === "confirmed" || c.state === "late"
                      ? "Checked in"
                      : c.due
                        ? "Check-in open"
                        : `Check-in opens at ${formatClock(CHECK_IN_OPENS[c.slot])}`}
                  </small>
                </dt>
                <dd style={{ display: "grid", justifyItems: "end", gap: 2 }}>
                  <span className="mono">{c.matter ?? "Not planned"}</span>
                  <StatusLabel state={c.due ? "due" : c.state} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <p style={{ paddingTop: "var(--lg-4)" }}>
        <Link className="link" href="/week">
          Back to week
        </Link>
      </p>
    </main>
  );
}
