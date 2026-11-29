import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Exceptions } from "@/components/admin/Exceptions";
import { Heatmap } from "@/components/admin/Heatmap";
import { PerformanceTable } from "@/components/admin/PerformanceTable";
import { WeekNav } from "@/components/WeekNav";
import { PageHeading } from "@/components/ui/PageHeading";
import { BreakEvenTrack, Money } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/auth";
import { fetchBlocks, fetchLawyers, fetchSettings } from "@/lib/data";
import { formatDayMonthLong, formatLongDate, isoWeekNumber, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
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
  const isThisWeek = monday === picker.thisMonday;

  // Active lawyers, plus anyone inactive who still has blocks in this week.
  const rows = lawyers
    .filter((l) => l.active || blocks.some((b) => b.lawyer_id === l.id))
    .map((l) => summariseLawyer(l, monday, blocks, settingsRows, today, now));
  const t = firmTotals(rows);
  const reached = t.profit >= 0 && t.costs > 0;

  return (
    <main className="page">
      <PageHeading
        eyebrow="Firm overview"
        title={`Week of ${formatDayMonthLong(monday)}`}
        lede={isThisWeek ? `${formatLongDate(today)} · Week ${isoWeekNumber(monday)}` : `Week ${isoWeekNumber(monday)}`}
      >
        <WeekNav basePath="/admin/week/" monday={monday} options={picker.options} prev={picker.prev} next={picker.next} />
      </PageHeading>

      {rows.length === 0 ? (
        <section className="section section--ink">
          <div className="empty">
            <strong>No lawyers yet</strong>
            <p>
              <Link className="link" href="/admin/users">
                Create the first accounts
              </Link>
            </p>
          </div>
        </section>
      ) : (
        <>
          <section className="section section--ink" aria-label="Financial overview">
            <div className="figures figures--4">
              <div className="figure">
                <p className="eyebrow">Estimated revenue</p>
                <p className="kpi__value"><Money value={t.estimatedRevenue} compact /></p>
                <p className="figure__note">{t.confirmed} confirmed {t.confirmed === 1 ? "block" : "blocks"}</p>
              </div>
              <div className="figure">
                <p className="eyebrow">Operating costs</p>
                <p className="kpi__value"><Money value={t.costs} compact /></p>
                <p className="figure__note">Weekly, {t.withSettings} {t.withSettings === 1 ? "lawyer" : "lawyers"}</p>
              </div>
              <div className="figure">
                <p className="eyebrow">Estimated contribution</p>
                <p className={`kpi__value ${t.profit > 0 ? "is-positive" : ""}`}><Money value={t.profit} compact /></p>
                <p className="figure__note">Revenue less costs</p>
              </div>
              <div className="figure">
                <p className="eyebrow">Blocks confirmed</p>
                <p className="kpi__value figure__value" style={{ marginTop: 0 }}>
                  {t.confirmed}
                  <small>/ {t.elapsed} due</small>
                </p>
                <p className="figure__note">
                  {[t.missed ? `${t.missed} missed` : "None missed", t.late ? `${t.late} late` : ""].filter(Boolean).join(", ")}
                </p>
              </div>
            </div>

            <div className="milestone">
              <div className="milestone__line">
                <p className="finance__headline">
                  {reached ? "Firm break-even reached." : `${formatRM(-t.profit)} to firm break-even.`}
                </p>
                <p className="finance__caption num">
                  {t.pastBreakEven} of {t.withSettings} lawyers past their own break-even.
                </p>
              </div>
              <BreakEvenTrack revenue={t.estimatedRevenue} cost={t.costs} fullWeek={t.fullWeekRevenue} fullWeekProfit={t.fullWeekProfit} />
              <p className="footnote">Estimated from confirmed blocks. Not invoiced revenue or payment collected.</p>
            </div>
          </section>

          <div className="split">
            <div>
              <section className="section" aria-labelledby="heat-heading">
                <div className="section__head">
                  <h2 id="heat-heading">Blocks</h2>
                  <span className="section__meta">{t.confirmed} of {t.capacity} confirmed</span>
                </div>
                <Heatmap rows={rows} monday={monday} today={today} />
              </section>

              <section className="section" aria-labelledby="perf-heading">
                <div className="section__head">
                  <h2 id="perf-heading">Performance by lawyer</h2>
                  <span className="section__meta">Estimate</span>
                </div>
                <PerformanceTable rows={rows} totals={t} monday={monday} />
              </section>
            </div>
            <aside className="split__aside">
              <Exceptions rows={rows} monday={monday} />
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
