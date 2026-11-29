/** Lawgistics OS wordmark with the product label. */
export function Wordmark({ product = "Block Tracker" }: { product?: string }) {
  return (
    <span className="wordmark">
      <svg className="wordmark__mark" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <rect width="28" height="28" rx="7" fill="#101828" />
        <rect x="7.5" y="7" width="4" height="14" rx="1.25" fill="#fff" />
        <rect x="13" y="17" width="7.5" height="4" rx="1.25" fill="#fff" />
        <rect x="13" y="11.5" width="4" height="4" rx="1.25" fill="#3455DB" />
      </svg>
      <span className="wordmark__text">
        <span className="wordmark__name">
          Lawgistics <span>OS</span>
        </span>
        <span className="wordmark__product">{product}</span>
      </span>
    </span>
  );
}
