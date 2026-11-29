import type { Metadata, Viewport } from "next";
import { site, siteUrl } from "@/content/site";
import "./globals.css";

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
//
// This layout loads no fonts. The public pages load theirs in the (site) layout and the staff pipeline loads its own
// in the admin layout, so each side preloads only what it draws with.
export const viewport: Viewport = {
  themeColor: "#f5f6f8",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-MY">
      <body>{children}</body>
    </html>
  );
}
