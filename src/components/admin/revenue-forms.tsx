"use client";

import { recordRevenue, voidRevenueEntry } from "@/app/admin/actions";
import { CheckField, FormMessage, SelectField, SubmitButton, TextField } from "@/components/admin/fields";
import ui from "@/components/admin/ui.module.css";
import { useActionForm } from "@/components/admin/use-action-form";
import { REVENUE_KINDS } from "@/lib/pipeline";

/**
 * Records money that has actually arrived. The tick box is the point of the form: an entry made here is
 * counted as revenue everywhere, so it has to be confirmed, not expected.
 */
export function RecordRevenueForm({ id, today }: { id: string; today: string }) {
  const { state, formAction, pending, formRef, guard } = useActionForm(recordRevenue);
  const typed = state.values ?? {};
  const errors = state.errors ?? {};

  return (
    <form ref={formRef} action={formAction} onSubmit={guard} className={`${ui.form} ${ui.group}`} noValidate>
      <input type="hidden" name="id" value={id} />
      <h3 className={ui.minor}>Record money received</h3>
      <div className={ui.fieldGrid}>
        <TextField
          label="Date received"
          name="receivedOn"
          type="date"
          required
          max={today}
          defaultValue={typed.receivedOn ?? today}
          error={errors.receivedOn}
        />
        <TextField
          label="Amount received (RM)"
          name="amount"
          required
          inputMode="decimal"
          autoComplete="off"
          maxLength={40}
          defaultValue={typed.amount ?? ""}
          error={errors.amount}
        />
        <SelectField label="What it was for" name="kind" options={REVENUE_KINDS} defaultValue={typed.kind ?? "pilot_fee"} error={errors.kind} />
        <TextField
          label="Payment reference"
          name="reference"
          optional
          autoComplete="off"
          maxLength={300}
          hint="An invoice number or bank reference."
          defaultValue={typed.reference ?? ""}
          error={errors.reference}
        />
        <TextField
          label="Note"
          name="note"
          optional
          autoComplete="off"
          maxLength={300}
          defaultValue={typed.note ?? ""}
          error={errors.note}
          wrapClassName={ui.spanAll}
        />
      </div>
      <CheckField
        label="This money has actually been received"
        name="confirmed"
        required
        defaultChecked={typed.confirmed === "yes"}
        error={errors.confirmed}
      />
      <div className={ui.actions}>
        <SubmitButton pending={pending} pendingLabel="Recording">
          Record confirmed revenue
        </SubmitButton>
      </div>
      <FormMessage state={state} pending={pending} />
    </form>
  );
}

/**
 * Voiding an entry recorded by mistake. It sits behind a disclosure so it is not one slip away, and it
 * stays mounted after the entry is voided so its confirmation remains beside the entry.
 */
export function VoidRevenueForm({ id, revenueId, voided, summary }: { id: string; revenueId: string; voided: boolean; summary: string }) {
  const { state, formAction, pending, formRef, guard } = useActionForm(voidRevenueEntry);

  if (voided) return <FormMessage state={state.ok ? state : {}} />;

  return (
    <>
      <details className={ui.disclosure} open={state.ok === false}>
        <summary>
          <span>
            Void this entry<span className="visually-hidden"> ({summary})</span>
          </span>
        </summary>
        <form ref={formRef} action={formAction} onSubmit={guard} className={`${ui.form} ${ui.disclosureBody}`} noValidate>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="revenueId" value={revenueId} />
          <p className={ui.measure}>
            Use this when the entry was recorded in error. It stays on the record, struck through with your reason, and stops counting as
            revenue. It cannot be undone.
          </p>
          <TextField
            label="Why it is being voided"
            name="reason"
            required
            autoComplete="off"
            maxLength={300}
            defaultValue={state.values?.reason ?? ""}
            error={state.errors?.reason}
          />
          <div className={ui.actions}>
            <SubmitButton pending={pending} pendingLabel="Voiding" variant="danger">
              Void entry
            </SubmitButton>
          </div>
        </form>
      </details>
      <FormMessage state={state} pending={pending} />
    </>
  );
}
