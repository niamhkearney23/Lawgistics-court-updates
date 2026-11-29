"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/app/actions";

type Props = {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  className?: string;
  children: ReactNode;
};

/** A form bound to a server action, with an accessible result message. */
export function ActionForm({ action, className, children }: Props) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error ? (
        <p role="alert" className="form-msg form-msg--error">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="form-msg form-msg--ok">
          {state.ok}
        </p>
      ) : null}
    </form>
  );
}

export function SubmitButton({
  children,
  pendingLabel,
  className = "button",
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
