export type Status = "now" | "testing" | "planned";

const LABEL: Record<Status, string> = {
  now: "Available now",
  testing: "Built, in testing",
  planned: "Planned",
};

const CLASS: Record<Status, string> = {
  now: "status--now",
  testing: "status--pilot",
  planned: "status--planned",
};

/** The label is text, so the status never depends on colour alone. */
export function StatusTag({ status, label }: { status: Status; label?: string }) {
  return <span className={`status ${CLASS[status]}`}>{label ?? LABEL[status]}</span>;
}

export const statusLabel = (status: Status): string => LABEL[status];
