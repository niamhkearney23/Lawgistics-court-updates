import { useId, type ComponentPropsWithoutRef, type ReactNode } from "react";
import type { ActionState } from "@/app/admin/actions";
import ui from "./ui.module.css";

/**
 * Form fields for the pipeline. Each one ties its label, hint and error to the control, so a rejected form
 * says what is wrong beside the field and a screen reader hears it with the field.
 *
 * Every control is an ordinary named input, so the forms work with JavaScript switched off.
 */

interface FieldBasics {
  label: ReactNode;
  name: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  /** Extra classes for the wrapping element, for example to span both columns of a grid. */
  wrapClassName?: string;
}

function describedBy(id: string, hint: unknown, error: unknown): string | undefined {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

function FieldShell({
  id,
  label,
  error,
  hint,
  optional,
  wrapClassName,
  children,
}: Omit<FieldBasics, "name"> & { id: string; children: ReactNode }) {
  return (
    <div className={`field${wrapClassName ? ` ${wrapClassName}` : ""}`}>
      <label htmlFor={id}>
        {label}
        {optional ? <span className="optional"> (optional)</span> : null}
      </label>
      {children}
      {hint ? (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

type InputProps = Omit<ComponentPropsWithoutRef<"input">, "id" | "name" | "className" | "aria-invalid" | "aria-describedby">;

export function TextField({ label, name, error, hint, optional, wrapClassName, ...input }: FieldBasics & InputProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} optional={optional} wrapClassName={wrapClassName}>
      <input
        id={id}
        name={name}
        className="input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...input}
      />
    </FieldShell>
  );
}

type TextAreaProps = Omit<ComponentPropsWithoutRef<"textarea">, "id" | "name" | "aria-invalid" | "aria-describedby">;

export function TextAreaField({ label, name, error, hint, optional, wrapClassName, className, ...textarea }: FieldBasics & TextAreaProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} optional={optional} wrapClassName={wrapClassName}>
      <textarea
        id={id}
        name={name}
        className={`textarea${className ? ` ${className}` : ""}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...textarea}
      />
    </FieldShell>
  );
}

type SelectProps = Omit<ComponentPropsWithoutRef<"select">, "id" | "name" | "className" | "children" | "aria-invalid" | "aria-describedby" | "defaultValue" | "value">;

export function SelectField({
  label,
  name,
  error,
  hint,
  optional,
  wrapClassName,
  options,
  placeholder,
  defaultValue,
  ...select
}: FieldBasics &
  SelectProps & {
    options: readonly { id: string; label: string }[];
    /** Adds an empty first option, so nothing is chosen until the person chooses. */
    placeholder?: string;
    defaultValue: string;
  }) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} optional={optional} wrapClassName={wrapClassName}>
      {/*
        Keyed on the value it should show. React does not move a select's default selection when only
        defaultValue changes, so without the key a form reset could bring back a choice that is no longer
        the saved one.
      */}
      <select
        key={defaultValue}
        id={id}
        name={name}
        className="select"
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...select}
      >
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export function CheckField({
  label,
  name,
  value = "yes",
  error,
  hint,
  defaultChecked,
  required,
}: {
  label: ReactNode;
  name: string;
  value?: string;
  error?: string;
  hint?: ReactNode;
  defaultChecked?: boolean;
  required?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <label className="choice" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          name={name}
          value={value}
          defaultChecked={defaultChecked}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
        />
        <span>{label}</span>
      </label>
      {hint ? (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The submit button. While the action runs it stays focusable and says what is happening; the form's own
 * submit guard (useActionForm) is what stops a second click from sending the form twice.
 */
export function SubmitButton({
  pending,
  pendingLabel = "Saving",
  variant,
  children,
}: {
  pending: boolean;
  pendingLabel?: string;
  variant?: "quiet" | "danger";
  children: ReactNode;
}) {
  return (
    <button type="submit" className={`button${variant ? ` button--${variant}` : ""}`} aria-disabled={pending ? true : undefined}>
      {pending ? pendingLabel : children}
    </button>
  );
}

/**
 * What the last submission did, beside the form it belongs to. The region is always in the page so the
 * message is announced when it appears; it is cleared while a new submission is on its way.
 */
export function FormMessage({ state, pending = false }: { state: ActionState; pending?: boolean }) {
  const message = state.message ?? (state.ok === false ? "Nothing was changed. See the message under the field." : undefined);
  return (
    <div className={ui.live} aria-live="polite" aria-atomic="true">
      {message && !pending ? <p className={`notice ${state.ok ? "notice--ok" : "notice--error"}`}>{message}</p> : null}
    </div>
  );
}
