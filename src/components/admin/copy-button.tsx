"use client";

import { useState } from "react";
import ui from "@/components/admin/ui.module.css";
import { useHydrated } from "@/components/admin/use-action-form";

type Outcome = { kind: "copied" | "failed"; at: number } | null;

/**
 * Copies the current contents of a text field to the clipboard and says so.
 *
 * It needs JavaScript and the browser's clipboard, so until both are known to be there no button is shown:
 * the text can always be selected and copied by hand. The outcome is announced in a live region.
 */
export function CopyButton({ targetId, label = "Copy to clipboard" }: { targetId: string; label?: string }) {
  const hydrated = useHydrated();
  const [outcome, setOutcome] = useState<Outcome>(null);
  const available = hydrated && typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function";

  const copy = async () => {
    const field = document.getElementById(targetId);
    const text = field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement ? field.value : "";
    try {
      await navigator.clipboard.writeText(text);
      setOutcome({ kind: "copied", at: Date.now() });
    } catch {
      setOutcome({ kind: "failed", at: Date.now() });
    }
  };

  return (
    <>
      {available ? (
        <button type="button" className="button button--quiet" onClick={copy}>
          {label}
        </button>
      ) : null}
      <span role="status" aria-live="polite" className={ui.muted}>
        {outcome ? (
          <span key={outcome.at}>
            {outcome.kind === "copied"
              ? "Copied the text as it appears above."
              : "The browser would not copy it. Select the text and copy it yourself."}
          </span>
        ) : null}
      </span>
    </>
  );
}
