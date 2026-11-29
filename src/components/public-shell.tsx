import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "@/app/(site)/lgx.css";

/**
 * Everything every public page shares: the scoped design system (`.lgx`), a skip link, the header, the page, and
 * the footer. The staff pipeline does not use it and keeps its own look.
 *
 * The fonts come in as class names (`fontClasses`) rather than being imported here. The public pages pass the
 * preloaded families from src/app/(site)/public-fonts.ts; the 404, which sits in the root tree that /admin shares,
 * passes a copy that is not preloaded (src/app/not-found-fonts.ts).
 */
export function PublicShell({ children, fontClasses }: Readonly<{ children: React.ReactNode; fontClasses: string }>) {
  return (
    <div className={`lgx ${fontClasses}`}>
      <a className="lg-skip" href="#main">
        Skip to the main content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
