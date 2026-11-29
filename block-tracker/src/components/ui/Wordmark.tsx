/**
 * Lawgistics OS wordmark with the product label.
 * stacked: product under the name (sidebar, phone top bar).
 * inline: "Lawgistics OS / Product" on one line from tablet width (desktop top bar).
 */
export function Wordmark({
  product = "Block Tracker",
  layout = "stacked",
  tone = "default",
}: {
  product?: string;
  layout?: "stacked" | "inline";
  tone?: "default" | "inverse";
}) {
  const cls = ["wordmark", `wordmark--${layout}`, tone === "inverse" ? "wordmark--inverse" : ""].join(" ").trim();
  return (
    <span className={cls}>
      <svg className="wordmark__mark" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <rect width="26" height="26" rx="6.5" fill="var(--mark-bg)" />
        <path d="M7.25 6.5h3.5v9.25h8v3.5H7.25z" fill="var(--mark-fg)" />
        <rect x="13.25" y="9" width="5.5" height="4.25" rx="0.75" fill="var(--mark-fg)" opacity="0.5" />
      </svg>
      <span className="wordmark__text">
        <span className="wordmark__name">
          Lawgistics<span className="wordmark__os">OS</span>
        </span>
        <span className="wordmark__sep" aria-hidden="true">
          /
        </span>
        <span className="wordmark__product">{product}</span>
      </span>
    </span>
  );
}
