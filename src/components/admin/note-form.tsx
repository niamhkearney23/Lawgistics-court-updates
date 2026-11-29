"use client";

import { writeNote } from "@/app/admin/actions";
import { FormMessage, SubmitButton, TextAreaField } from "@/components/admin/fields";
import ui from "@/components/admin/ui.module.css";
import { useActionForm } from "@/components/admin/use-action-form";

/** Adds a note to the enquiry's history. The box empties once the note is saved. */
export function NoteForm({ id }: { id: string }) {
  const { state, formAction, pending, formRef, guard } = useActionForm(writeNote);

  return (
    <form ref={formRef} action={formAction} onSubmit={guard} className={ui.form} noValidate>
      <input type="hidden" name="id" value={id} />
      <TextAreaField
        label="Add a note"
        name="body"
        required
        rows={4}
        maxLength={5000}
        hint="What was said, what was agreed, what you noticed. It is kept with your name and the time."
        defaultValue={state.values?.body ?? ""}
        error={state.errors?.body}
      />
      <div className={ui.actions}>
        <SubmitButton pending={pending} variant="quiet">
          Add note
        </SubmitButton>
      </div>
      <FormMessage state={state} pending={pending} />
    </form>
  );
}
