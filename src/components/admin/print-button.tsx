"use client";

import { useHydrated } from "@/components/admin/use-action-form";

/**
 * Opens the browser's print dialog, where "Save as PDF" is one of the printers.
 * Shown only once JavaScript is running; without it the browser's own Print command does the same job.
 */
export function PrintButton() {
  const hydrated = useHydrated();
  if (!hydrated) return null;
  return (
    <button type="button" className="button no-print" onClick={() => window.print()}>
      Print or save as PDF
    </button>
  );
}
