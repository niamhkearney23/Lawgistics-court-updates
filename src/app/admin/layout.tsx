import type { Metadata } from "next";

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
  return children;
}
