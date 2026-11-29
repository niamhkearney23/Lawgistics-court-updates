import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { Exceptions } from "@/components/admin/Exceptions";
import { Heatmap } from "@/components/admin/Heatmap";
import { PerformanceTable } from "@/components/admin/PerformanceTable";
import { WeekNav } from "@/components/WeekNav";
import { BreakEvenTrack, EmptyState, Money } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/auth";
import { fetchBlocks, fetchLawyers, fetchSettings } from "@/lib/data";
import { formatWeekRange, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
import { formatRM } from "@/lib/money.ts";
import { firmTotals, summariseLawyer } from "@/lib/summary.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminWeekPage({ params }: { params: Promise<{ monday: string }> }) {
  await requireAdmin();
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
  const rows = lawyers
    .filter((l) => l.active || blocks.some((b) => b.lawyer_id === l.id))
    .map((l) => summariseLawyer(l, monday, blocks, settingsRows, today, now));
  const t = firmTotals(rows);

  return (
    <main className="page page--wide">
      <div className="pagehead">
        <div className="pagehead__text">
          <p className="overline">{monday === picker.thisMonday ? "This week" : monday > picker.thisMonday ? "Next week" : "Past week"}</p>
          <h1>{formatWeekRange(monday)}</h1>
        </div>
        <WeekNav basePath="/admin/week/" monday={monday} options={picker.options} prev={picker.prev} next={picker.next} />
      </div>

      {rows.length === 0 ? (
        <div className="card">
          <EmptyState icon={<Users size={24} strokeWidth={1.5} />} title="No lawyers yet">
            <Link className="link" href="/admin/users">
              Create the first accounts
            </Link>
          </EmptyState>
        </div>
      ) : (
        <>
          <section className="card" aria-label="Firm overview">
            <div className="summary__metrics">
              <div className="kpi">
                <p className="overline">Estimated revenue</p>
                <p className="kpi__value"><Money value={t.estimatedRevenue} compact /></p>
                <p className="kpi__sub">{t.confirmed} confirmed {t.confirmed === 1 ? "block" : "blocks"}</p>
              </div>
              <div className="kpi">
                <p className="overline">Operating costs</p>
                <p className="kpi__value"><Money value={t.costs} compact /></p>
                <p className="kpi__sub">Weekly, {t.withSettings} {t.withSettings === 1 ? "lawyer" : "lawyers"}</p>
              </div>
              <div className="kpi">
                <p className="overline">Estimated contribution</p>
                <p className={`kpi__value ${t.profit > 0 ? "is-positive" : ""}`}><Money value={t.profit} compact /></p>
                <p className="kpi__sub">Revenue less costs</p>
              </div>
              <div className="kpi">
                <p className="overline">Blocks confirmed</p>
                <p className="kpi__value num">
                  {t.confirmed}
                  <small> / {t.elapsed} due</small>
                </p>
                <p className="kpi__sub">
                  {[t.missed ? `${t.missed} missed` : "None missed", t.late ? `${t.late} late` : ""].filter(Boolean).join(", ")}. {t.capacity} in the week.
                </p>
              </div>
            </div>
            <div className="summary__track">
              <div className="summary__track-head">
                <h2>Firm break-even</h2>
                <p>
                  {t.profit >= 0 && t.costs > 0 ? (
                    <>
                      <strong className="is-positive">Reached.</strong> {t.pastBreakEven} of {t.withSettings} lawyers past their own break-even.
                    </>
                  ) : (
                    <>
                      <strong className="num">{formatRM(-t.profit)}</strong> to go. {t.pastBreakEven} of {t.withSettings} lawyers past their own break-even.
                    </>
                  )}
                </p>
              </div>
              <BreakEvenTrack revenue={t.estimatedRevenue} cost={t.costs} fullWeek={t.fullWeekRevenue} />
            </div>
            <p className="card__foot">Estimated from confirmed blocks. Not invoiced revenue or payment collected.</p>
          </section>

          <div className="admingrid">
            <div className="stack">
              <section className="card" aria-labelledby="heat-heading">
                <div className="card__head">
                  <h2 id="heat-heading">Blocks by lawyer</h2>
                </div>
                <div className="card__body">
                  <Heatmap rows={rows} monday={monday} today={today} />
                </div>
              </section>

              <section className="card" aria-labelledby="perf-heading">
                <div className="card__head card__head--rule">
                  <h2 id="perf-heading">Performance by lawyer</h2>
                  <span className="overline">Estimate</span>
                </div>
                <PerformanceTable rows={rows} totals={t} monday={monday} />
              </section>
            </div>

            <Exceptions rows={rows} monday={monday} />
          </div>
        </>
      )}
    </main>
  );
}
