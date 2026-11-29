import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { adminSaveBlocks } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { AppHeader } from "@/components/AppHeader";
import { BlockStrip } from "@/components/BlockStrip";
import { WeekPicker } from "@/components/WeekPicker";
import { requireAdmin } from "@/lib/auth";
import { buildWeek, cellKey, type Cell } from "@/lib/blocks.ts";
import { fetchBlocks, fetchLawyers } from "@/lib/data";
import { formatDayMonth, formatWeekRange, formatWeekdayLong, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Edit blocks" };

function statusValue(cell: Cell): string {
  if (cell.state === "confirmed") return "confirmed";
  if (cell.state === "late") return "late";
  return "unconfirmed";
}

export default async function AdminLawyerPage({ params }: { params: Promise<{ id: string; monday: string }> }) {
  const profile = await requireAdmin();
  const { id, monday: raw } = await params;
  const monday = parseMonday(raw);
  if (!monday || monday > latestMonday()) redirect("/admin");

  const supabase = await createClient();
  const lawyer = (await fetchLawyers(supabase)).find((l) => l.id === id);
  if (!lawyer) notFound();

  const rows = await fetchBlocks(supabase, monday, lawyer.id);
  const cells = buildWeek(monday, rows, klToday(), klMinutes());
  const picker = weekOptions(monday);

  const days: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 2) days.push(cells.slice(i, i + 2));

  return (
    <>
      <AppHeader profile={profile} current="overview" />
      <main className="page">
        <p>
          <Link href={`/admin/week/${monday}`}>Back to overview</Link>
        </p>
        <div className="page__head">
          <div className="stack">
            <p className="eyebrow">{formatWeekRange(monday)}</p>
            <h1>{lawyer.display_name}</h1>
          </div>
          <WeekPicker
            basePath={`/admin/lawyers/${lawyer.id}/`}
            monday={monday}
            options={picker.options}
            prev={picker.prev}
            next={picker.next}
          />
        </div>

        <BlockStrip cells={cells} />

        <section className="section" aria-labelledby="edit-heading">
          <h2 id="edit-heading">Correct blocks</h2>
          <p className="muted small">
            Changes are recorded in the audit log as admin corrections. A confirmed block with no confirmed matter uses
            the planned matter.
          </p>
          <ActionForm action={adminSaveBlocks} className="stack">
            <input type="hidden" name="lawyer_id" value={lawyer.id} />
            <input type="hidden" name="monday" value={monday} />
            {days.map((pair) => (
              <fieldset key={pair[0].date} className="stack" style={{ border: 0, margin: 0, padding: 0 }}>
                <legend className="label" style={{ padding: 0, marginBottom: "var(--space-2)" }}>
                  {formatWeekdayLong(pair[0].date)}, {formatDayMonth(pair[0].date)}
                </legend>
                {pair.map((cell) => {
                  const key = cellKey(cell.date, cell.slot);
                  return (
                    <div key={key} className="editor__block">
                      <span className="label">{cell.slot}</span>
                      <div className="field">
                        <label htmlFor={`planned_${key}`}>Planned matter</label>
                        <input
                          id={`planned_${key}`}
                          name={`planned_${key}`}
                          className="input input--matter"
                          defaultValue={cell.row?.planned_matter ?? ""}
                          maxLength={40}
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor={`confirmed_${key}`}>Confirmed matter</label>
                        <input
                          id={`confirmed_${key}`}
                          name={`confirmed_${key}`}
                          className="input input--matter"
                          defaultValue={cell.row?.confirmed_matter ?? ""}
                          maxLength={40}
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </div>
                      <div className="field field--wide">
                        <label htmlFor={`status_${key}`}>Status</label>
                        <select
                          id={`status_${key}`}
                          name={`status_${key}`}
                          className="select"
                          defaultValue={statusValue(cell)}
                        >
                          <option value="unconfirmed">Not confirmed</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="late">Confirmed late</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </fieldset>
            ))}
            <div className="row">
              <SubmitButton pendingLabel="Saving">Save corrections</SubmitButton>
            </div>
          </ActionForm>
        </section>
      </main>
    </>
  );
}
