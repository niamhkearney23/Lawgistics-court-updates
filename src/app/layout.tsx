import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { site, siteUrl } from "@/content/site";
import "./globals.css";

// Both families are open-licensed (SIL OFL 1.1) and served from this site: no request leaves for a font host.
const lora = localFont({
  src: [
    { path: "./fonts/Lora-Variable.woff2", weight: "400 700", style: "normal" },
    { path: "./fonts/Lora-Italic-Variable.woff2", weight: "400 700", style: "italic" },
  ],
  variable: "--font-lora",
  display: "swap",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

const instrumentSans = localFont({
  src: [{ path: "./fonts/InstrumentSans-Variable.woff2", weight: "400 700", style: "normal" }],
  variable: "--font-instrument",
  display: "swap",
  fallback: ["Segoe UI", "Helvetica Neue", "sans-serif"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: `${site.name}: practice operations for independent lawyers and small firms`,
    template: `%s | ${site.name}`,
  },
  description:
    "A fixed-scope pilot that gives an independent lawyer or small Malaysian firm one dependable way of turning enquiries into open matters: reviewed, set up, written down, trained and checked.",
  applicationName: site.name,
  formatDetection: { telephone: false, email: false, address: false },
  openGraph: { type: "website", siteName: site.name, locale: "en_MY" },
};

export const viewport: Viewport = {
  themeColor: "#f4f1ea",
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
