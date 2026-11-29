import { createClient } from "./supabase/server";
import type { BlockRow } from "./blocks.ts";
import type { Settings } from "./money.ts";
import type { Profile } from "./auth";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Blocks for one week. Row level security limits a lawyer to their own rows. */
export async function fetchBlocks(supabase: Client, monday: string, lawyerId?: string): Promise<BlockRow[]> {
  let query = supabase.from("blocks").select("*").eq("week_start", monday);
  if (lawyerId) query = query.eq("lawyer_id", lawyerId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as BlockRow[];
}

/** Every settings row the caller may see, oldest first. */
export async function fetchSettings(supabase: Client, lawyerId?: string): Promise<Settings[]> {
  let query = supabase.from("lawyer_settings").select("*").order("effective_from", { ascending: true });
  if (lawyerId) query = query.eq("lawyer_id", lawyerId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    lawyer_id: r.lawyer_id,
    effective_from: r.effective_from,
    block_value: Number(r.block_value),
    weekly_cost: Number(r.weekly_cost),
    share_percent: r.share_percent === null ? null : Number(r.share_percent),
  }));
}

export async function fetchLawyers(supabase: Client): Promise<Profile[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, role, active")
    .eq("role", "lawyer")
    .order("display_name", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Profile[];
}

export type BlockEvent = {
  id: number;
  block_id: string;
  action: string;
  actor_id: string | null;
  created_at: string;
  new_row: { block_date: string; slot: "AM" | "PM"; planned_matter: string | null; confirmed_matter: string | null } | null;
};

/** Most recent audit entries for a lawyer. */
export async function fetchEvents(supabase: Client, lawyerId: string, limit = 12): Promise<BlockEvent[]> {
  const { data, error } = await supabase
    .from("block_events")
    .select("*")
    .eq("lawyer_id", lawyerId)
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as BlockEvent[];
}
