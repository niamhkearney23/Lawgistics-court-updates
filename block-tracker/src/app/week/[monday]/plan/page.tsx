import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { savePlan } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { AppHeader } from "@/components/AppHeader";
import { WeekPicker } from "@/components/WeekPicker";
import { requireLawyer } from "@/lib/auth";
import { STATE_LABEL, buildWeek, cellKey, type Cell } from "@/lib/blocks.ts";
import { fetchBlocks } from "@/lib/data";
import { formatDayMonth, formatWeekRange, formatWeekdayLong, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Plan" };

export default async function PlanPage({ params }: { params: Promise<{ monday: string }> }) {
  const profile = await requireLawyer();
  const monday = parseMonday((await params).monday);
  if (!monday || monday > latestMonday()) redirect("/plan");

  const supabase = await createClient();
  const rows = await fetchBlocks(supabase, monday, profile.id);
  const cells = buildWeek(monday, rows, klToday(), klMinutes());
  const picker = weekOptions(monday);
  const editable = cells.some((c) => c.planEditable);

  const days: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 2) days.push(cells.slice(i, i + 2));

  return (
    <>
      <AppHeader profile={profile} current="plan" />
      <main className="page">
        <div className="page__head">
          <div className="stack">
            <p className="eyebrow">Weekly plan</p>
            <h1>{formatWeekRange(monday)}</h1>
          </div>
          <WeekPicker
            basePath="/week/"
            suffix="/plan"
            monday={monday}
            options={picker.options}
            prev={picker.prev}
            next={picker.next}
          />
        </div>

        <p className="muted">
          Enter the iManage matter number for each block. You can change a block until it is confirmed or its day has
          passed.
        </p>

        <ActionForm action={savePlan} className="plan">
          <input type="hidden" name="monday" value={monday} />
          {days.map((pair) => (
            <fieldset key={pair[0].date} className="plan__day" style={{ border: 0, margin: 0, padding: 0 }}>
              <legend className="label" style={{ padding: 0, marginBottom: "var(--space-2)" }}>
                {formatWeekdayLong(pair[0].date)}, {formatDayMonth(pair[0].date)}
                {pair[0].isToday ? " (today)" : ""}
              </legend>
              <div className="plan__slots">
                {pair.map((cell) => {
                  const id = `matter_${cellKey(cell.date, cell.slot)}`;
                  return (
                    <div key={cell.slot} className="field">
                      <label htmlFor={id}>{cell.slot}</label>
                      {cell.planEditable ? (
                        <input
                          id={id}
                          name={id}
                          className="input input--matter"
                          defaultValue={cell.row?.planned_matter ?? ""}
                          maxLength={40}
                          autoComplete="off"
                          autoCapitalize="characters"
                          spellCheck={false}
                        />
                      ) : (
                        <>
                          <input id={id} className="input input--matter" value={cell.matter ?? ""} disabled readOnly />
                          <span className="field__hint">{STATE_LABEL[cell.state]}</span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {editable ? (
            <div className="row">
              <SubmitButton pendingLabel="Saving">Save plan</SubmitButton>
              <Link className="button button--quiet" href={`/week/${monday}`}>
                Back to week
              </Link>
            </div>
          ) : (
            <p className="muted">
              This week can no longer be planned. <Link href={`/week/${monday}`}>Back to week</Link>
            </p>
          )}
        </ActionForm>
      </main>
    </>
  );
}
