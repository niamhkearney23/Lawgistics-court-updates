import styles from "./status-tag.module.css";

export type Status = "now" | "testing" | "planned";

const LABEL: Record<Status, string> = {
  now: "Available today",
  testing: "Built, in testing",
  planned: "Planned",
};

/**
 * A status chip. The state is carried by the words and by the shape of the mark beside them (a solid square,
 * a dashed square, a dotted square), never by colour, so it reads the same in greyscale and to a colour-blind reader.
 */
export function StatusTag({ status, label }: { status: Status; label?: string }) {
  return (
    <span className={`${styles.chip} ${styles[status]}`}>
      <span className={styles.mark} aria-hidden="true" />
      {label ?? LABEL[status]}
    </span>
  );
}

export const statusLabel = (status: Status): string => LABEL[status];
