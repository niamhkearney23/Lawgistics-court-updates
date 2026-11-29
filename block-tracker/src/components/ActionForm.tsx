"use client";

import { useActionState, useEffect, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/app/actions";
import { useToast } from "@/components/ui/Toast";

type Props = {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  className?: string;
  /** Keep the success message on the page as well as in a toast (for messages the user must read). */
  inlineOk?: boolean;
  children: ReactNode;
};

/** A form bound to a server action. Success raises a toast; errors stay next to the form. */
export function ActionForm({ action, className, inlineOk = false, children }: Props) {
  const [state, formAction] = useActionState(action, null);
  const toast = useToast();

  useEffect(() => {
    if (state?.ok && !inlineOk) toast(state.ok);
  }, [state, inlineOk, toast]);

  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error ? (
        <p role="alert" className="form-error">
          {state.error}
        </p>
      ) : null}
      {state?.ok && inlineOk ? (
        <p role="status" className="form-ok">
          {state.ok}
        </p>
      ) : null}
    </form>
  );
}

export function SubmitButton({
  children,
  pendingLabel,
  className = "btn btn--primary",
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
