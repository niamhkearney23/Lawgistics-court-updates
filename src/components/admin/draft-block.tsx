"use client";

import Link from "next/link";
import { useId, useState, type FormEvent, type RefObject } from "react";
import { discardDraft, saveDraftText, startDraft, type ActionState } from "@/app/admin/actions";
import { CopyButton } from "@/components/admin/copy-button";
import { FormMessage, SubmitButton } from "@/components/admin/fields";
import ui from "@/components/admin/ui.module.css";
import { useActionForm, useLatestState } from "@/components/admin/use-action-form";
import type { DraftKind } from "@/lib/pipeline";
import styles from "./draft-block.module.css";

export interface SavedDraft {
  subject: string;
  body: string;
  /** "29 Nov 2026, 10:02", already formatted for Malaysian time. */
  savedAt: string;
  savedBy: string;
  /** The [CAPITALISED INSTRUCTIONS] still in the saved text. */
  openItems: string[];
}

const SUBJECT_MAX = 200;
const BODY_MAX = 40_000;

/**
 * One draft: the follow-up email or the proposal. Until it exists there is a single button that fills it
 * from the template; after that it is an editable subject and body.
 *
 * Nothing here sends anything. The three small forms (create, save, discard) share one message line.
 */
export function DraftBlock({
  id,
  kind,
  title,
  draft,
  useLink,
}: {
  id: string;
  kind: DraftKind;
  title: string;
  draft: SavedDraft | null;
  /** Where the saved draft can be taken next: the email program, or the print view. */
  useLink: { href: string; label: string; note: string } | null;
}) {
  const { state: startState, formAction: startAction, pending: starting, guard: startGuard } = useActionForm(startDraft);
  const { state: saveState, formAction: saveAction, pending: saving, formRef: saveRef, guard: saveGuard } = useActionForm(saveDraftText);
  const { state: discardState, formAction: discardAction, pending: discarding, guard: discardGuard } = useActionForm(discardDraft);
  const latest = useLatestState([startState, saveState, discardState]);
  const pending = starting || saving || discarding;
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={styles.block}>
      <h3 id={headingId} className={ui.subheading}>
        {title}
      </h3>

      {draft ? (
        <DraftEditor
          id={id}
          kind={kind}
          title={title}
          draft={draft}
          useLink={useLink}
          save={{ state: saveState, action: saveAction, pending: saving, guard: saveGuard }}
          saveRef={saveRef}
          discard={{ state: discardState, action: discardAction, pending: discarding, guard: discardGuard }}
        />
      ) : (
        <form action={startAction} onSubmit={startGuard} className={ui.form}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="kind" value={kind} />
          <p className={ui.muted}>No draft yet. The template is filled in from this enquiry, and you edit it from there.</p>
          <SubmitButton pending={starting} pendingLabel="Creating" variant="quiet">
            Create from template
          </SubmitButton>
        </form>
      )}

      <FormMessage state={latest} pending={pending} />
    </section>
  );
}

/** One form's action and its last result, without the element reference (that travels separately). */
interface FormHandle {
  state: ActionState;
  action: (form: FormData) => void;
  pending: boolean;
  guard: (event: FormEvent<HTMLFormElement>) => void;
}

