import type { Metadata } from "next";
import localFont from "next/font/local";
import styles from "./layout.module.css";

/**
 * The staff pipeline's two families, both open-licensed (SIL OFL 1.1) and served from this site: no request leaves
 * for a font host. They are declared here, and preloaded, so only /admin pages fetch them. The public site draws with
 * Archivo and IBM Plex Mono (src/app/(site)/public-fonts.ts) and never loads these.
 */
// Roman only. next/font preloads every face a declaration lists, and no pipeline markup is set in italic (globals.css
// styles <em>, which no staff page uses), so the italic file (src/app/fonts/Lora-Italic-Variable.woff2) is left out
// rather than fetched on every page. Add it back here if a page ever needs it.
const lora = localFont({
  src: [{ path: "../fonts/Lora-Variable.woff2", weight: "400 700", style: "normal" }],
  variable: "--font-lora",
  display: "swap",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

const instrumentSans = localFont({
  src: [{ path: "../fonts/InstrumentSans-Variable.woff2", weight: "400 700", style: "normal" }],
  variable: "--font-instrument",
  display: "swap",
  fallback: ["Segoe UI", "Helvetica Neue", "sans-serif"],
});

/**
 * The internal pipeline. Nothing here is for search engines: the pages say so themselves, and next.config.ts
 * sends the same instruction as a header.
 *
 * This layout checks nothing. The sign-in page lives under it, so the session is checked by the (pipeline)
 * layout, by every page inside it, and by every action and download for itself.
 */
export const metadata: Metadata = {
  title: { default: "Lawgistics pipeline", template: "%s | Lawgistics pipeline" },
  description: "Internal enquiry pipeline for Lawgistics staff.",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: null,
};

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={`${lora.variable} ${instrumentSans.variable} ${styles.fonts}`}>
      {children}
    </div>
  );
}
