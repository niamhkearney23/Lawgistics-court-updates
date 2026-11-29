import type { ReactNode } from "react";

/** Editorial page heading: a small line of context, a large title, and controls or a date to the right. */
export function PageHeading({
  eyebrow,
  title,
  lede,
  date,
  children,
  className = "heading",
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  lede?: ReactNode;
  date?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={className}>
      <div className="heading__text">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {lede ? <p className="heading__lede">{lede}</p> : null}
      </div>
      {children || date ? (
        <div className="heading__aside">
          {date ? <span className="heading__date">{date}</span> : null}
          {children}
        </div>
      ) : null}
    </header>
  );
}