function DraftEditor({
  id,
  kind,
  title,
  draft,
  useLink,
  save,
  saveRef,
  discard,
}: {
  id: string;
  kind: DraftKind;
  title: string;
  draft: SavedDraft;
  useLink: { href: string; label: string; note: string } | null;
  save: FormHandle;
  saveRef: RefObject<HTMLFormElement | null>;
  discard: FormHandle;
}) {
  const fieldId = useId();
  const subjectId = `${fieldId}-subject`;
  const bodyId = `${fieldId}-body`;

  /*
   * The two fields are held here, not left to the browser, for one reason: a save the server rejects must
   * not wipe out what was typed. They follow the saved draft whenever that changes, and again after every
   * successful save, so the fields never show something older than what is stored.
   */
  const [text, setText] = useState({ subject: draft.subject, body: draft.body });
  const [synced, setSynced] = useState<{ subject: string; body: string; savedAt: string; result: ActionState }>({
    subject: draft.subject,
    body: draft.body,
    savedAt: draft.savedAt,
    result: save.state,
  });
  const draftChanged = synced.subject !== draft.subject || synced.body !== draft.body || synced.savedAt !== draft.savedAt;
  const justSaved = synced.result !== save.state && save.state.ok === true;
  if (draftChanged || synced.result !== save.state) {
    setSynced({ subject: draft.subject, body: draft.body, savedAt: draft.savedAt, result: save.state });
    if (draftChanged || justSaved) setText({ subject: draft.subject, body: draft.body });
  }

  const unsaved = text.subject !== draft.subject || text.body !== draft.body;
  const open = draft.openItems.length;
  const errors = save.state.errors ?? {};

  return (
    <div className={ui.stack}>
      <p className={ui.muted}>
        Last saved by {draft.savedBy} on {draft.savedAt}.
      </p>

      {open > 0 ? (
        <div className={`notice notice--warn ${ui.noticeBlock}`}>
          <p className={ui.strong}>
            {open} {open === 1 ? "item" : "items"} still to complete before this can be used
          </p>
          <details className={ui.disclosure}>
            <summary>
              <span>Show what is still in square brackets</span>
            </summary>
            <ul className={`list ${styles.openItems}`}>
              {draft.openItems.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </details>
        </div>
      ) : (
        <p className={ui.muted}>No instructions in square brackets are left in the saved text.</p>
      )}

      <form ref={saveRef} action={save.action} onSubmit={save.guard} className={ui.form} noValidate>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="kind" value={kind} />
        <div className="field">
          <label htmlFor={subjectId}>Subject</label>
          <input
            id={subjectId}
            name="subject"
            className="input"
            autoComplete="off"
            maxLength={SUBJECT_MAX}
            value={text.subject}
            onChange={(event) => setText((current) => ({ ...current, subject: event.target.value }))}
            aria-invalid={errors.subject ? true : undefined}
            aria-describedby={errors.subject ? `${subjectId}-error` : undefined}
          />
          {errors.subject ? (
            <p className="error" id={`${subjectId}-error`}>
              {errors.subject}
            </p>
          ) : null}
        </div>
        <div className="field">
          <label htmlFor={bodyId}>Text</label>
          <textarea
            id={bodyId}
            name="body"
            className={`textarea ${ui.bodyField}${kind === "proposal" ? ` ${ui.bodyFieldLong}` : ""}`}
            maxLength={BODY_MAX}
            spellCheck
            value={text.body}
            onChange={(event) => setText((current) => ({ ...current, body: event.target.value }))}
            aria-invalid={errors.body ? true : undefined}
            aria-describedby={`${bodyId}-hint${errors.body ? ` ${bodyId}-error` : ""}`}
          />
          <p className="hint" id={`${bodyId}-hint`}>
            {kind === "proposal"
              ? "A line starting with # is a heading in the print view, ## a section heading, - a bullet and 1. a numbered item."
              : "Plain text. Replace everything in [SQUARE BRACKETS] before you use it."}
          </p>
          {errors.body ? (
            <p className="error" id={`${bodyId}-error`}>
              {errors.body}
            </p>
          ) : null}
        </div>
        <div className={ui.actions}>
          <SubmitButton pending={save.pending}>Save draft</SubmitButton>
          <CopyButton targetId={bodyId} />
          <span className={styles.unsaved} role="status">
            {unsaved ? "You have changes that are not saved yet." : ""}
          </span>
        </div>
      </form>

      {useLink ? (
        <div className={styles.use}>
          <p>
            {useLink.href.startsWith("/") ? (
              <Link href={useLink.href} className={styles.useLink}>
                {useLink.label}
              </Link>
            ) : (
              <a href={useLink.href} className={styles.useLink}>
                {useLink.label}
              </a>
            )}
          </p>
          <p className="hint">{useLink.note}</p>
        </div>
      ) : null}

      <details className={`${ui.disclosure} ${ui.disclosureDanger}`} open={discard.state.ok === false}>
        <summary>
          <span>
            Discard draft<span className="visually-hidden">: {title}</span>
          </span>
        </summary>
        <form action={discard.action} onSubmit={discard.guard} className={`${ui.form} ${ui.disclosureBody}`}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="kind" value={kind} />
          <p className={ui.measure}>This removes the saved text for good. You can create a fresh draft from the template afterwards.</p>
          <SubmitButton pending={discard.pending} pendingLabel="Discarding" variant="danger">
            Discard draft
          </SubmitButton>
        </form>
      </details>
    </div>
  );
}
