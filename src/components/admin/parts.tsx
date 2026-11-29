import type { ReactNode } from "react";
import { stageLabel, type StageId } from "@/lib/pipeline";
import ui from "./ui.module.css";

/**
 * A headed block of a pipeline page. "spread" puts the heading and its short explanation in a margin
 * column on wide screens, the way the public site lays out its sections; "stack" keeps the full width
 * for tables.
 */
export function Section({
  id,
  title,
  intro,
  layout = "stack",
  children,
}: {
  id: string;
  title: ReactNode;
  intro?: ReactNode;
  layout?: "stack" | "spread";
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`${ui.block}${layout === "spread" ? ` ${ui.blockSpread}` : ""}`}>
      <div className={ui.blockHead}>
        <h2 id={`${id}-title`} className={ui.heading}>
          {title}
        </h2>
        {intro ? <div className={ui.blockIntro}>{intro}</div> : null}
      </div>
      <div className={ui.blockBody}>{children}</div>
    </section>
  );
}

/** The stage, in words. Closed is quieter; nothing depends on the colour. */
export function StageTag({ stage }: { stage: StageId }) {
  return <span className={`status ${stage === "closed" ? ui.tagQuiet : ui.tag}`}>{stageLabel(stage)}</span>;
}

/** An empty cell: a dash to the eye, words to a screen reader. */
export function Nothing({ label = "None" }: { label?: string }) {
  return (
    <>
      <span aria-hidden="true" className={ui.muted}>
        –
      </span>
      <span className="visually-hidden">{label}</span>
    </>
  );
}
