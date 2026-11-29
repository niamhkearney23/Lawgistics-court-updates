import { requireAdmin } from "@/lib/auth";

/**
 * Gate for every admin route. Checking here, above the loading boundaries,
 * means a non-admin gets a server redirect before anything is streamed.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return children;
}
