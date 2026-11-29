"use client";

import Link from "next/link";
import { addManualEnquiry } from "@/app/admin/actions";
import { FormMessage, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/admin/fields";
import ui from "@/components/admin/ui.module.css";
import { useActionForm } from "@/components/admin/use-action-form";
import { SOURCES, TEAM_SIZES, TIMINGS } from "@/lib/pipeline";

// The website form is the only thing that records an enquiry as "website", so it is not offered here.
const MANUAL_SOURCES = SOURCES.filter((source) => source.id !== "website");

/** An enquiry typed in by staff. A rejected form comes back with everything that was typed. */
export function NewEnquiryForm() {
  const { state, formAction, pending, formRef, guard } = useActionForm(addManualEnquiry);
  const typed = state.values ?? {};
  const errors = state.errors ?? {};

  return (
    <form ref={formRef} action={formAction} onSubmit={guard} className={`${ui.form} ${ui.formWidth}`} noValidate>
      <div className={ui.fieldGrid}>
        <TextField label="Person's name" name="name" required autoComplete="off" maxLength={120} defaultValue={typed.name ?? ""} error={errors.name} />
        <TextField
          label="Firm or proposed practice name"
          name="firmName"
          required
          autoComplete="off"
          maxLength={160}
          defaultValue={typed.firmName ?? ""}
          error={errors.firmName}
        />
        <TextField
          label="Email"
          name="email"
          type="email"
          inputMode="email"
          required
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          defaultValue={typed.email ?? ""}
          error={errors.email}
        />
        <TextField
          label="Phone"
          name="phone"
          type="tel"
          inputMode="tel"
          optional
          autoComplete="off"
          maxLength={30}
          defaultValue={typed.phone ?? ""}
          error={errors.phone}
        />
        <SelectField
          label="Team size"
          name="teamSize"
          required
          options={TEAM_SIZES}
          placeholder="Choose a team size"
          defaultValue={typed.teamSize ?? ""}
          error={errors.teamSize}
        />
        <SelectField
          label="When they want to start"
          name="timing"
          required
          options={TIMINGS}
          placeholder="Choose the expected timing"
          defaultValue={typed.timing ?? ""}
          error={errors.timing}
        />
        <TextField
          label="Tools they use now"
          name="currentTools"
          optional
          autoComplete="off"
          maxLength={300}
          hint="For example: Outlook, WhatsApp, a shared drive."
          defaultValue={typed.currentTools ?? ""}
          error={errors.currentTools}
          wrapClassName={ui.spanAll}
        />
        <TextAreaField
          label="What they want help with"
          name="mainProblem"
          required
          rows={6}
          maxLength={2000}
          hint="In their words where you can. A sentence or two is enough."
          defaultValue={typed.mainProblem ?? ""}
          error={errors.mainProblem}
          wrapClassName={ui.spanAll}
        />
        <SelectField
          label="How this enquiry reached you"
          name="source"
          required
          options={MANUAL_SOURCES}
          placeholder="Choose a source"
          defaultValue={typed.source ?? ""}
          // The only way to get this wrong is to leave it unchosen, so the message says that.
          error={errors.source ? "Choose how this enquiry reached you." : undefined}
        />
        <TextField
          label="Source detail"
          name="sourceDetail"
          optional
          autoComplete="off"
          maxLength={300}
          hint="Who referred them, or which event."
          defaultValue={typed.sourceDetail ?? ""}
          error={errors.sourceDetail}
        />
      </div>
      <div className={ui.actions}>
        <SubmitButton pending={pending} pendingLabel="Adding">
          Add enquiry
        </SubmitButton>
        <Link href="/admin" className={ui.tapLink}>
          Cancel
        </Link>
      </div>
      <FormMessage state={state} pending={pending} />
    </form>
  );
}
