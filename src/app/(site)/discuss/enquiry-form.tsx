"use client";

import { Component, useActionState, useEffect, useRef, type ComponentPropsWithoutRef, type MouseEvent, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { site } from "@/content/site";
import { TEAM_SIZES, TIMINGS, TOOL_OPTIONS } from "@/lib/pipeline";
import { type EnquiryFormState, type EnquiryFormValues, submitEnquiry } from "./actions";
import styles from "./discuss.module.css";

/**
 * The public enquiry form.
 *
 * Every control is an ordinary named input and the form posts straight to the server action, so it works
 * with JavaScript switched off. There is no success state here on purpose: the only way a visitor is told
 * their enquiry arrived is the redirect the action makes once the enquiry is saved.
 *
 * Two parts: EnquiryFields is the form itself; EnquiryForm wraps it so that a submission which gets no
 * answer (a dropped connection) brings the form back filled in, instead of replacing the page with an error.
 *
 * The three props come from server-side modules (the hidden field's name, the stored consent wording and
 * the length limits), passed in by the page so that none of that code is shipped to the browser.
 */

export interface EnquiryFormProps {
  /** The name of the field no person can see (HONEYPOT_FIELD in src/lib/intake.ts). */
  honeypotField: string;
  /** privacy.consentWording, shown exactly as it is stored with the enquiry. */
  consentWording: string;
  /** LIMITS from src/lib/validation.ts, for the fields on this form. */
  limits: { name: number; firmName: number; email: number; phone: number; toolsOther: number; mainProblem: number };
}

const INITIAL: EnquiryFormState = {
  status: "idle",
  message: "",
  errors: {},
  values: { name: "", firmName: "", email: "", phone: "", teamSize: "", tools: [], toolsOther: "", mainProblem: "", timing: "", consent: "" },
  attempt: 0,
};

/** Each question, in the order it appears, with the control a link in the error list should land on. */
const QUESTIONS = [
  { key: "name", target: "enquiry-name" },
  { key: "firmName", target: "enquiry-firmName" },
  { key: "email", target: "enquiry-email" },
  { key: "phone", target: "enquiry-phone" },
  { key: "teamSize", target: "enquiry-teamSize-0" },
  { key: "tools", target: "enquiry-tools-0" },
  { key: "toolsOther", target: "enquiry-toolsOther" },
  { key: "mainProblem", target: "enquiry-mainProblem" },
  { key: "timing", target: "enquiry-timing-0" },
  { key: "consent", target: "enquiry-consent" },
] as const;

/** The parts of the page's own address that say where a visitor came from. */
const SOURCE_KEYS = ["utm_source", "utm_medium", "utm_campaign", "from"] as const;
const SOURCE_DETAIL_MAX = 200;

/**
 * Shown when the browser never heard back. It cannot say "nothing was sent", because the request may have
 * arrived before the connection dropped, and it must not say "received" either.
 */
const NO_ANSWER = `We did not get an answer from our server, so we cannot confirm that your enquiry reached us. Your answers are still here. Check your connection and send it again. If it keeps happening, please email ${site.contactEmail} and we will pick it up from there.`;

/** The answers as they stand in the form right now. The hidden field is deliberately left out. */
function readAnswers(form: HTMLFormElement): EnquiryFormValues {
  const data = new FormData(form);
  const text = (key: string): string => {
    const value = data.get(key);
    return typeof value === "string" ? value : "";
  };
  return {
    name: text("name"),
    firmName: text("firmName"),
    email: text("email"),
    phone: text("phone"),
    teamSize: text("teamSize"),
    tools: data.getAll("tools").filter((value): value is string => typeof value === "string"),
    toolsOther: text("toolsOther"),
    mainProblem: text("mainProblem"),
    timing: text("timing"),
    consent: text("consent") === "yes" ? "yes" : "",
  };
}

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  const present = ids.filter(Boolean);
  return present.length > 0 ? present.join(" ") : undefined;
}

/** Makes the contact address in a message something the person can act on. */
function withContactLink(message: string): ReactNode {
  const at = message.indexOf(site.contactEmail);
  if (at < 0) return message;
  return (
    <>
      {message.slice(0, at)}
      <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
      {message.slice(at + site.contactEmail.length)}
    </>
  );
}

