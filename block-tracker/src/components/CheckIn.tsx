"use client";

import { AlertCircle, Check, ChevronDown, Clock } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { confirmBlock } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { useToast } from "@/components/ui/Toast";

export type DueBlock = {
  date: string;
  slot: "AM" | "PM";
  planned: string | null;
  /** "Today" or "Tuesday 1 Dec" */
  dayLabel: string;
};

type Idle = { title: string; detail: string; tone: "done" | "waiting" };

/**
 * The primary check-in. One tap confirms the planned matter; "Change matter"
 * reveals an input. After a confirmation the card shows a brief success state
 * before moving on to the next due block.
 */
export function CheckInHero({ block, moreToday, idle }: { block: DueBlock | null; moreToday: number; idle: Idle }) {
  const [state, formAction, pending] = useActionState(confirmBlock, null);
  const [flash, setFlash] = useState<{ slot: string; matter: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const submitted = useRef<{ slot: string; matter: string } | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (!state?.ok) return;
    setFlash(submitted.current);
    setEditing(false);
    toast(state.ok);
    const timer = setTimeout(() => setFlash(null), 1800);
    return () => clearTimeout(timer);
  }, [state, toast]);

  if (flash) {
    return (
      <section className="card checkin checkin--done" aria-live="polite">
        <svg className="checkmark" viewBox="0 0 44 44" aria-hidden="true">
          <circle className="checkmark__circle" cx="22" cy="22" r="22" />
          <path className="checkmark__tick" d="M14 22.5l5.5 5.5L30.5 17" />
        </svg>
        <div>
          <p className="checkin__done-title">{flash.slot} block confirmed</p>
          <p className="checkin__done-sub mono">{flash.matter}</p>
        </div>
      </section>
    );
  }

  if (!block) {
    return (
      <section className="card idle">
        <span className={idle.tone === "done" ? "idle__icon" : "idle__icon idle__icon--neutral"}>
          {idle.tone === "done" ? <Check size={16} strokeWidth={2.25} /> : <Clock size={16} />}
        </span>
        <div>
          <p className="idle__title">{idle.title}</p>
          <p className="idle__sub">{idle.detail}</p>
        </div>
      </section>
    );
  }

  const showInput = editing || !block.planned;
  const inputId = `checkin-${block.date}-${block.slot}`;

  return (
    <section className="card checkin" aria-labelledby="checkin-title">
      <div className="checkin__top">
        <span className="checkin__eyebrow">
          <i aria-hidden="true" />
          Check-in due
        </span>
        <span className="checkin__when">{block.dayLabel}</span>
      </div>

      <form
        key={`${block.date}-${block.slot}`}
        id="checkin-form"
        style={{ display: "contents" }}
        action={(form) => {
          submitted.current = { slot: block.slot, matter: String(form.get("matter") ?? "").trim() };
          formAction(form);
        }}
      >
        <input type="hidden" name="date" value={block.date} />
        <input type="hidden" name="slot" value={block.slot} />
        {showInput ? (
          <div className="field checkin__edit">
            <label htmlFor={inputId} id="checkin-title">
              {block.planned ? `Matter worked on in the ${block.slot} block` : `What did you work on in the ${block.slot} block?`}
            </label>
            <input
              id={inputId}
              name="matter"
              className="input input--mono"
              defaultValue={block.planned ?? ""}
              placeholder="Matter number"
              maxLength={40}
              required
              autoFocus={editing}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </div>
        ) : (
          <div className="checkin__matter">
            <input type="hidden" name="matter" value={block.planned ?? ""} />
            <span className="checkin__matter-label" id="checkin-title">
              {block.slot} block, planned matter
            </span>
            <span className="checkin__matter-value">{block.planned}</span>
          </div>
        )}

        <div className="checkin__actions">
          {block.planned ? (
            <button type="button" className="btn btn--ghost" onClick={() => setEditing((v) => !v)}>
              {editing ? "Use planned matter" : "Change matter"}
            </button>
          ) : null}
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={pending} aria-busy={pending}>
            <Check size={18} strokeWidth={2.25} />
            {pending ? "Confirming" : "Confirm"}
          </button>
        </div>
      </form>

      {state?.error ? (
        <p role="alert" className="form-error">
          {state.error}
        </p>
      ) : null}
      {moreToday > 0 ? <p className="checkin__more">{moreToday} more due today after this one.</p> : null}
    </section>
  );
}

/** Missed blocks, collapsed by default. Confirming one marks it late. */
export function OverdueCheckIns({ blocks, defaultOpen = false }: { blocks: DueBlock[]; defaultOpen?: boolean }) {
  if (blocks.length === 0) return null;
  return (
    <details className="card overdue" open={defaultOpen || undefined}>
      <summary>
        <span className="overdue__icon">
          <AlertCircle size={16} />
        </span>
        <span>
          <span className="overdue__title">
            {blocks.length} overdue {blocks.length === 1 ? "check-in" : "check-ins"}
          </span>
          <br />
          <span className="overdue__sub">Confirming now records them as late.</span>
        </span>
        <ChevronDown size={18} className="overdue__chev" aria-hidden="true" />
      </summary>
      <div className="overdue__list">
        {blocks.map((b) => {
          const id = `overdue-${b.date}-${b.slot}`;
          return (
            <div key={id} className="overdue__row">
              <label className="overdue__row-label" htmlFor={id}>
                {b.dayLabel} <span>{b.slot} block</span>
              </label>
              <ActionForm action={confirmBlock} className="overdue__form">
                <input type="hidden" name="date" value={b.date} />
                <input type="hidden" name="slot" value={b.slot} />
                <input
                  id={id}
                  name="matter"
                  className="input input--mono"
                  defaultValue={b.planned ?? ""}
                  placeholder="Matter number"
                  maxLength={40}
                  required
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
                <SubmitButton className="btn" pendingLabel="Saving">
                  Confirm late
                </SubmitButton>
              </ActionForm>
            </div>
          );
        })}
      </div>
    </details>
  );
}
