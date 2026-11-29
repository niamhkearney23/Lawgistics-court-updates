/** Lawgistics OS wordmark with the product name beneath. tone="inverse" is for the ink sidebar. */
export function Wordmark({ product = "Block Tracker", tone = "default" }: { product?: string; tone?: "default" | "inverse" }) {
  return (
    <span className={tone === "inverse" ? "wordmark wordmark--inverse" : "wordmark"}>
      <svg className="wordmark__mark" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <rect width="28" height="28" rx="4" fill="var(--mark-bg)" />
        <path d="M8 7h3v11h9v3H8z" fill="var(--mark-fg)" />
        <rect x="14" y="10" width="6" height="5" fill="var(--mark-fg)" opacity="0.45" />
      </svg>
      <span className="wordmark__text">
        <span className="wordmark__name">
          Lawgistics<span className="wordmark__os">OS</span>
        </span>
        <span className="wordmark__product">{product}</span>
      </span>
    </span>
  );
}
