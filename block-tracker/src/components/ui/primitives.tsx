import type { ReactNode } from "react";
import { STATE_LABEL, type BlockState } from "@/lib/blocks.ts";

export function Money({ value, signed = false }: { value: number; signed?: boolean }) {
  const abs = Math.abs(value);
  const [whole, dec] = abs.toFixed(2).split(".");
  const grouped = Number(whole).toLocaleString("en-MY");
  const sign = value < 0 ? "−" : signed && value > 0 ? "+" : "";
  return (
    <span className="money">
      <span className="money__cur">RM</span>
      {sign}
      {grouped}
      <span className="money__dec">.{dec}</span>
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
  const cls = ["progress", tone === "success" ? "progress--success" : "", small ? "progress--sm" : ""].join(" ").trim();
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

export function Ring({ value, max, size = 56, label }: { value: number; max: number; size?: number; label: string }) {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.min(1, max === 0 ? 0 : value / max));
  return (
    <span className={value >= max ? "ring ring--done" : "ring"} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle
          className="ring__value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="ring__text" aria-hidden="true">
        <strong>{value}</strong>/{max}
      </span>
    </span>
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
