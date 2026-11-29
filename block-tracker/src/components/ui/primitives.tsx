import type { ReactNode } from "react";
import { STATE_LABEL, type BlockState, type Cell } from "@/lib/blocks.ts";
import { formatRMShort } from "@/lib/money.ts";

/** compact drops ".00" on whole amounts, for headline figures. Tables keep decimals so columns align. */
export function Money({
  value,
  signed = false,
  compact = false,
  flat = false,
}: {
  value: number;
  signed?: boolean;
  compact?: boolean;
  /** flat sets "RM" at the same size as the figure, for tables and statements. */
  flat?: boolean;
}) {
  const abs = Math.abs(value);
  const [whole, dec] = abs.toFixed(2).split(".");
  const grouped = Number(whole).toLocaleString("en-MY");
  const sign = value < 0 ? "−" : signed && value > 0 ? "+" : "";
  return (
    <span className={flat ? "money money--flat" : "money"}>
      <span className="money__cur">RM</span>
      {sign}
      {grouped}
      {compact && dec === "00" ? null : <span className="money__dec">.{dec}</span>}
    </span>
  );
}

export function Progress({
  value,
  label,
  valueText,
  tone = "accent",
  small = false,
}: {
  value: number;
  label: string;
  valueText?: string;
  tone?: "accent" | "success";
  small?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, value));
  const cls = ["progress", tone === "success" ? "progress--success" : ""].join(" ").trim();
  void small;
  return (
    <div
      className={cls}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.floor(pct)}
      aria-valuetext={valueText}
    >
      <div className="progress__fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** The week as ten segments: five days, AM and PM. Confirmed blocks fill in the brand colour. */
export function WeekSegments({ cells }: { cells: Cell[] }) {
  const confirmed = cells.filter((c) => c.state === "confirmed" || c.state === "late").length;
  const days = [0, 2, 4, 6, 8].map((i) => cells.slice(i, i + 2));
  return (
    <div className="segs" role="img" aria-label={`${confirmed} of ${cells.length} blocks confirmed`}>
      {days.map((pair, d) => (
        <span key={pair[0].date} className="segs__day">
          {pair.map((c, k) => {
            const state = c.state === "confirmed" || c.state === "late" || c.state === "missed" ? c.state : c.due ? "due" : "open";
            return <i key={c.slot} className={`segs__seg segs__seg--${state}`} style={{ ["--i" as string]: d * 2 + k }} />;
          })}
        </span>
      ))}
    </div>
  );
}

/**
 * Fees earned against the weekly target, with what is still due this week shown as a lighter
 * stretch after it. The marker is the target; earned beyond it is drawn in the success tone.
 */
export function TargetTrack({ earned, dueOpen, target }: { earned: number; dueOpen: number; target: number }) {
  const scale = Math.max(target, earned + dueOpen, 1);
  const pct = (n: number) => Math.max(0, Math.min(100, (n / scale) * 100));
  const marker = pct(target);
  const e = pct(earned);
  const base = Math.min(e, marker);
  const over = Math.max(e - marker, 0);
  const due = Math.max(pct(earned + dueOpen) - e, 0);
  const nearEnd = marker > 68;
  const nearStart = marker < 32;
  return (
    <div
      className="track"
      role="img"
      aria-label={`Fees earned ${formatRMShort(earned)} of a ${formatRMShort(target)} target. A further ${formatRMShort(dueOpen)} is due this week.`}
    >
      <div className="track__bar">
        <div className="track__fill" style={{ width: `${base}%`, borderRadius: 0 }} />
        {over > 0 ? <div className="track__fill track__fill--over" style={{ left: `${marker}%`, width: `${over}%` }} /> : null}
        {due > 0 ? <div className="track__fill track__fill--due" style={{ left: `${e}%`, width: `${due}%` }} /> : null}
        <span className="track__marker" style={{ left: `${marker}%` }} />
      </div>
      <div className="track__scale" aria-hidden="true">
        <span>{nearStart ? "" : "RM 0"}</span>
        <span className="track__be" style={nearEnd ? { right: 0 } : { left: `max(0px, calc(${marker}% - 52px))` }}>
          Target {formatRMShort(target)}
        </span>
      </div>
      <div className="track__legend" aria-hidden="true">
        <span>
          <i className="sw sw--earned" />
          Earned
        </span>
        <span>
          <i className="sw sw--due" />
          Due this week
        </span>
      </div>
    </div>
  );
}

export function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span className="avatar" aria-hidden="true">
      {initials}
    </span>
  );
}

export function StatusLabel({ state, children }: { state: BlockState | "due"; children?: ReactNode }) {
  return (
    <span className={`status status--${state}`}>
      <span className="status__dot" aria-hidden="true" />
      {children ?? (state === "due" ? "Check-in due" : STATE_LABEL[state])}
    </span>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
    </div>
  );
}