/** With JavaScript, a link in the error list moves focus to the field without adding to the browser's history. */
function jumpTo(event: MouseEvent<HTMLAnchorElement>, id: string) {
  const control = document.getElementById(id);
  if (!control) return;
  event.preventDefault();
  (control.closest("[data-question]") ?? control).scrollIntoView();
  control.focus({ preventScroll: true });
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p className="error" id={id}>
      <span className="visually-hidden">Error: </span>
      {message}
    </p>
  );
}

type TextFieldProps = Omit<ComponentPropsWithoutRef<"input">, "id" | "className" | "aria-invalid" | "aria-describedby"> & {
  id: string;
  label: string;
  optional?: boolean;
  hint?: string;
  error: string | undefined;
};

function TextField({ id, label, optional, hint, error, ...input }: TextFieldProps) {
  return (
    <div className="field" data-question>
      <label htmlFor={id}>
        {label}
        {optional ? <span className="optional"> (optional)</span> : null}
      </label>
      {hint ? (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      <input
        id={id}
        className="input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hint && `${id}-hint`, error && `${id}-error`)}
        {...input}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function RadioGroup({
  name,
  legend,
  options,
  chosen,
  error,
}: {
  name: string;
  legend: string;
  options: readonly { id: string; label: string }[];
  chosen: string;
  error: string | undefined;
}) {
  const id = `enquiry-${name}`;
  return (
    <fieldset
      className={`field ${styles.group}`}
      data-question
      role="radiogroup"
      aria-labelledby={`${id}-legend`}
      aria-required="true"
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(error && `${id}-error`)}
    >
      <legend id={`${id}-legend`}>{legend}</legend>
      <div className={styles.choices}>
        {options.map((option, index) => (
          <label key={option.id} className="choice">
            <input type="radio" id={`${id}-${index}`} name={name} value={option.id} required defaultChecked={chosen === option.id} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  );
}

function EnquiryFields({
  honeypotField,
  consentWording,
  limits,
  initial,
  onSend,
  onAnswer,
}: EnquiryFormProps & { initial: EnquiryFormState; onSend: (answers: EnquiryFormValues) => void; onAnswer: () => void }) {
  const [state, formAction, pending] = useActionState(submitEnquiry, initial);
  const noticeRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLInputElement>(null);
  const { errors, values } = state;

  // The server answered (or the form has only just been built), so no submission is waiting on a reply.
  useEffect(() => {
    onAnswer();
  }, [state, onAnswer]);

  // A form that came back: put the person on the explanation, which a screen reader then reads out.
  useEffect(() => {
    if (state.status !== "idle") noticeRef.current?.focus();
  }, [state]);

  // Where the visitor came from, read from this page's own address once it is in a browser. Doing it here,
  // and not on the server, is what lets the page be prerendered. Without JavaScript the field stays empty.
  useEffect(() => {
    const field = sourceRef.current;
    if (!field) return;
    const query = new URLSearchParams(window.location.search);
    const parts: string[] = [];
    for (const key of SOURCE_KEYS) {
      const value = query.get(key)?.trim();
      if (value) parts.push(`${key}=${value}`);
    }
    field.value = parts.join("; ").slice(0, SOURCE_DETAIL_MAX);
  }, [state]);

  const problems = [
    ...QUESTIONS.flatMap((question) => {
      const message = errors[question.key];
      return message ? [{ key: question.key as string, target: question.target as string | null, message }] : [];
    }),
    // Anything the server reported that is not one of the questions above is still shown, without a link.
    ...Object.entries(errors)
      .filter(([key]) => !QUESTIONS.some((question) => question.key === key))
      .map(([key, message]) => ({ key, target: null, message })),
  ];

  return (
    <form action={formAction} onSubmit={(event) => onSend(readAnswers(event.currentTarget))} className={styles.form} noValidate>
      {/* No value is set here: the effect above fills it in, and React leaves it alone on later renders. */}
      <input type="hidden" name="sourceDetail" ref={sourceRef} />

      {/*
        Keyed on the number of times the form has come back, so every control is rebuilt from the answers the
        server echoed. Nothing the person typed is lost, whatever React or the browser would have reset.
      */}
      <div key={state.attempt} className={styles.fields}>
        {state.status !== "idle" ? (
          <div ref={noticeRef} className={`notice notice--error ${styles.problem}`} role="alert" tabIndex={-1}>
            <p className={styles.problemTitle}>{withContactLink(state.message)}</p>
            {problems.length > 0 ? (
              <ul className={styles.problemList}>
                {problems.map(({ key, target, message }) => (
                  <li key={key}>
                    {target ? (
                      <a href={`#${target}`} onClick={(event) => jumpTo(event, target)}>
                        {message}
                      </a>
                    ) : (
                      message
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        <p className="small muted">Every question is required unless it says optional.</p>

        <TextField
          id="enquiry-name"
          name="name"
          label="Your name"
          autoComplete="name"
          autoCapitalize="words"
          required
          maxLength={limits.name}
          defaultValue={values.name}
          error={errors.name}
        />

        <TextField
          id="enquiry-firmName"
          name="firmName"
          label="Firm, or the name you plan to practise under"
          autoComplete="organization"
          required
          maxLength={limits.firmName}
          defaultValue={values.firmName}
          error={errors.firmName}
        />

        <TextField
          id="enquiry-email"
          name="email"
          type="email"
          label="Work email"
          hint="We reply to this address. A personal address is fine if you have not opened yet."
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={limits.email}
          defaultValue={values.email}
          error={errors.email}
        />

        <TextField
          id="enquiry-phone"
          name="phone"
          type="tel"
          label="Phone or WhatsApp"
          optional
          autoComplete="tel"
          maxLength={limits.phone}
          defaultValue={values.phone}
          error={errors.phone}
        />

        {/* Out of sight and out of the tab order and the accessibility tree. Only a program fills it in. */}
        <div className="visually-hidden" aria-hidden="true">
          <label htmlFor="enquiry-leave-empty">If you are a person, leave this field empty</label>
          <input type="text" id="enquiry-leave-empty" name={honeypotField} tabIndex={-1} autoComplete="off" />
        </div>

        <RadioGroup name="teamSize" legend="How many people are in the practice?" options={TEAM_SIZES} chosen={values.teamSize} error={errors.teamSize} />

        <fieldset
          className={`field ${styles.group}`}
          data-question
          aria-describedby={describedBy("enquiry-tools-hint", errors.tools && "enquiry-tools-error")}
        >
          <legend>
            What do you use day to day?<span className="optional"> (optional)</span>
          </legend>
          <p className="hint" id="enquiry-tools-hint">
            Tick any that apply.
          </p>
          <div className={`${styles.choices} ${styles.choicesColumns}`}>
            {TOOL_OPTIONS.map((option, index) => (
              <label key={option.id} className="choice">
                <input type="checkbox" id={`enquiry-tools-${index}`} name="tools" value={option.id} defaultChecked={values.tools.includes(option.id)} />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          <FieldError id="enquiry-tools-error" message={errors.tools} />
          <div className={styles.other}>
            <TextField
              id="enquiry-toolsOther"
              name="toolsOther"
              label="Anything else, such as the name of a practice system"
              optional
              autoComplete="off"
              maxLength={limits.toolsOther}
              defaultValue={values.toolsOther}
              error={errors.toolsOther}
            />
          </div>
        </fieldset>

        <div className="field" data-question>
          <label htmlFor="enquiry-mainProblem">What is the main thing you want fixed?</label>
          <p className="hint" id="enquiry-mainProblem-hint">
            A sentence or two is enough. For example: enquiries come in on three people&rsquo;s phones and we only find out when the client chases.
          </p>
          <textarea
            id="enquiry-mainProblem"
            name="mainProblem"
            className="textarea"
            rows={6}
            required
            maxLength={limits.mainProblem}
            defaultValue={values.mainProblem}
            // Tabbing into a text box at the foot of the screen, a browser shows only its first line.
            // Bring the whole box, and its focus outline, into view.
            onKeyUp={(event) => {
              if (event.key === "Tab") event.currentTarget.scrollIntoView({ block: "nearest" });
            }}
            aria-invalid={errors.mainProblem ? true : undefined}
            aria-describedby={describedBy("enquiry-mainProblem-hint", errors.mainProblem && "enquiry-mainProblem-error")}
          />
          <FieldError id="enquiry-mainProblem-error" message={errors.mainProblem} />
        </div>

        <RadioGroup name="timing" legend="When would you want to start?" options={TIMINGS} chosen={values.timing} error={errors.timing} />

        <div className={styles.consent} data-question>
          <label className="choice" htmlFor="enquiry-consent">
            <input
              type="checkbox"
              id="enquiry-consent"
              name="consent"
              value="yes"
              required
              defaultChecked={values.consent === "yes"}
              aria-invalid={errors.consent ? true : undefined}
              aria-describedby={describedBy(errors.consent && "enquiry-consent-error")}
            />
            <span>{consentWording}</span>
          </label>
          <FieldError id="enquiry-consent-error" message={errors.consent} />
          {/*
            A plain link, not next/link, on purpose. A full page load lets the browser's Back button bring the
            form back with everything that was typed; a client-side navigation would rebuild it empty.
          */}
          <p>
            <a href="/privacy" className={styles.privacyLink}>
              Read the privacy notice
            </a>
          </p>
        </div>
      </div>

      <div className={styles.send}>
        <button type="submit" className="button" disabled={pending} aria-disabled={pending ? true : undefined}>
          {pending ? "Sending" : "Send enquiry"}
        </button>
        <span className="visually-hidden" role="status">
          {pending ? "Sending your enquiry." : ""}
        </span>
        <p className="hint">We reply {site.replyPromise}. Sending this form does not add you to a mailing list.</p>
      </div>
    </form>
  );
}

interface RecoveryState {
  /** How many times a submission has gone unanswered. Each one rebuilds the form from the answers kept below. */
  failures: number;
  /** The answers as they stood when Send was pressed, while that submission is still waiting for a reply. */
  sent: EnquiryFormValues | null;
  /** The answers the rebuilt form starts from. */
  recovered: EnquiryFormValues | null;
  /** Something thrown while the form was rendering, waiting to be sorted into "unanswered send" or "real fault". */
  caught: { error: unknown } | null;
}

/**
 * The form, with one safeguard around it.
 *
 * When a submission gets no answer (the connection dropped, or the server failed outright), React throws
 * while rendering the form, and without this the site's error page would replace it and everything typed
 * would be gone. This catches that one case and puts the form back with the person's answers and a message
 * that says exactly what is known: no answer came, so nothing is confirmed.
 *
 * It never turns anything into a success. A saved enquiry is confirmed by a redirect, which Next.js delivers
 * as a thrown value: unstable_rethrow passes that straight on. A fault that is not an unanswered submission
 * is passed on too, to the site's error page.
 */
export class EnquiryForm extends Component<EnquiryFormProps, RecoveryState> {
  state: RecoveryState = { failures: 0, sent: null, recovered: null, caught: null };

  static getDerivedStateFromError(error: unknown): Partial<RecoveryState> {
    unstable_rethrow(error);
    return { caught: { error } };
  }

  static getDerivedStateFromProps(_props: EnquiryFormProps, state: RecoveryState): Partial<RecoveryState> | null {
    if (state.caught && state.sent) {
      return { failures: state.failures + 1, recovered: state.sent, sent: null, caught: null };
    }
    return null;
  }

  /** Send was pressed: keep the answers until the server has replied. */
  private remember = (answers: EnquiryFormValues) => {
    this.setState({ sent: answers });
  };

  /** The server replied, so whatever goes wrong from here on is not an unanswered submission. */
  private settle = () => {
    this.setState((current) => (current.sent ? { sent: null } : null));
  };

  render() {
    const { failures, recovered, caught } = this.state;
    if (caught) throw caught.error;
    const initial: EnquiryFormState = recovered ? { status: "unconfirmed", message: NO_ANSWER, errors: {}, values: recovered, attempt: 0 } : INITIAL;
    return <EnquiryFields key={failures} {...this.props} initial={initial} onSend={this.remember} onAnswer={this.settle} />;
  }
}
