/**
 * A visible marker for a fact that has not been supplied yet.
 *
 * It renders only outside production, so someone previewing the site with `npm run dev` sees exactly what is
 * missing and where, while the public never sees a placeholder. The same items are listed at /admin/launch.
 */
export function Placeholder({ title, children }: { title: string; children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production") return null;
  return (
    <aside className="placeholder" data-placeholder aria-label={`Not shown to the public: ${title}`}>
      <strong>Not shown to the public: {title}</strong>
      {children}
    </aside>
  );
}
