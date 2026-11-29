"use client";

import { useState } from "react";
import { decideMilestone } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { addDays } from "@/lib/dates.ts";
import { dueLabel, type DueItem } from "@/lib/fees.ts";

type Mode = "defer" | "delegate" | null;

function DecideRow({ item, today }: { item: DueItem; today: string }) {
  const [mode, setMode] = useState<Mode>(null);
  const overdue = item.due_date !== null && item.due_date < today;
  const tomorrow = addDays(today, 1);
  return (
    <li className="decide">
      <div className="decide__what">
        <span className="ms__no mono">{item.matter_no}</span>
        <span className="ms__desc">{item.description}</span>
        {item.title ? <span className="ms__sub">{item.title}</span> : null}
      </div>
      <div className={overdue ? "decide__due is-negative" : "decide__due"}>
        {dueLabel(item.due_date, today)}
      </div>
      <div className="decide__act">
        <ActionForm action={decideMilestone}>
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="decision" value="do" />
          <SubmitButton className="btn btn--quiet" pendingLabel="Saving">
            Do it
          </SubmitButton>
        </ActionForm>
        <button
          type="button"
          className="btn btn--quiet"
          aria-expanded={mode === "defer"}
          onClick={() => setMode(mode === "defer" ? null : "defer")}
        >
          Defer
        </button>
        <button
          type="button"
          className="btn btn--quiet"
          aria-expanded={mode === "delegate"}
          onClick={() => setMode(mode === "delegate" ? null : "delegate")}
        >
          Delegate
        </button>
      </div>
      {mode ? (
        <ActionForm action={decideMilestone} className="decide__form">
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="decision" value={mode} />
          {mode === "defer" ? (
            <div className="field">
              <label htmlFor={`defer-${item.id}`}>Defer to</label>
              <input
                className="input"
                id={`defer-${item.id}`}
                type="date"
                name="date"
                min={tomorrow}
                defaultValue={tomorrow}
                required
              />
            </div>
          ) : (
            <div className="field">
              <label htmlFor={`delegate-${item.id}`}>Delegate to</label>
              <input
                className="input"
                id={`delegate-${item.id}`}
                type="text"
                name="name"
                maxLength={120}
                placeholder="Name"
                autoComplete="off"
                required
              />
            </div>
          )}
          <SubmitButton pendingLabel="Saving">
            {mode === "defer" ? "Defer" : "Delegate"}
          </SubmitButton>
        </ActionForm>
      ) : null}
    </li>
  );
}

/** Deadlines that earn nothing: the lawyer does them anyway, moves them, or hands them on. */
export function DecideRows({
  items,
  today,
}: {
  items: DueItem[];
  today: string;
}) {
  if (items.length === 0) return null;
  return (
    <ul className="decide-list">
      {items.map((i) => (
        <DecideRow key={i.id} item={i} today={today} />
      ))}
    </ul>
  );
}

/** Fees waiting with no deadline: the best use of a spare block. */
export function PullForwardRows({ items }: { items: DueItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="ms-list">
      {items.slice(0, 6).map((i) => (
        <li key={i.id} className="ms ms--static">
          <div className="ms__what">
            <span className="ms__no mono">{i.matter_no}</span>
            <span className="ms__desc">{i.description}</span>
            {i.title ? <span className="ms__sub">{i.title}</span> : null}
          </div>
          <div className="ms__due muted">No deadline</div>
          <div className="ms__fee num">
            RM {Number(i.fee_amount).toLocaleString("en-MY")}
          </div>
        </li>
      ))}
    </ul>
  );
}
