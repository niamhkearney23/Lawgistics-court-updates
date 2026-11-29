import { archivo, plexMono } from "@/app/(site)/public-fonts";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "@/app/(site)/lgx.css";

/**
 * Everything every public page shares: the fonts, the scoped design system (`.lgx`), a skip link, the header,
 * the page, and the footer. The staff pipeline does not use it and keeps its own look.
 */
export function PublicShell({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={`lgx ${archivo.variable} ${plexMono.variable}`}>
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
