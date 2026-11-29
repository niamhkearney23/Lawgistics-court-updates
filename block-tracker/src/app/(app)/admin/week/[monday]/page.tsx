import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { Exceptions } from "@/components/admin/Exceptions";
import { Heatmap } from "@/components/admin/Heatmap";
import { PerformanceTable } from "@/components/admin/PerformanceTable";
import { WeekNav } from "@/components/WeekNav";
import { EmptyState, Money, Progress } from "@/components/ui/primitives";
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
  const completion = t.elapsed > 0 ? (t.confirmed / t.elapsed) * 100 : 0;

  return (
    <main className="page page--wide">
      <div className="pagehead">
        <div className="pagehead__text">
          <p className="pagehead__eyebrow">{monday === picker.thisMonday ? "This week" : monday > picker.thisMonday ? "Next week" : "Past week"}</p>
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
          <section className="kpis" aria-label="Firm overview">
            <div className="card kpi">
              <p className="kpi__label">Estimated revenue</p>
              <p className="kpi__value"><Money value={t.estimatedRevenue} /></p>
              <p className="kpi__sub">From {t.confirmed} confirmed {t.confirmed === 1 ? "block" : "blocks"}. Not invoiced or collected.</p>
            </div>
            <div className="card kpi">
              <p className="kpi__label">Operating costs</p>
              <p className="kpi__value"><Money value={t.costs} /></p>
              <p className="kpi__sub">Weekly cost across {t.withSettings} {t.withSettings === 1 ? "lawyer" : "lawyers"}.</p>
            </div>
            <div className="card kpi">
              <p className="kpi__label">Estimated profit</p>
              <p className={`kpi__value ${t.profit > 0 ? "is-positive" : ""}`}><Money value={t.profit} /></p>
              <p className="kpi__sub">
                {t.profit < 0 ? `${formatRM(-t.profit)} to firm break-even. ` : ""}
                {t.pastBreakEven} of {t.withSettings} past break-even.
              </p>
            </div>
            <div className="card kpi">
              <p className="kpi__label">Block completion</p>
              <p className="kpi__value num">
                {t.confirmed}
                <span className="muted" style={{ fontWeight: 400 }}>/{t.elapsed}</span>
              </p>
              <Progress small value={completion} tone={completion >= 100 ? "success" : "accent"} label="Blocks confirmed of those due so far" />
              <p className="kpi__sub">
                Confirmed of blocks due so far. {t.capacity} in the week{t.missed ? `, ${t.missed} missed` : ""}{t.late ? `, ${t.late} late` : ""}.
              </p>
            </div>
          </section>

          <div className="admingrid">
            <div className="stack">
              <section className="card" aria-labelledby="heat-heading">
                <div className="card__head">
                  <h2 id="heat-heading">Blocks by lawyer</h2>
                  <p>AM and PM, Monday to Friday</p>
                </div>
                <div className="card__body">
                  <Heatmap rows={rows} monday={monday} today={today} />
                </div>
              </section>

              <section className="card" aria-labelledby="perf-heading">
                <div className="card__head" style={{ paddingBottom: "var(--lg-space-4)" }}>
                  <h2 id="perf-heading">Financial performance</h2>
                  <p>Estimates from confirmed blocks</p>
                </div>
                <PerformanceTable rows={rows} totals={t} monday={monday} />
              </section>
            </div>

            <section className="card" aria-labelledby="exc-heading">
              <div className="card__head" style={{ paddingBottom: "var(--lg-space-2)" }}>
                <h2 id="exc-heading">Needs attention</h2>
              </div>
              <Exceptions rows={rows} monday={monday} />
            </section>
          </div>
        </>
      )}
    </main>
  );
}
