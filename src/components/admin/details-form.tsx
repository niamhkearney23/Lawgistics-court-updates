"use client";

import { saveDetails } from "@/app/admin/actions";
import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/admin/fields";
import ui from "@/components/admin/ui.module.css";
import { useActionForm } from "@/components/admin/use-action-form";
import { SEGMENTS, type SegmentId } from "@/lib/pipeline";

export interface WorkingDetails {
  segment: SegmentId;
  owner: string;
  nextAction: string;
  nextActionOn: string;
  /** Plain ringgit amounts ("4500.00"), or empty when nothing has been proposed. */
  proposalFee: string;
  proposalMonthly: string;
  proposalSentOn: string;
}

/**
 * Who is handling the enquiry, what happens next, and what has been proposed. The money here is proposed
 * only; money received is recorded in its own block.
 *
 * After a rejected save the fields show what was typed; after a successful one they show what the server
 * now holds.
 */
export function DetailsForm({ id, version, details }: { id: string; version: number; details: WorkingDetails }) {
  const { state, formAction, pending, formRef, guard } = useActionForm(saveDetails);
  const typed = state.values ?? {};
  const errors = state.errors ?? {};

  return (
    <form ref={formRef} action={formAction} onSubmit={guard} className={ui.form} noValidate>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />

      <div className={ui.fieldGrid}>
        <SelectField label="Segment" name="segment" options={SEGMENTS} defaultValue={typed.segment ?? details.segment} error={errors.segment} />
        <TextField
          label="Owner"
          name="owner"
          optional
          autoComplete="off"
          maxLength={120}
          hint="Who at Lawgistics is looking after this enquiry."
          defaultValue={typed.owner ?? details.owner}
          error={errors.owner}
        />
        <TextField
          label="Next action"
          name="nextAction"
          optional
          autoComplete="off"
          maxLength={300}
          hint="For example: call to arrange the discovery conversation."
          defaultValue={typed.nextAction ?? details.nextAction}
          error={errors.nextAction}
        />
        <TextField
          label="Next action date"
          name="nextActionOn"
          type="date"
          optional
          defaultValue={typed.nextActionOn ?? details.nextActionOn}
          error={errors.nextActionOn}
        />
      </div>

      <div className={ui.group} role="group" aria-labelledby={`${id}-proposed`} aria-describedby={`${id}-proposed-hint`}>
        <h3 className={ui.minor} id={`${id}-proposed`}>
          Proposed values
        </h3>
        <p className="hint" id={`${id}-proposed-hint`}>
          These are what you have proposed. They are not revenue. Money that has arrived is recorded under Confirmed revenue.
        </p>
        <div className={ui.fieldGrid}>
          <TextField
            label="Proposed pilot fee (RM)"
            name="proposalFee"
            optional
            inputMode="decimal"
            autoComplete="off"
            maxLength={40}
            defaultValue={typed.proposalFee ?? details.proposalFee}
            error={errors.proposalFee}
          />
          <TextField
            label="Proposed monthly support (RM)"
            name="proposalMonthly"
            optional
            inputMode="decimal"
            autoComplete="off"
            maxLength={40}
            defaultValue={typed.proposalMonthly ?? details.proposalMonthly}
            error={errors.proposalMonthly}
          />
          <TextField
            label="Proposal sent date"
            name="proposalSentOn"
            type="date"
            optional
            defaultValue={typed.proposalSentOn ?? details.proposalSentOn}
            error={errors.proposalSentOn}
          />
        </div>
      </div>

      <div className={ui.actions}>
        <SubmitButton pending={pending}>Save working details</SubmitButton>
      </div>
      <FormMessage state={state} pending={pending} />
    </form>
  );
}
