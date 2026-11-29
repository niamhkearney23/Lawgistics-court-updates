import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Exceptions } from "@/components/admin/Exceptions";
import { Heatmap } from "@/components/admin/Heatmap";
import { PerformanceTable } from "@/components/admin/PerformanceTable";
import { WeekNav } from "@/components/WeekNav";
import { PageHeading } from "@/components/ui/PageHeading";
import { Money, TargetTrack } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/auth";
import {
  fetchBlocks,
  fetchLawyers,
  fetchMatters,
  fetchMilestones,
  fetchSettings,
} from "@/lib/data";
import { overdueItems, withMatters } from "@/lib/fees.ts";
import {
  addDays,
  formatDayMonthLong,
  formatLongDate,
  isoWeekNumber,
  klMinutes,
  klToday,
  latestMonday,
  parseMonday,
} from "@/lib/dates.ts";
import { formatRM } from "@/lib/money.ts";
import { firmTotals, summariseLawyer } from "@/lib/summary.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminWeekPage({
  params,
}: {
  params: Promise<{ monday: string }>;
}) {
  await requireAdmin();
  const monday = parseMonday((await params).monday);
  if (!monday || monday > latestMonday()) redirect("/admin");

  const supabase = await createClient();
  const [lawyers, blocks, settingsRows, matters, milestones] =
    await Promise.all([
      fetchLawyers(supabase),
      fetchBlocks(supabase, monday),
      fetchSettings(supabase),
      fetchMatters(supabase),
      fetchMilestones(supabase),
    ]);
  const items = withMatters(milestones, matters);
  const today = klToday();
  const now = klMinutes();
  const picker = weekOptions(monday);
  const isThisWeek = monday === picker.thisMonday;

  // Active lawyers, plus anyone inactive who still has blocks in this week.
  const rows = lawyers
    .filter((l) => l.active || blocks.some((b) => b.lawyer_id === l.id))
    .map((l) =>
      summariseLawyer(l, monday, blocks, settingsRows, items, today, now),
    );
  const nameOf = new Map(lawyers.map((l) => [l.id, l.display_name]));
  const undecided = items
    .filter(
      (i) =>
        !i.completed_on &&
        !i.decision &&
        i.fee_amount <= 0 &&
        i.due_date &&
        i.due_date >= today &&
        i.due_date <= addDays(monday, 6),
    )
    .map((i) => ({
      ...i,
      lawyerName: nameOf.get(i.lawyer_id ?? "") ?? "Unassigned",
    }));
  const overdue = overdueItems(items, today).map((i) => ({
    ...i,
    lawyerName: nameOf.get(i.lawyer_id ?? "") ?? "Unassigned",
  }));
  const t = firmTotals(rows);
  const reached = t.target > 0 && t.earned >= t.target;

  return (
    <main className="page">
      <PageHeading
        eyebrow="Firm overview"
        title={`Week of ${formatDayMonthLong(monday)}`}
        lede={
          isThisWeek
            ? `${formatLongDate(today)} · Week ${isoWeekNumber(monday)}`
            : `Week ${isoWeekNumber(monday)}`
        }
      >
        <WeekNav
          basePath="/admin/week/"
          monday={monday}
          options={picker.options}
          prev={picker.prev}
          next={picker.next}
        />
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
          <section
            className="section section--ink"
            aria-label="Fees against target"
          >
            <div className="figures figures--4">
              <div className="figure">
                <p className="eyebrow">Fees earned</p>
                <p className="kpi__value">
                  <Money value={t.earned} compact />
                </p>
                <p className="figure__note">Milestones completed this week</p>
              </div>
              <div className="figure">
                <p className="eyebrow">Weekly targets</p>
                <p className="kpi__value">
                  <Money value={t.target} compact />
                </p>
                <p className="figure__note">
                  {t.withSettings} {t.withSettings === 1 ? "lawyer" : "lawyers"}
                </p>
              </div>
              <div className="figure">
                <p className="eyebrow">Due this week</p>
                <p className="kpi__value">
                  <Money value={t.dueOpenFees} compact />
                </p>
                <p className="figure__note">Open milestones, not yet earned</p>
              </div>
              <div className="figure">
                <p className="eyebrow">Blocks confirmed</p>
                <p
                  className="kpi__value figure__value"
                  style={{ marginTop: 0 }}
                >
                  {t.confirmed}
                  <small>/ {t.elapsed} due</small>
                </p>
                <p className="figure__note">
                  {[
                    t.missed ? `${t.missed} missed` : "None missed",
                    t.late ? `${t.late} late` : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
            </div>

            <div className="milestone">
              <div className="milestone__line">
                <p className="finance__headline">
                  {reached
                    ? "The firm has reached its target."
                    : `${formatRM(t.target - t.earned).replace(".00", "")} to the firm target.`}
                </p>
                <p className="finance__caption num">
                  {t.reached} of {t.withSettings} lawyers have reached their own
                  target.
                </p>
              </div>
              <TargetTrack
                earned={t.earned}
                dueOpen={t.dueOpenFees}
                target={t.target}
              />
              <p className="footnote">
                Fees are earned when a milestone in a fee agreement is
                completed. Not invoiced and not collected.
              </p>
            </div>
          </section>

          <div className="split">
            <div>
              <section className="section" aria-labelledby="heat-heading">
                <div className="section__head">
                  <h2 id="heat-heading">Blocks</h2>
                  <span className="section__meta">
                    {t.confirmed} of {t.capacity} confirmed
                  </span>
                </div>
                <Heatmap rows={rows} monday={monday} today={today} />
              </section>

              <section className="section" aria-labelledby="perf-heading">
                <div className="section__head">
                  <h2 id="perf-heading">Fees by lawyer</h2>
                  <span className="section__meta">Earned</span>
                </div>
                <PerformanceTable rows={rows} totals={t} monday={monday} />
              </section>
            </div>
            <aside className="split__aside">
              <Exceptions
                rows={rows}
                monday={monday}
                overdue={overdue}
                undecided={undecided}
                today={today}
              />
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
