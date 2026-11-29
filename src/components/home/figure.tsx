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
  crop = 0,
  padX = 0,
  padY = 0,
  alt,
  labels = [],
  className,
  children,
}: {
  w: number;
  h: number;
  /** Drawing units trimmed off the left edge, so the leftmost line of the drawing sits exactly on the column's edge. */
  crop?: number;
  /** Drawing units of empty sheet added to the left and the right, so a drawing can sit inside a frame of its own. */
  padX?: number;
  /** Drawing units of empty sheet added above and below, so a drawing can share the proportions of its neighbour. */
  padY?: number;
  alt: string;
  labels?: readonly FigureLabel[];
  className?: string;
  children: ReactNode;
}) {
  const shown = w - crop + 2 * padX;
  const sheetH = h + 2 * padY;
  return (
    <div
      className={cx(styles.fig, className)}
      style={{ aspectRatio: `${shown} / ${sheetH}` }}
      {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })}
    >
      <svg viewBox={`${crop - padX} ${-padY} ${shown} ${sheetH}`} aria-hidden="true" focusable="false">
        {children}
      </svg>
      {labels.map((label) => {
        const style: CSSProperties = {
          left: `${((label.x - crop + padX) / shown) * 100}%`,
          top: `${((label.y + padY) / sheetH) * 100}%`,
          width: label.w ? `${(label.w / shown) * 100}%` : undefined,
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
