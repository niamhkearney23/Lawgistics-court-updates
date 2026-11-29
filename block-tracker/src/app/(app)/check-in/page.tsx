import type { Metadata } from "next";
import Link from "next/link";
import { CheckInHero, OverdueCheckIns } from "@/components/CheckIn";
import { StatusLabel } from "@/components/ui/primitives";
import { requireLawyer } from "@/lib/auth";
import { buildWeek } from "@/lib/blocks.ts";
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
      <div className="pagehead__text">
        <p className="pagehead__eyebrow">{formatLongDate(today)}</p>
        <h1>Check-in</h1>
      </div>

      <CheckInHero block={queue.current} moreToday={queue.moreToday} idle={queue.idle} />
      <OverdueCheckIns blocks={queue.overdue} defaultOpen={!queue.current} />

      {todays.length ? (
        <section className="card" aria-labelledby="today-heading">
          <div className="card__head">
            <h2 id="today-heading">Today</h2>
          </div>
          <dl className="card__body statlist" style={{ marginTop: 0, borderTop: 0, paddingTop: 4 }}>
            {todays.map((c) => (
              <div key={c.slot}>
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

      <p>
        <Link className="link" href="/week">
          Back to week
        </Link>
      </p>
    </main>
  );
}
