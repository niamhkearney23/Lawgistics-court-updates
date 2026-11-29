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

/** A short line at a few points in the week. Keyed by how many blocks are confirmed after this one. */
const MILESTONES: Record<number, string> = {
  1: "First one in.",
  5: "Halfway there.",
  8: "Two to go.",
  10: "That is the whole week.",
};

/**
 * The primary check-in. One tap confirms the planned matter; "Change matter"
 * reveals an input. After a confirmation the card shows a brief success state
 * before moving on to the next due block.
 */
export function CheckInHero({ block, moreToday, idle, confirmedSoFar }: { block: DueBlock | null; moreToday: number; idle: Idle; confirmedSoFar: number }) {
  const [state, formAction, pending] = useActionState(confirmBlock, null);
  const [flash, setFlash] = useState<{ slot: string; matter: string; note?: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const submitted = useRef<{ slot: string; matter: string; note?: string } | null>(null);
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
      <section className="checkin checkin--done" aria-live="polite">
        <svg className="checkmark" viewBox="0 0 44 44" aria-hidden="true" width="40" height="40">
          <circle className="checkmark__circle" cx="22" cy="22" r="21" />
          <path className="checkmark__tick" d="M14 22.5l5.5 5.5L30.5 17" />
        </svg>
        <div>
          <p className="checkin__done-title">{flash.slot} block confirmed</p>
          <p className="checkin__done-sub mono">{flash.matter}</p>
          {flash.note ? <p className="checkin__done-note">{flash.note}</p> : null}
        </div>
      </section>
    );
  }

  if (!block) {
    return (
      <section className="idle">
        <span className={idle.tone === "done" ? "idle__icon" : "idle__icon idle__icon--neutral"}>
          {idle.tone === "done" ? <Check size={15} strokeWidth={2.5} /> : <Clock size={15} />}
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
    <section className="checkin" aria-label={`${block.slot} block check-in`}>
      <div className="checkin__head">
        <span className="eyebrow">
          <i aria-hidden="true" />
          {block.slot} block &middot; {block.dayLabel === "Today" ? "Due now" : block.dayLabel}
        </span>
        {block.planned ? (
          <button type="button" className="textbtn" onClick={() => setEditing((v) => !v)}>
            {editing ? "Use planned matter" : "Change matter"}
          </button>
        ) : null}
      </div>

      <form
        key={`${block.date}-${block.slot}`}
        style={{ display: "contents" }}
        action={(form) => {
          submitted.current = { slot: block.slot, matter: String(form.get("matter") ?? "").trim(), note: MILESTONES[confirmedSoFar + 1] };
          formAction(form);
        }}
      >
        <input type="hidden" name="date" value={block.date} />
        <input type="hidden" name="slot" value={block.slot} />
        {showInput ? (
          <div>
            <label htmlFor={inputId} className="visually-hidden">
              Matter worked on in the {block.slot} block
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
          <p className="checkin__matter-value">
            <input type="hidden" name="matter" value={block.planned ?? ""} />
            {block.planned}
          </p>
        )}
        <button type="submit" className="btn btn--light checkin__confirm" disabled={pending} aria-busy={pending}>
          {pending ? "Confirming" : `Confirm ${block.slot} block`}
        </button>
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
    <details className="overdue" open={defaultOpen || undefined}>
      <summary>
        <span className="overdue__icon">
          <AlertCircle size={15} />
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
                <SubmitButton className="btn btn--quiet" pendingLabel="Saving">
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
