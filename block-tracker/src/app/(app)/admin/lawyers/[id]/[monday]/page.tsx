import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { adminSaveBlocks } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { FeeOverview, FeeStatement } from "@/components/Fees";
import { MilestoneRows } from "@/components/matters/MilestoneRows";
import { Planner, PlannerLegend } from "@/components/WeekCalendar";
import { WeekNav } from "@/components/WeekNav";
import { PageHeading } from "@/components/ui/PageHeading";
import { WeekSegments } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/auth";
import { cellKey, type Cell } from "@/lib/blocks.ts";
import { fetchBlocks, fetchEvents, fetchLawyers, fetchMatters, fetchMilestones, fetchSettings } from "@/lib/data";
import { withMatters } from "@/lib/fees.ts";
import { TIME_ZONE, formatDayMonth, formatDayMonthLong, formatWeekday, formatWeekdayLong, isoWeekNumber, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
import { BLOCKS_PER_WEEK } from "@/lib/money.ts";
import { summariseLawyer } from "@/lib/summary.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Lawyer" };

const ACTION_LABEL: Record<string, string> = {
  planned: "Planned",
  plan_changed: "Changed plan",
  confirmed: "Confirmed",
  confirmation_changed: "Changed confirmed matter",
  admin_correction: "Admin correction",
};

const stamp = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function statusValue(cell: Cell): string {
  if (cell.state === "confirmed") return "confirmed";
  if (cell.state === "late") return "late";
  return "unconfirmed";
}

