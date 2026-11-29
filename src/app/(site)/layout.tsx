import type { Metadata } from "next";
import { indexingOpen } from "@/app/release";
import { PublicShell } from "@/components/public-shell";
import { archivo, plexMono } from "./public-fonts";

/**
 * Until every blocking launch item is done (src/app/release.ts) the public pages carry one robots tag that says not
 * to index or follow. It is set here and not in the root layout: the 404 sits outside this group and already gets
 * its own `noindex` from Next.js, so it keeps exactly one robots tag whichever way this goes.
 */
export const metadata: Metadata = indexingOpen() ? {} : { robots: { index: false, follow: false } };

/** The public site: the shared shell around every page. The pipeline under /admin has its own layout. */
export default function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <PublicShell fontClasses={`${archivo.variable} ${plexMono.variable}`}>{children}</PublicShell>;
}
