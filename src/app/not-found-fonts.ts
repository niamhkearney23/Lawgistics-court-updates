import localFont from "next/font/local";

/**
 * The public families for the 404 page only. not-found.tsx sits in the root layout's tree, which the staff pipeline
 * shares, so the 404 declares its own copies of the same two files with `preload: false`: it still draws in Archivo and
 * IBM Plex Mono, and a page that never shows a glyph never fetches either file. Keep the two declarations in step with
 * src/app/(site)/public-fonts.ts.
 *
 * Known limit: Next writes one file per content hash and the bundler merges small style chunks, so the staff pages
 * still receive a preload hint for the three public files (see docs/HANDOVER.md, "Known limits"). They are not drawn
 * with and are cached after the first visit.
 */
export const archivoLazy = localFont({
  src: [{ path: "./fonts/Archivo-Variable.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-archivo",
  display: "swap",
  preload: false,
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  fallback: ["Helvetica Neue", "Helvetica", "Arial", "sans-serif"],
});

export const plexMonoLazy = localFont({
  src: [
    { path: "./fonts/IBMPlexMono-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/IBMPlexMono-Medium.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-plex-mono",
  display: "swap",
  preload: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
});
