import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { savePlan } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { PlanValue } from "@/components/PlanValue";
import { WeekNav } from "@/components/WeekNav";
import { PageHeading } from "@/components/ui/PageHeading";
import { StatusLabel } from "@/components/ui/primitives";
import { requireLawyer } from "@/lib/auth";
import { buildWeek, cellKey, type Cell } from "@/lib/blocks.ts";
import { slotLabel } from "@/lib/pace.ts";
import { fetchBlocks, fetchSettings } from "@/lib/data";
import { formatDayMonth, formatDayMonthLong, formatWeekdayLong, isoWeekNumber, klMinutes, klToday, latestMonday, parseMonday } from "@/lib/dates.ts";
import { settingsForWeek } from "@/lib/money.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Plan" };

export default async function PlanPage({ params }: { params: Promise<{ monday: string }> }) {
  const profile = await requireLawyer();
  const monday = parseMonday((await params).monday);
  if (!monday || monday > latestMonday()) redirect("/plan");

  const supabase = await createClient();
  const [rows, settingsRows] = await Promise.all([fetchBlocks(supabase, monday, profile.id), fetchSettings(supabase, profile.id)]);
  const cells = buildWeek(monday, rows, klToday(), klMinutes());
  const picker = weekOptions(monday);
  const editable = cells.some((c) => c.planEditable);
  const settings = settingsForWeek(settingsRows, monday);
  const done = cells.filter((c) => c.state === "confirmed" || c.state === "late").length;
  const upcoming = cells.filter((c) => c.planEditable);
  const slots = cells.map((c) => ({ key: cellKey(c.date, c.slot), label: slotLabel(c), kind: (c.state === "confirmed" || c.state === "late" ? "done" : c.planEditable ? "input" : "none") as "done" | "input" | "none" }));
  const filledNow = upcoming.filter((c) => c.row?.planned_matter).map((c) => cellKey(c.date, c.slot));

  const days: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 2) days.push(cells.slice(i, i + 2));

  return (
    <main className="page page--medium">
      <PageHeading
        eyebrow={`Plan · Week ${isoWeekNumber(monday)}`}
        title={`Week of ${formatDayMonthLong(monday)}`}
        lede="Assign an iManage matter number to each block. A block stays editable until it is confirmed or its day has passed."
      >
        <WeekNav basePath="/week/" suffix="/plan" monday={monday} options={picker.options} prev={picker.prev} next={picker.next} />
      </PageHeading>

      <ActionForm action={savePlan} className="plan">
        <input type="hidden" name="monday" value={monday} />
        {editable ? (
          <PlanValue variant="ledger" done={done} initialFilled={filledNow} editable={upcoming.length} settings={settings} slots={slots} />
        ) : null}
        {days.map((pair) => (
          <div key={pair[0].date} className="plan__day" role="group" aria-labelledby={`day-${pair[0].date}`}>
            <div className="plan__legend" id={`day-${pair[0].date}`}>
              {formatWeekdayLong(pair[0].date)}
              <span>
                {formatDayMonth(pair[0].date)}
                {pair[0].isToday ? <em> Today</em> : null}
              </span>
            </div>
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
          </div>
        ))}
        {editable ? (
          <div className="savebar">
            <PlanValue variant="bar" done={done} initialFilled={filledNow} editable={upcoming.length} settings={settings} slots={slots} />
            <SubmitButton className="btn" pendingLabel="Saving">
              Save plan
            </SubmitButton>
          </div>
        ) : (
          <p className="secondary" style={{ paddingTop: "var(--lg-4)" }}>
            This week is closed for planning.
          </p>
        )}
      </ActionForm>
    </main>
  );
}
