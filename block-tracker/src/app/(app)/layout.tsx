import { cookies } from "next/headers";
import { AdminShell, LawyerShell } from "@/components/shell/Shells";
import { requireProfile } from "@/lib/auth";
import { buildWeek } from "@/lib/blocks.ts";
import { fetchBlocks, fetchLawyers } from "@/lib/data";
import { currentMonday, klMinutes, klToday } from "@/lib/dates.ts";
import { createClient } from "@/lib/supabase/server";

/** Signed-in area. Picks the shell for the user's role. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const supabase = await createClient();

  if (profile.role === "admin") {
    const lawyers = (await fetchLawyers(supabase)).filter((l) => l.active);
    const saved = (await cookies()).get("lg_sidebar")?.value;
    const collapsed = saved === "true" || saved === "false" ? saved : "auto";
    return (
      <AdminShell profile={profile} lawyers={lawyers} collapsed={collapsed}>
        {children}
      </AdminShell>
    );
  }

  const monday = currentMonday();
  const cells = buildWeek(monday, await fetchBlocks(supabase, monday, profile.id), klToday(), klMinutes());
  return (
    <LawyerShell profile={profile} dueCount={cells.filter((c) => c.due).length}>
      {children}
    </LawyerShell>
  );
}
