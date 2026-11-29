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
