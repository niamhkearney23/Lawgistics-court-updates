import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { BlockStrip } from "@/components/BlockStrip";
import { BreakEvenBar } from "@/components/BreakEvenBar";
import { CheckIns } from "@/components/CheckIns";
import { WeekPicker } from "@/components/WeekPicker";
import { requireLawyer } from "@/lib/auth";
import { buildWeek, countStates } from "@/lib/blocks.ts";
import { fetchBlocks, fetchSettings } from "@/lib/data";
import { formatWeekRange, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
import { BLOCKS_PER_WEEK, computeMoney, formatRM, settingsForWeek } from "@/lib/money.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "My week" };

export default async function WeekPage({ params }: { params: Promise<{ monday: string }> }) {
  const profile = await requireLawyer();
  const monday = parseMonday((await params).monday);
  if (!monday || monday > latestMonday()) redirect("/week");

  const supabase = await createClient();
  const [rows, settingsRows] = await Promise.all([
    fetchBlocks(supabase, monday, profile.id),
    fetchSettings(supabase, profile.id),
  ]);

  const cells = buildWeek(monday, rows, klToday(), klMinutes());
  const counts = countStates(cells);
  const settings = settingsForWeek(settingsRows, monday);
  const money = settings ? computeMoney(counts.confirmed, settings) : null;
  const picker = weekOptions(monday);
  const isThisWeek = monday === picker.thisMonday;
  const canPlan = cells.some((c) => c.planEditable);
  const unplanned = cells.filter((c) => c.state === "empty").length;

  return (
    <>
      <AppHeader profile={profile} current="week" />
      <main className="page">
        <div className="page__head">
          <div className="stack">
            <p className="eyebrow">{isThisWeek ? "This week" : "Week of"}</p>
            <h1>{formatWeekRange(monday)}</h1>
          </div>
          <WeekPicker basePath="/week/" monday={monday} options={picker.options} prev={picker.prev} next={picker.next} />
        </div>

        <CheckIns cells={cells} />

        <section className="section" aria-labelledby="blocks-heading">
          <div className="page__head">
            <h2 id="blocks-heading">Blocks</h2>
            <p className="small muted">
              <span className="mono">
                {counts.confirmed}/{BLOCKS_PER_WEEK}
              </span>{" "}
              confirmed
              {counts.late ? `, ${counts.late} late` : ""}
              {counts.missed ? `, ${counts.missed} missed` : ""}
            </p>
          </div>
          <BlockStrip cells={cells} />
          {canPlan ? (
            <div className="row">
              <Link className="button button--quiet" href={`/week/${monday}/plan`}>
                {unplanned > 0 ? `Plan ${unplanned} unplanned ${unplanned === 1 ? "block" : "blocks"}` : "Edit plan"}
              </Link>
            </div>
          ) : null}
        </section>

        <section className="section" aria-labelledby="money-heading">
          <h2 id="money-heading">Break-even</h2>
          {money ? (
            <div className="card stack">
              <BreakEvenBar money={money} />
              <dl className="figures">
                <div className="figure">
                  <dt>Cost</dt>
                  <dd>{formatRM(money.cost)}</dd>
                </div>
                <div className="figure">
                  <dt>Billed</dt>
                  <dd>
                    {formatRM(money.billed)}
                    <br />
                    <small>
                      {counts.confirmed} x {formatRM(settings!.block_value)}
                    </small>
                  </dd>
                </div>
                {money.inProfit ? (
                  <div className="figure figure--profit">
                    <dt>Profit</dt>
                    <dd>{formatRM(money.profit)}</dd>
                  </div>
                ) : (
                  <div className="figure">
                    <dt>To break-even</dt>
                    <dd>{formatRM(money.remaining)}</dd>
                  </div>
                )}
                {money.share !== null ? (
                  <div className="figure figure--profit">
                    <dt>Your share</dt>
                    <dd>
                      {formatRM(money.share)}
                      <br />
                      <small>{money.sharePercent}% of profit</small>
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          ) : (
            <p className="card muted">No money settings apply to this week.</p>
          )}
        </section>
      </main>
    </>
  );
}
