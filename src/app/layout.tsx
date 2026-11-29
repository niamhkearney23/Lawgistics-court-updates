import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { site, siteUrl } from "@/content/site";
import "./globals.css";

// Both families are open-licensed (SIL OFL 1.1) and served from this site: no request leaves for a font host.
// Only the staff pipeline under /admin draws with them. The public site sets its own families (Archivo and IBM Plex
// Mono, see src/app/(site)/public-fonts.ts), so these are not preloaded: a page fetches a file only if it uses a glyph.
const lora = localFont({
  src: [
    { path: "./fonts/Lora-Variable.woff2", weight: "400 700", style: "normal" },
    { path: "./fonts/Lora-Italic-Variable.woff2", weight: "400 700", style: "italic" },
  ],
  variable: "--font-lora",
  display: "swap",
  preload: false,
  fallback: ["Georgia", "Times New Roman", "serif"],
});

const instrumentSans = localFont({
  src: [{ path: "./fonts/InstrumentSans-Variable.woff2", weight: "400 700", style: "normal" }],
  variable: "--font-instrument",
  display: "swap",
  preload: false,
  fallback: ["Segoe UI", "Helvetica Neue", "sans-serif"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: `${site.name}: practice operations for independent lawyers and small firms`,
    template: `%s | ${site.name}`,
  },
  description:
    "The Practice Operations Pilot: a fixed-scope service that aims to give an independent lawyer or small Malaysian firm one dependable way of turning enquiries into open matters.",
  applicationName: site.name,
  formatDetection: { telephone: false, email: false, address: false },
  openGraph: { type: "website", siteName: site.name, locale: "en_MY" },
};

// The browser chrome colour is the public sheet's off-white (--paper in lgx.css). The staff pipeline has its own
// cream ground and could override it with a viewport export in src/app/admin/layout.tsx. It stays here, not in the
// (site) layout, because the 404 and global error pages sit outside that route group and are public too.
export const viewport: Viewport = {
  themeColor: "#f5f6f8",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-MY" className={`${lora.variable} ${instrumentSans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
