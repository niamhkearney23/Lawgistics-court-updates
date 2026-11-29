import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { savePlan } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { PlanCoverage } from "@/components/PlanCoverage";
import { WeekNav } from "@/components/WeekNav";
import { PageHeading } from "@/components/ui/PageHeading";
import { StatusLabel } from "@/components/ui/primitives";
import { requireLawyer } from "@/lib/auth";
import { buildWeek, cellKey, type Cell } from "@/lib/blocks.ts";
import { fetchBlocks, fetchMatters, fetchMilestones } from "@/lib/data";
import {
  formatDayMonth,
  formatDayMonthLong,
  formatWeekdayLong,
  isoWeekNumber,
  klMinutes,
  klToday,
  latestMonday,
  parseMonday,
} from "@/lib/dates.ts";
import { triage, withMatters } from "@/lib/fees.ts";
import { createClient } from "@/lib/supabase/server";
import { weekOptions } from "@/lib/weeks.ts";

export const metadata: Metadata = { title: "Plan" };

export default async function PlanPage({
  params,
}: {
  params: Promise<{ monday: string }>;
}) {
  const profile = await requireLawyer();
  const monday = parseMonday((await params).monday);
  if (!monday || monday > latestMonday()) redirect("/plan");

  const supabase = await createClient();
  const [rows, matters, milestones] = await Promise.all([
    fetchBlocks(supabase, monday, profile.id),
    fetchMatters(supabase),
    fetchMilestones(supabase),
  ]);
  const today = klToday();
  const cells = buildWeek(monday, rows, today, klMinutes());
  const picker = weekOptions(monday);
  const editable = cells.some((c) => c.planEditable);

  // What the plan should be built around: milestones overdue from before, and those due this week.
  const items = withMatters(milestones, matters);
  const sorted = triage(items, monday, today);
  const dueItems = sorted.earns;
  const undecided = sorted.decide.length;
  const doneMatters = cells
    .filter((c) => c.state === "confirmed" || c.state === "late")
    .map((c) => c.row?.confirmed_matter ?? c.row?.planned_matter ?? "");
  const initialMatters = cells
    .filter((c) => c.planEditable && c.row?.planned_matter)
    .map((c) => c.row!.planned_matter!);

  const days: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 2) days.push(cells.slice(i, i + 2));

  return (
    <main className="page page--medium">
      <PageHeading
        eyebrow={`Plan · Week ${isoWeekNumber(monday)}`}
        title={`Week of ${formatDayMonthLong(monday)}`}
        lede="Give each block a matter, starting with the milestones that are due. A block stays editable until it is confirmed or its day has passed."
      >
        <WeekNav
          basePath="/week/"
          suffix="/plan"
          monday={monday}
          options={picker.options}
          prev={picker.prev}
          next={picker.next}
        />
      </PageHeading>
      {undecided > 0 ? (
        <p className="secondary small">
          {undecided} no-fee{" "}
          {undecided === 1 ? "deadline needs" : "deadlines need"} a decision
          before it gets a block.{" "}
          <Link className="link" href={`/week/${monday}#decide-heading`}>
            Decide
          </Link>
        </p>
      ) : null}

      <datalist id="my-matters">
        {matters
          .filter((m) => m.status === "open")
          .map((m) => (
            <option key={m.id} value={m.matter_no}>
              {m.title}
            </option>
          ))}
      </datalist>

      <ActionForm action={savePlan} className="plan">
        <input type="hidden" name="monday" value={monday} />
        {editable ? (
          <PlanCoverage
            variant="ledger"
            items={dueItems}
            doneMatters={doneMatters}
            initialMatters={initialMatters}
            today={today}
          />
        ) : null}
        {days.map((pair) => (
          <div
            key={pair[0].date}
            className="plan__day"
            role="group"
            aria-labelledby={`day-${pair[0].date}`}
          >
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
                        list="my-matters"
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
                        <span className="mono">
                          {cell.matter ?? "No matter"}
                        </span>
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
            <PlanCoverage
              variant="bar"
              items={dueItems}
              doneMatters={doneMatters}
              initialMatters={initialMatters}
              today={today}
            />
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
