import localFont from "next/font/local";

/**
 * The public site's two families, both open-licensed (SIL OFL 1.1) and served from this site:
 * Archivo, a variable grotesque whose width axis lets headlines run wide and tight, and IBM Plex Mono for
 * labels, statuses and annotations. The staff pipeline keeps the families loaded in the root layout.
 */
export const archivo = localFont({
  src: [{ path: "../fonts/Archivo-Variable.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-archivo",
  display: "swap",
  // The file's own width axis runs 62% to 125% (checked in its fvar table). Browsers clamp the used font-stretch to
  // the @font-face range, and a face that declares none is treated as 100% only, so every wide display headline
  // would render at normal width in a browser that applies that rule. Declare the range the file really has.
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  fallback: ["Helvetica Neue", "Helvetica", "Arial", "sans-serif"],
});

export const plexMono = localFont({
  src: [
    { path: "../fonts/IBMPlexMono-Regular.woff2", weight: "400", style: "normal" },
    { path: "../fonts/IBMPlexMono-Medium.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-plex-mono",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
});
