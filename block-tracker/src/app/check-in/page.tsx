import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { CheckIns } from "@/components/CheckIns";
import { requireLawyer } from "@/lib/auth";
import { buildWeek } from "@/lib/blocks.ts";
import { fetchBlocks } from "@/lib/data";
import { CHECK_IN_OPENS, currentMonday, isoWeekday, klMinutes, klToday } from "@/lib/dates.ts";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Check-in" };
export const dynamic = "force-dynamic";

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export default async function CheckInPage() {
  const profile = await requireLawyer();
  const monday = currentMonday();
  const today = klToday();
  const supabase = await createClient();
  const rows = await fetchBlocks(supabase, monday, profile.id);
  const cells = buildWeek(monday, rows, today, klMinutes());
  const anyDue = cells.some((c) => c.due);
  const weekend = isoWeekday(today) > 5;

  return (
    <>
      <AppHeader profile={profile} current="checkin" />
      <main className="page">
        <div className="stack">
          <p className="eyebrow">Check-in</p>
          <h1>{anyDue ? "Confirm your blocks" : "Nothing to confirm"}</h1>
        </div>
        <CheckIns cells={cells} />
        {anyDue ? null : (
          <p className="card muted">
            {weekend
              ? "Every block this week is confirmed. The next week starts on Monday."
              : `You are up to date. The AM check-in opens at ${clock(CHECK_IN_OPENS.AM)} and the PM check-in at ${clock(CHECK_IN_OPENS.PM)}.`}
          </p>
        )}
        <p>
          <Link href="/week">Back to my week</Link>
        </p>
      </main>
    </>
  );
}
