import { Fragment, type CSSProperties, type ReactNode } from "react";
import { cx } from "./cx";
import styles from "./figure.module.css";

export interface FigureLabel {
  /** Position in the drawing's own units. */
  x: number;
  y: number;
  text: string;
  /** Which end of the label sits at x. Defaults to the start. */
  anchor?: "start" | "middle" | "end";
  /** A width, in drawing units, for labels that may wrap. */
  w?: number;
  /** Whether y is the middle of the label (the default) or its top edge. */
  v?: "middle" | "top";
  muted?: boolean;
}

/**
 * A drawing with its labels. The drawing is inline SVG, scaled to the column; the labels are real text laid over it by
 * percentage, so they stay a readable 13px or more at every size instead of shrinking with the drawing. The whole
 * figure is one image to assistive technology, described in `alt` (an empty `alt` hides a figure that another one describes).
 */
export function Figure({
  w,
  h,
  alt,
  labels = [],
  className,
  children,
}: {
  w: number;
  h: number;
  alt: string;
  labels?: readonly FigureLabel[];
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(styles.fig, className)}
      style={{ aspectRatio: `${w} / ${h}` }}
      {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })}
    >
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
        {children}
      </svg>
      {labels.map((label) => {
        const style: CSSProperties = {
          left: `${(label.x / w) * 100}%`,
          top: `${(label.y / h) * 100}%`,
          width: label.w ? `${(label.w / w) * 100}%` : undefined,
        };
        return (
          <span key={`${label.text}-${label.x}-${label.y}`} className={cx(styles.tag, label.muted && styles.muted)} data-a={label.anchor ?? "start"} data-v={label.v} data-wrap={label.w ? "" : undefined} style={style} aria-hidden="true">
            {label.text.split(" ").map((word, i) => (
              <Fragment key={`${word}-${i}`}>
                {i > 0 ? " " : null}
                <span className={styles.word}>{word}</span>
              </Fragment>
            ))}
          </span>
        );
      })}
    </div>
  );
}
