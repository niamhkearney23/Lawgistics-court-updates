import { PublicShell } from "@/components/public-shell";

/** The public site: the shared shell around every page. The pipeline under /admin has its own layout. */
export default function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <PublicShell>{children}</PublicShell>;
}
