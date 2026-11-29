import { LOCKUP, MARK, WORDMARK } from "./logo-data";
import styles from "./logo.module.css";

/**
 * The Lawgistics logo (data and how it was made: logo-data.ts).
 *
 * `LogoMark` is the block L on its own. `Logo` is the mark with the word beside it. The "OS" is part of the logo
 * only for the software, so it is a separate switch (`os`) and is off everywhere that speaks for the company: the
 * header, the footer and the icons say "Lawgistics" and nothing else.
 *
 * Both draw with the teal tints of the artwork. They are the one place on the public site that is not navy and
 * off-white: the interface itself has no accent colour. `tone` picks the set made for a light or a dark ground.
 * The word takes the surrounding text colour. Under forced colours (Windows high contrast) every face is redrawn
 * in system colours, because the tints would otherwise disappear against the reader's own background.
 */

export type LogoTone = "light" | "dark";

function Cubes() {
  return (
    <>
      {MARK.cubes.map((cube) => (
        <g key={cube.id} data-palette={cube.palette}>
          <path className={styles.silhouette} d={cube.silhouette} />
          <path className={styles.top} d={cube.top} />
          <path className={styles.right} d={cube.right} />
        </g>
      ))}
    </>
  );
}

/** The mark alone. Decorative: whatever it sits beside names it. */
export function LogoMark({ tone = "light", className }: Readonly<{ tone?: LogoTone; className?: string }>) {
  return (
    <svg
      className={`${styles.logo} ${styles[tone]}${className ? ` ${className}` : ""}`}
      viewBox={`0 0 ${MARK.width} ${MARK.height}`}
      width={MARK.width}
      height={MARK.height}
      aria-hidden="true"
      focusable="false"
      data-logo="mark"
    >
      <Cubes />
    </svg>
  );
}

/**
 * The lockup. Named for what it is: "Lawgistics", or "Lawgistics OS" with `os`. Size it with CSS (`height` or
 * `width`); the aspect ratio comes from the view box.
 */
export function Logo({ tone = "light", os = false, className }: Readonly<{ tone?: LogoTone; os?: boolean; className?: string }>) {
  const width = os ? LOCKUP.widthOs : LOCKUP.width;
  return (
    <svg
      className={`${styles.logo} ${styles[tone]}${className ? ` ${className}` : ""}`}
      viewBox={os ? LOCKUP.viewBoxOs : LOCKUP.viewBox}
      width={width}
      height={LOCKUP.height}
      role="img"
      aria-label={os ? "Lawgistics OS" : "Lawgistics"}
      data-logo={os ? "os" : "company"}
    >
      <g transform={LOCKUP.markTransform}>
        <Cubes />
      </g>
      <path className={styles.word} d={WORDMARK.lawgistics} />
      {os ? <path className={styles.os} transform={`translate(${LOCKUP.osX} 0)`} d={WORDMARK.os} /> : null}
    </svg>
  );
}
