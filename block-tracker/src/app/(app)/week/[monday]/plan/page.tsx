import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { savePlan } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { WeekNav } from "@/components/WeekNav";
import { StatusLabel } from "@/components/ui/primitives";
import { requireLawyer } from "@/lib/auth";
import { buildWeek, cellKey, type Cell } from "@/lib/blocks.ts";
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
    <main className="page page--medium">
      <div className="pagehead">
        <div className="pagehead__text">
          <p className="pagehead__eyebrow">Weekly plan</p>
          <h1>{formatWeekRange(monday)}</h1>
        </div>
        <WeekNav basePath="/week/" suffix="/plan" monday={monday} options={picker.options} prev={picker.prev} next={picker.next} />
      </div>
      <p className="pagehead__sub">
        Assign an iManage matter number to each block. A block stays editable until it is confirmed or its day has passed.
      </p>

      <ActionForm action={savePlan} className="stack">
        <input type="hidden" name="monday" value={monday} />
        <div className="card">
          {days.map((pair) => (
            <fieldset key={pair[0].date} className="plan__day">
              <legend className="plan__legend">
                {formatWeekdayLong(pair[0].date)}
                <span>
                  {formatDayMonth(pair[0].date)}
                  {pair[0].isToday ? <em> Today</em> : null}
                </span>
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
                          className="input input--mono"
                          defaultValue={cell.row?.planned_matter ?? ""}
                          placeholder="Matter number"
                          maxLength={40}
                          autoComplete="off"
                          autoCapitalize="characters"
                          spellCheck={false}
                        />
                      ) : (
                        <div id={id} className="plan__locked">
                          <span className="mono">{cell.matter ?? "No matter"}</span>
                          <StatusLabel state={cell.state} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
        {editable ? (
          <div className="savebar">
            <span className="muted">Changes apply when you save.</span>
            <SubmitButton pendingLabel="Saving">Save plan</SubmitButton>
          </div>
        ) : (
          <p className="muted">This week is closed for planning.</p>
        )}
      </ActionForm>
    </main>
  );
}
