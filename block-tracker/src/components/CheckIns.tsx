import { confirmBlock } from "@/app/actions";
import type { Cell } from "@/lib/blocks.ts";
import { formatDayMonth, formatWeekdayLong } from "@/lib/dates.ts";
import { ActionForm, SubmitButton } from "./ActionForm";

/** One card per block that is waiting for a check-in. Pre-filled from the plan. */
export function CheckIns({ cells }: { cells: Cell[] }) {
  const due = cells.filter((c) => c.due);
  if (due.length === 0) return null;

  return (
    <section className="section" aria-labelledby="checkins-heading">
      <h2 id="checkins-heading">{due.length === 1 ? "Check-in due" : `${due.length} check-ins due`}</h2>
      {due.map((cell) => {
        const late = !cell.isToday;
        const id = `matter-${cell.date}-${cell.slot}`;
        const planned = cell.row?.planned_matter ?? "";
        return (
          <div key={id} className={late ? "checkin checkin--late" : "checkin"}>
            <div className="row">
              <h3>
                {cell.isToday ? "Today" : formatWeekdayLong(cell.date)}, {cell.slot} block
              </h3>
              {late ? <span className="tag tag--missed">Missed {formatDayMonth(cell.date)}, will be marked late</span> : null}
            </div>
            <ActionForm action={confirmBlock} className="checkin__form">
              <input type="hidden" name="date" value={cell.date} />
              <input type="hidden" name="slot" value={cell.slot} />
              <div className="field">
                <label htmlFor={id}>{planned ? "Matter worked on (from your plan)" : "Matter worked on"}</label>
                <input
                  id={id}
                  name="matter"
                  className="input input--matter"
                  defaultValue={planned}
                  maxLength={40}
                  required
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              </div>
              <SubmitButton pendingLabel="Saving">Confirm</SubmitButton>
            </ActionForm>
          </div>
        );
      })}
    </section>
  );
}
