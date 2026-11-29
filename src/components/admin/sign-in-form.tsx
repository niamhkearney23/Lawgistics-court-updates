"use client";

import { signIn } from "@/app/admin/actions";
import { SubmitButton, TextField } from "@/components/admin/fields";
import ui from "@/components/admin/ui.module.css";
import { useActionForm } from "@/components/admin/use-action-form";

/**
 * Email and password. A failure says only that the two do not match, never which one was wrong, and the
 * email comes back filled in so only the password has to be typed again.
 */
export function SignInForm() {
  const { state, formAction, pending, formRef, guard } = useActionForm(signIn);

  return (
    <form ref={formRef} action={formAction} onSubmit={guard} className={ui.form} noValidate>
      <div role="alert" className={ui.live}>
        {state.message && !pending ? <p className="notice notice--error">{state.message}</p> : null}
      </div>
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        inputMode="email"
        required
        defaultValue={state.values?.email ?? ""}
      />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
      <div className={ui.actions}>
        <SubmitButton pending={pending} pendingLabel="Signing in">
          Sign in
        </SubmitButton>
      </div>
    </form>
  );
}
