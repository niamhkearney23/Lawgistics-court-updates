"use client"; // Error boundaries must be Client Components.

import Link from "next/link";
import { useEffect } from "react";
import ui from "@/components/admin/ui.module.css";

/**
 * Shown when a pipeline page fails to load, for example because the database could not be reached.
 * It says only what is known: the page did not load. The technical detail goes to the console and the
 * server log; in production the browser is given a reference number, not the error itself.
 */
export default function PipelineError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  return (
    <div className={`wrap ${ui.page} ${ui.stack}`}>
      <h1 className={ui.title}>This page could not be loaded</h1>
      <p className={ui.measure} role="alert">
        Something went wrong while this page was being prepared. Try again. If you had just saved a change, check whether it went through
        before making it again. If this keeps happening, check that the database is reachable.
      </p>
      {digest ? <p className={ui.muted}>Reference for the server log: {digest}</p> : null}
      <p className={ui.actions}>
        <button type="button" className="button" onClick={() => retry()}>
          Try again
        </button>
        <Link href="/admin" className={ui.tapLink}>
          Back to the pipeline
        </Link>
      </p>
    </div>
  );
}
