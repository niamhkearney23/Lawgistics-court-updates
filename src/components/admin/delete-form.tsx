"use client";

import { removeEnquiry } from "@/app/admin/actions";
import { FormMessage, SubmitButton, TextField } from "@/components/admin/fields";
import ui from "@/components/admin/ui.module.css";
import { useActionForm } from "@/components/admin/use-action-form";

/**
 * Deleting an enquiry for good. It sits behind a disclosure and asks for the reference to be typed, so it
 * cannot happen by a slip of the hand. The disclosure opens by itself when the server refuses, so the
 * reason is never hidden.
 */
export function DeleteEnquiryForm({ id, reference, hasConfirmedRevenue }: { id: string; reference: string; hasConfirmedRevenue: boolean }) {
  const { state, formAction, pending, formRef, guard } = useActionForm(removeEnquiry);

  return (
    <details className={`${ui.disclosure} ${ui.disclosureDanger}`} open={state.ok === false}>
      <summary>
        <span>Show the delete form</span>
      </summary>
      <div className={ui.disclosureBody}>
        <p className={ui.measure}>
          This removes the enquiry, its notes and history, and its drafts, permanently. It is for a person who has asked for their details to
          be deleted, and for spam. It cannot be undone.
        </p>
        <p className={ui.measure}>
          Deletion is refused while confirmed revenue is recorded against the enquiry, because that is a financial record.
          {hasConfirmedRevenue ? " This enquiry has confirmed revenue recorded, so it will be refused." : ""}
        </p>
        <form ref={formRef} action={formAction} onSubmit={guard} className={ui.form} noValidate>
          <input type="hidden" name="id" value={id} />
          <TextField
            label={`Type ${reference} to confirm`}
            name="confirmReference"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            error={state.errors?.confirmReference}
          />
          <div className={ui.actions}>
            <SubmitButton pending={pending} pendingLabel="Deleting" variant="danger">
              Delete this enquiry permanently
            </SubmitButton>
          </div>
          <FormMessage state={state} pending={pending} />
        </form>
      </div>
    </details>
  );
}
