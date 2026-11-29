import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { MiniStrip, StripLegend } from "@/components/BlockStrip";
import { BreakEvenBar } from "@/components/BreakEvenBar";
import { WeekPicker } from "@/components/WeekPicker";
import { requireAdmin } from "@/lib/auth";
import { buildWeek, countStates } from "@/lib/blocks.ts";
import { fetchBlocks, fetchLawyers, fetchSettings } from "@/lib/data";
import { formatWeekRange, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
import { BLOCKS_PER_WEEK, computeMoney, formatPercent, formatRM, settingsForWeek } from "@/lib/money.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminWeekPage({ params }: { params: Promise<{ monday: string }> }) {
  const profile = await requireAdmin();
  const monday = parseMonday((await params).monday);
  if (!monday || monday > latestMonday()) redirect("/admin");

  const supabase = await createClient();
  const [lawyers, blocks, settingsRows] = await Promise.all([
    fetchLawyers(supabase),
    fetchBlocks(supabase, monday),
    fetchSettings(supabase),
  ]);
  const today = klToday();
  const now = klMinutes();
  const picker = weekOptions(monday);

  // Active lawyers, plus anyone inactive who still has blocks in this week.
  const shown = lawyers.filter((l) => l.active || blocks.some((b) => b.lawyer_id === l.id));

  return (
    <>
      <AppHeader profile={profile} current="overview" wide />
      <main className="page page--wide">
        <div className="page__head">
          <div className="stack">
            <p className="eyebrow">{monday === picker.thisMonday ? "This week" : "Week of"}</p>
            <h1>{formatWeekRange(monday)}</h1>
          </div>
          <WeekPicker
            basePath="/admin/week/"
            monday={monday}
            options={picker.options}
            prev={picker.prev}
            next={picker.next}
          />
        </div>

        {shown.length === 0 ? (
          <p className="card muted">
            No lawyer accounts yet. <Link href="/admin/users">Create accounts</Link>
          </p>
        ) : (
          <>
            <StripLegend />
            <div className="board">
              {shown.map((lawyer) => {
                const cells = buildWeek(
                  monday,
                  blocks.filter((b) => b.lawyer_id === lawyer.id),
                  today,
                  now,
                );
                const counts = countStates(cells);
                const settings = settingsForWeek(
                  settingsRows.filter((s) => s.lawyer_id === lawyer.id),
                  monday,
                );
                const money = settings ? computeMoney(counts.confirmed, settings) : null;
                return (
                  <article key={lawyer.id} className="card board__card" aria-labelledby={`lawyer-${lawyer.id}`}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <h2 id={`lawyer-${lawyer.id}`}>{lawyer.display_name}</h2>
                      {lawyer.active ? null : <span className="tag tag--quiet">Inactive</span>}
                    </div>
                    <MiniStrip cells={cells} />
                    <dl className="stats">
                      <div>
                        <dt>Confirmed</dt>
                        <dd>
                          {counts.confirmed}/{BLOCKS_PER_WEEK}
                        </dd>
                      </div>
                      <div>
                        <dt>Missed</dt>
                        <dd className={counts.missed ? "is-missed" : undefined}>{counts.missed}</dd>
                      </div>
                      <div>
                        <dt>Late check-ins</dt>
                        <dd className={counts.late ? "is-late" : undefined}>{counts.late}</dd>
                      </div>
                      <div>
                        <dt>Break-even</dt>
                        <dd>{money ? formatPercent(money.breakEvenPercent) : "No settings"}</dd>
                      </div>
                      <div>
                        <dt>Billed</dt>
                        <dd>{money ? formatRM(money.billed) : "No settings"}</dd>
                      </div>
                      <div>
                        <dt>Profit</dt>
                        <dd className={money?.inProfit ? "is-profit" : undefined}>
                          {money ? (money.inProfit ? formatRM(money.profit) : "Not yet") : "No settings"}
                        </dd>
                      </div>
                    </dl>
                    {money ? <BreakEvenBar money={money} small /> : null}
                    <Link className="button button--quiet button--small" href={`/admin/lawyers/${lawyer.id}/${monday}`}>
                      View and edit blocks
                    </Link>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </main>
    </>
  );
}
