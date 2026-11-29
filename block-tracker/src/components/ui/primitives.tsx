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
 * Estimated revenue against cost on a full-week scale. The marker is break-even;
 * anything past it is drawn in the success tone.
 */
export function BreakEvenTrack({
  revenue,
  cost,
  fullWeek,
  fullWeekProfit,
}: {
  revenue: number;
  cost: number;
  /** Full-week estimated revenue: sets the scale of the track. */
  fullWeek: number;
  /** Full-week profit target, named at the right-hand end (revenue less cost). */
  fullWeekProfit: number;
}) {
  const scale = Math.max(fullWeek, cost, revenue, 1);
  const pct = (n: number) => Math.max(0, Math.min(100, (n / scale) * 100));
  const marker = pct(cost);
  const below = pct(Math.min(revenue, cost));
  const over = pct(revenue) - marker;
  const nearEnd = marker > 68;
  const nearStart = marker < 32;
  return (
    <div
      className="track"
      role="img"
      aria-label={`Estimated revenue ${formatRMShort(revenue)}. Break-even at ${formatRMShort(cost)}. Full-week profit target ${formatRMShort(fullWeekProfit)}.`}
    >
      <div className="track__bar">
        <div className="track__fill" style={{ width: `${below}%`, borderRadius: over > 0 ? "999px 0 0 999px" : undefined }} />
        {over > 0 ? <div className="track__fill track__fill--over" style={{ left: `${marker}%`, width: `${over}%` }} /> : null}
        <span className="track__marker" style={{ left: `${marker}%` }} />
      </div>
      <div className="track__scale" aria-hidden="true">
        <span>{nearStart ? "" : "RM 0"}</span>
        <span
          className="track__be"
          style={nearEnd ? { right: 0 } : { left: `max(0px, calc(${marker}% - 58px))` }}
        >
          Break-even {formatRMShort(cost)}
        </span>
        <span>{nearEnd ? "" : `Full week ${formatRMShort(fullWeekProfit)} profit`}</span>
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
