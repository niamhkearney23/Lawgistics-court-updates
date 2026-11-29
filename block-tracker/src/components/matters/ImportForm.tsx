"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { adminImport, type ImportState } from "@/app/actions";
import { Money } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

function Buttons({ canImport }: { canImport: boolean }) {
  const { pending } = useFormStatus();
  return (
    <div className="row">
      <button
        type="submit"
        name="intent"
        value="preview"
        className="btn btn--quiet"
        disabled={pending}
      >
        {pending ? "Reading" : "Preview"}
      </button>
      <button
        type="submit"
        name="intent"
        value="import"
        className="btn"
        disabled={pending || !canImport}
      >
        Import
      </button>
      {!canImport ? (
        <span className="secondary small">
          Preview first to see what will change.
        </span>
      ) : null}
    </div>
  );
}

/** Paste a Core Matter export (or choose a CSV), preview what it would do, then import. */
export function ImportForm() {
  const [state, action] = useActionState<ImportState, FormData>(
    adminImport,
    null,
  );
  const [text, setText] = useState("");
  const [previewed, setPreviewed] = useState(false);
  const toast = useToast();
  const p = state?.preview;

  useEffect(() => {
    if (state?.ok) {
      toast(state.ok);
      setText("");
      setPreviewed(false);
    } else if (state?.preview) setPreviewed(true);
  }, [state, toast]);

  return (
    <form action={action} className="stack">
      <div className="field">
        <label htmlFor="import-text">Paste the export</label>
        <textarea
          id="import-text"
          name="text"
          className="input input--area"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPreviewed(false);
          }}
          rows={9}
          spellCheck={false}
          placeholder={
            "Matter no\tDescription\tDue date\tFee\nKL-20301\tDefence filed\t3/12/2026\t3000"
          }
        />
      </div>
      <div className="field">
        <label htmlFor="import-file">Or choose a CSV file</label>
        <input
          id="import-file"
          name="file"
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/plain"
          className="input input--file"
          onChange={() => setPreviewed(false)}
        />
        <span className="field__hint">
          A file takes the place of pasted text. Up to 2 MB.
        </span>
      </div>

      <Buttons
        canImport={
          previewed && !!p && (p.newMilestones > 0 || p.newMatters > 0)
        }
      />

      {state?.error ? (
        <p role="alert" className="form-error">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="form-ok">
          {state.ok}
        </p>
      ) : null}

      {p && !state?.ok ? (
        <section className="import-preview" aria-label="Import preview">
          <div className="figures" style={{ ["--cols" as string]: 4 }}>
            <div className="figure">
              <p className="eyebrow">Milestones to add</p>
              <p className="figure__value">{p.newMilestones}</p>
              <p className="figure__note num">
                Fees <Money value={p.fees} flat compact />
              </p>
            </div>
            <div className="figure">
              <p className="eyebrow">New matters</p>
              <p className="figure__value">{p.newMatters}</p>
              <p className="figure__note">
                {p.existingMatters} already in the app
              </p>
            </div>
            <div className="figure">
              <p className="eyebrow">Already there</p>
              <p className="figure__value">{p.duplicates}</p>
              <p className="figure__note">Skipped</p>
            </div>
            <div className="figure">
              <p className="eyebrow">Cannot read</p>
              <p
                className={
                  p.invalid.length
                    ? "figure__value is-negative"
                    : "figure__value"
                }
              >
                {p.invalid.length}
              </p>
              <p className="figure__note">Of {p.rows} rows</p>
            </div>
          </div>
          <p className="footnote">
            Columns read: {p.columns.join(", ")}. Dates are read as
            day/month/year.
          </p>
          {p.unknownLawyers.length ? (
            <p className="footnote">
              No account named{" "}
              {p.unknownLawyers.map((n) => `"${n}"`).join(", ")}. Those matters
              will be created without a lawyer; assign them afterwards.
            </p>
          ) : null}
          {p.invalid.length ? (
            <ul className="import-issues">
              {p.invalid.slice(0, 20).map((r) => (
                <li key={r.line}>
                  <span className="mono">Row {r.line}</span> {r.message}
                </li>
              ))}
              {p.invalid.length > 20 ? (
                <li>And {p.invalid.length - 20} more.</li>
              ) : null}
            </ul>
          ) : null}
        </section>
      ) : null}
    </form>
  );
}