export default async function AdminLawyerPage({ params }: { params: Promise<{ id: string; monday: string }> }) {
  await requireAdmin();
  const { id, monday: raw } = await params;
  const monday = parseMonday(raw);
  if (!monday || monday > latestMonday()) redirect("/admin");

  const supabase = await createClient();
  const lawyer = (await fetchLawyers(supabase)).find((l) => l.id === id);
  if (!lawyer) notFound();

  const [rows, settingsRows, events, matters, milestones] = await Promise.all([
    fetchBlocks(supabase, monday, lawyer.id),
    fetchSettings(supabase, lawyer.id),
    fetchEvents(supabase, lawyer.id),
    fetchMatters(supabase),
    fetchMilestones(supabase),
  ]);
  const today = klToday();
  const s = summariseLawyer(lawyer, monday, rows, settingsRows, withMatters(milestones, matters), today, klMinutes());
  const picker = weekOptions(monday);
  const phase = monday === picker.thisMonday ? "current" : monday > picker.thisMonday ? "future" : "past";
  const exceptions = [s.counts.missed ? `${s.counts.missed} missed` : "", s.counts.late ? `${s.counts.late} late` : ""].filter(Boolean).join(", ");

  return (
    <main className="page">
      <PageHeading
        eyebrow={
          <span className="crumbs">
            <Link href={`/admin/week/${monday}`}>Firm overview</Link>
            <span aria-hidden="true">/</span>
            <span>Week {isoWeekNumber(monday)}</span>
          </span>
        }
        title={lawyer.display_name}
        lede={`Week of ${formatDayMonthLong(monday)}`}
      >
        <WeekNav basePath={`/admin/lawyers/${lawyer.id}/`} monday={monday} options={picker.options} prev={picker.prev} next={picker.next} />
      </PageHeading>

      <section className="section section--ink finance" aria-label="Financial overview">
        {s.fees ? <FeeOverview fees={s.fees} pace={s.pace} phase={phase} /> : <p className="secondary">No weekly target applies to this week.</p>}
      </section>

      <div className="split">
        <div>
          <section className="section" aria-labelledby="blocks-heading">
            <div className="section__head">
              <h2 id="blocks-heading">Blocks</h2>
            </div>
            <div className="stack">
              <div className="progressline">
                <p className="progressline__top">
                  <span>
                    <strong>{s.counts.confirmed}</strong> of {BLOCKS_PER_WEEK} confirmed
                  </span>
                  <span>{exceptions}</span>
                </p>
                <WeekSegments cells={s.cells} />
              </div>
              <Planner cells={s.cells} hrefFor={(c) => `#block-${cellKey(c.date, c.slot)}`} />
              <PlannerLegend />
            </div>
          </section>

          {s.fees && (s.fees.dueOpen.length || s.overdue.length || s.fees.completed.length) ? (
            <section className="section" aria-labelledby="ms-heading">
              <div className="section__head">
                <h2 id="ms-heading">Milestones</h2>
                <span className="section__meta">Completing one here records it for the lawyer</span>
              </div>
              <MilestoneRows
                items={[...s.overdue, ...s.fees.dueOpen.filter((i) => !s.overdue.some((o) => o.id === i.id)), ...s.fees.completed]}
                today={today}
              />
            </section>
          ) : null}

          <section className="section" aria-labelledby="edit-heading">
            <div className="section__head">
              <h2 id="edit-heading">Correct blocks</h2>
              <span className="section__meta">Recorded in the audit log</span>
            </div>
            <ActionForm action={adminSaveBlocks}>
              <input type="hidden" name="lawyer_id" value={lawyer.id} />
              <input type="hidden" name="monday" value={monday} />
              <div>
                {s.cells.map((cell) => {
                  const key = cellKey(cell.date, cell.slot);
                  return (
                    <div key={key} id={`block-${key}`} className="editor__row" role="group" aria-label={`${formatWeekdayLong(cell.date)} ${cell.slot}`}>
                      <div className="editor__label">
                        {formatWeekday(cell.date)} {cell.slot}
                        <span>{formatDayMonth(cell.date)}</span>
                      </div>
                      <div className="field">
                        <label htmlFor={`planned_${key}`}>Planned matter</label>
                        <input id={`planned_${key}`} name={`planned_${key}`} className="input input--mono" defaultValue={cell.row?.planned_matter ?? ""} maxLength={40} autoComplete="off" spellCheck={false} />
                      </div>
                      <div className="field">
                        <label htmlFor={`confirmed_${key}`}>Confirmed matter</label>
                        <input id={`confirmed_${key}`} name={`confirmed_${key}`} className="input input--mono" defaultValue={cell.row?.confirmed_matter ?? ""} maxLength={40} autoComplete="off" spellCheck={false} />
                      </div>
                      <div className="field field--wide">
                        <label htmlFor={`status_${key}`}>Status</label>
                        <select id={`status_${key}`} name={`status_${key}`} className="select" defaultValue={statusValue(cell)}>
                          <option value="unconfirmed">Not confirmed</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="late">Confirmed late</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="savebar">
                <span>A confirmed block with no confirmed matter uses the planned matter.</span>
                <SubmitButton className="btn" pendingLabel="Saving">
                  Save corrections
                </SubmitButton>
              </div>
            </ActionForm>
          </section>
        </div>

        <aside className="split__aside">
          {s.fees && s.settings ? (
            <section className="section" aria-labelledby="statement-heading">
              <div className="section__head">
                <h2 id="statement-heading">Statement</h2>
                <span className="section__meta">Earned</span>
              </div>
              <FeeStatement fees={s.fees} settings={s.settings} />
            </section>
          ) : null}
          <section className="section" aria-labelledby="activity-heading">
            <div className="section__head">
              <h2 id="activity-heading">Recent activity</h2>
            </div>
            {events.length === 0 ? (
              <p className="secondary">No activity recorded yet.</p>
            ) : (
              <ul>
                {events.map((e) => (
                  <li key={e.id} className="activity__item">
                    <span>
                      {ACTION_LABEL[e.action] ?? e.action}
                      {e.new_row ? (
                        <span className="secondary" style={{ display: "block", fontSize: "var(--lg-t-13)" }}>
                          {formatWeekday(e.new_row.block_date)} {e.new_row.slot}
                          {e.new_row.confirmed_matter ?? e.new_row.planned_matter ? (
                            <>
                              {" · "}
                              <span className="mono">{e.new_row.confirmed_matter ?? e.new_row.planned_matter}</span>
                            </>
                          ) : null}
                        </span>
                      ) : null}
                    </span>
                    <time className="activity__time" dateTime={e.created_at}>
                      {stamp.format(new Date(e.created_at))}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
