"use client";

import { useRef, useState, type FormEvent } from "react";
import { moveStage } from "@/app/admin/actions";
import { CheckField, FormMessage, SelectField, SubmitButton, TextField } from "@/components/admin/fields";
import ui from "@/components/admin/ui.module.css";
import { useActionForm } from "@/components/admin/use-action-form";
import { STAGES, nextStage, stageLabel, type StageId } from "@/lib/pipeline";

/**
 * Moving an enquiry between stages. One button for the usual next step, and a full form for anything else.
 *
 * The reason field is always in the page, so closing an enquiry works without JavaScript; with JavaScript
 * it is marked as required the moment "Closed / Not proceeding" is chosen.
 */
export function StageForm({ id, version, stage }: { id: string; version: number; stage: StageId }) {
  const { state, formAction, pending, formRef, guard } = useActionForm(moveStage);
  const next = nextStage(stage);
  const errors = state.errors ?? {};
  const shownStage = state.values?.stage ?? stage;

  // What the person has picked in the select since the last result came back, if anything.
  const [picked, setPicked] = useState<{ after: typeof state; stage: string } | null>(null);
  const closing = (picked && picked.after === state ? picked.stage : shownStage) === "closed";

  /*
   * The one-click button changes what it does as soon as it succeeds ("Move to Qualified" becomes "Move to
   * Discovery"), so a double-click could carry an enquiry two stages. A second press within a moment of the
   * first is ignored.
   */
  const lastQuickMove = useRef(0);
  const quickGuard = (event: FormEvent<HTMLFormElement>) => {
    const now = Date.now();
    if (pending || now - lastQuickMove.current < 800) {
      event.preventDefault();
      return;
    }
    lastQuickMove.current = now;
  };

  const options = STAGES.map((item) => ({ id: item.id, label: item.id === stage ? `${item.label} (current)` : item.label }));

  return (
    <div className={ui.stack}>
      {next ? (
        <form action={formAction} onSubmit={quickGuard}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="version" value={version} />
          <input type="hidden" name="stage" value={next} />
          <SubmitButton pending={pending} pendingLabel="Moving">
            Move to {stageLabel(next)}
          </SubmitButton>
        </form>
      ) : null}

      <form ref={formRef} action={formAction} onSubmit={guard} className={`${ui.form} ${ui.group}`} noValidate>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={version} />
        <h3 className={ui.minor}>{next ? "Or move it somewhere else" : "Move it to another stage"}</h3>
        <div className={ui.fieldGrid}>
          <SelectField
            label="Stage"
            name="stage"
            options={options}
            defaultValue={shownStage}
            error={errors.stage}
            onChange={(event) => setPicked({ after: state, stage: event.target.value })}
          />
          <TextField
            label="Reason"
            name="closedReason"
            autoComplete="off"
            maxLength={300}
            required={closing}
            hint="Needed only when you choose Closed / Not proceeding. Say why it is not going ahead."
            defaultValue={state.values?.closedReason ?? ""}
            error={errors.closedReason}
          />
        </div>
        <CheckField
          label="This fixes a mis-click: also reset how far this enquiry is counted as having reached"
          name="correction"
          defaultChecked={state.values?.correction === "yes"}
        />
        <div className={ui.actions}>
          <SubmitButton pending={pending} pendingLabel="Moving" variant="quiet">
            Change stage
          </SubmitButton>
        </div>
      </form>

      <FormMessage state={state} pending={pending} />
    </div>
  );
}
