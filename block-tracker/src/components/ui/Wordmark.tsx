/** Thomas Philip wordmark with the product name beneath. tone="inverse" is for the ink sidebar. */
export function Wordmark({ product = "Block Tracker", tone = "default" }: { product?: string; tone?: "default" | "inverse" }) {
  return (
    <span className={tone === "inverse" ? "wordmark wordmark--inverse" : "wordmark"}>
      <svg className="wordmark__mark" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <rect width="28" height="28" rx="4" fill="var(--mark-bg)" />
        <path d="M7 7h14v3.25h-5.25V21h-3.5V10.25H7z" fill="var(--mark-fg)" />
        <rect x="16.75" y="12.5" width="4.25" height="4.25" fill="var(--mark-fg)" opacity="0.45" />
      </svg>
      <span className="wordmark__text">
        <span className="wordmark__name">Thomas Philip</span>
        <span className="wordmark__product">{product}</span>
      </span>
    </span>
  );
}
