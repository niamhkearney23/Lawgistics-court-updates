import { cookies } from "next/headers";
import { AppShell } from "@/components/shell/Shells";
import { requireProfile } from "@/lib/auth";
import { buildWeek } from "@/lib/blocks.ts";
import { fetchBlocks, fetchLawyers } from "@/lib/data";
import { currentMonday, klMinutes, klToday } from "@/lib/dates.ts";
import { createClient } from "@/lib/supabase/server";

/** Signed-in area. The shell is shared; the role decides its navigation. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const supabase = await createClient();
  const saved = (await cookies()).get("lg_sidebar")?.value;
  const collapsed = saved === "true" || saved === "false" ? saved : "auto";

  if (profile.role === "admin") {
    const lawyers = (await fetchLawyers(supabase)).filter((l) => l.active);
    return (
      <AppShell profile={profile} lawyers={lawyers} collapsed={collapsed}>
        {children}
      </AppShell>
    );
  }

  const monday = currentMonday();
  const cells = buildWeek(monday, await fetchBlocks(supabase, monday, profile.id), klToday(), klMinutes());
  return (
    <AppShell profile={profile} dueCount={cells.filter((c) => c.due).length} collapsed={collapsed}>
      {children}
    </AppShell>
  );
}
