"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, requireProfile } from "@/lib/auth";
import { fetchBlocks } from "@/lib/data";
import { cellKey, type BlockRow } from "@/lib/blocks.ts";
import { SLOTS, addDays, currentMonday, isIsoDate, isMonday, weekDates, type Slot } from "@/lib/dates.ts";

export type FormState = { error?: string; ok?: string } | null;

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

function refresh() {
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

export async function signIn(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email");
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: "Email or password is incorrect." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("active")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!profile?.active) {
    await supabase.auth.signOut();
    return { error: "This account is not active. Ask the admin." };
  }
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function changePassword(_prev: FormState, form: FormData): Promise<FormState> {
  await requireProfile();
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (password.length < 10) return { error: "Use at least 10 characters." };
  if (password !== confirm) return { error: "The two passwords do not match." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  return { ok: "Password changed." };
}

// ---------------------------------------------------------------------------
// Lawyer: plan and check-in
// ---------------------------------------------------------------------------

export async function confirmBlock(_prev: FormState, form: FormData): Promise<FormState> {
  await requireProfile();
  const date = text(form, "date");
  const slot = text(form, "slot");
  const matter = text(form, "matter");
  if (!isIsoDate(date) || (slot !== "AM" && slot !== "PM")) return { error: "Unknown block." };
  if (!matter) return { error: "Enter the matter number you worked on." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_block", { p_date: date, p_slot: slot, p_matter: matter });
  if (error) return { error: error.message };
  refresh();
  return { ok: `${slot} block confirmed: ${matter}` };
}

export async function savePlan(_prev: FormState, form: FormData): Promise<FormState> {
  const profile = await requireProfile();
  const monday = text(form, "monday");
  if (!isMonday(monday)) return { error: "Unknown week." };

  const supabase = await createClient();
  const existing = new Map(
    (await fetchBlocks(supabase, monday, profile.id)).map((b) => [cellKey(b.block_date, b.slot), b]),
  );

  let saved = 0;
  const problems: string[] = [];
  for (const date of weekDates(monday)) {
    for (const slot of SLOTS) {
      const field = `matter_${cellKey(date, slot)}`;
      if (!form.has(field)) continue; // locked blocks are not submitted
      const value = text(form, field);
      const current = existing.get(cellKey(date, slot))?.planned_matter ?? "";
      if (value === current) continue;
      const { error } = await supabase.rpc("set_plan", { p_date: date, p_slot: slot, p_matter: value });
      if (error) problems.push(`${date} ${slot}: ${error.message}`);
      else saved += 1;
    }
  }
  refresh();
  if (problems.length) return { error: problems.join(" ") };
  return { ok: saved === 0 ? "No changes to save." : `Plan saved. ${saved} ${saved === 1 ? "block" : "blocks"} updated.` };
}

// ---------------------------------------------------------------------------
// Admin: blocks
// ---------------------------------------------------------------------------

type AdminStatus = "unconfirmed" | "confirmed" | "late";

function statusOf(row: BlockRow | undefined): AdminStatus {
  if (!row?.confirmed_at) return "unconfirmed";
  return row.is_late ? "late" : "confirmed";
}

export async function adminSaveBlocks(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const lawyerId = text(form, "lawyer_id");
  const monday = text(form, "monday");
  if (!lawyerId || !isMonday(monday)) return { error: "Unknown lawyer or week." };

  const supabase = await createClient();
  const existing = new Map(
    (await fetchBlocks(supabase, monday, lawyerId)).map((b) => [cellKey(b.block_date, b.slot), b]),
  );

  let saved = 0;
  const problems: string[] = [];
  for (const date of weekDates(monday)) {
    for (const slot of SLOTS as Slot[]) {
      const key = cellKey(date, slot);
      const planned = text(form, `planned_${key}`);
      const confirmed = text(form, `confirmed_${key}`);
      const status = text(form, `status_${key}`) as AdminStatus;
      if (!["unconfirmed", "confirmed", "late"].includes(status)) continue;

      const row = existing.get(key);
      const unchanged =
        planned === (row?.planned_matter ?? "") &&
        status === statusOf(row) &&
        (status === "unconfirmed" || confirmed === (row?.confirmed_matter ?? ""));
      if (unchanged) continue;

      const { error } = await supabase.rpc("admin_update_block", {
        p_lawyer: lawyerId,
        p_date: date,
        p_slot: slot,
        p_planned: planned,
        p_confirmed: confirmed,
        p_status: status,
      });
      if (error) problems.push(`${date} ${slot}: ${error.message}`);
      else saved += 1;
    }
  }
  refresh();
  if (problems.length) return { error: problems.join(" ") };
  return { ok: saved === 0 ? "No changes to save." : `Saved. ${saved} ${saved === 1 ? "block" : "blocks"} updated.` };
}

// ---------------------------------------------------------------------------
// Admin: money settings
// ---------------------------------------------------------------------------

function parseAmount(raw: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n < 100_000_000 ? n : null;
}

export async function adminSaveSettings(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const lawyerId = text(form, "lawyer_id");
  const blockValue = parseAmount(text(form, "block_value"));
  const weeklyCost = parseAmount(text(form, "weekly_cost"));
  const shareRaw = text(form, "share_percent");
  const sharePercent = shareRaw === "" ? null : parseAmount(shareRaw);
  const applies = text(form, "applies");

  if (!lawyerId) return { error: "Unknown lawyer." };
  if (blockValue === null) return { error: "Block value must be a number in RM, for example 1500." };
  if (weeklyCost === null) return { error: "Weekly cost must be a number in RM, for example 5000." };
  if (shareRaw !== "" && (sharePercent === null || sharePercent > 100)) {
    return { error: "Share must be between 0 and 100, or left blank." };
  }

  const thisMonday = currentMonday();
  const effectiveFrom = applies === "this" ? thisMonday : addDays(thisMonday, 7);

  const supabase = await createClient();
  const { error } = await supabase.from("lawyer_settings").upsert(
    {
      lawyer_id: lawyerId,
      effective_from: effectiveFrom,
      block_value: blockValue,
      weekly_cost: weeklyCost,
      share_percent: sharePercent,
      updated_by: admin.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "lawyer_id,effective_from" },
  );
  if (error) return { error: error.message };

  // Saving for this week replaces any change that was queued for next week.
  if (applies === "this") {
    await supabase.from("lawyer_settings").delete().eq("lawyer_id", lawyerId).gt("effective_from", thisMonday);
  }
  refresh();
  return { ok: applies === "this" ? "Saved. Applies to this week onwards." : "Saved. Applies from next Monday." };
}

// ---------------------------------------------------------------------------
// Admin: accounts
// ---------------------------------------------------------------------------

export async function adminCreateUser(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const name = text(form, "display_name");
  const email = text(form, "email").toLowerCase();
  const role = text(form, "role") === "admin" ? "admin" : "lawyer";
  const password = String(form.get("password") ?? "");
  const blockValue = parseAmount(text(form, "block_value"));
  const weeklyCost = parseAmount(text(form, "weekly_cost"));

  if (!name) return { error: "Enter a name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 10) return { error: "Temporary password must be at least 10 characters." };
  if (role === "lawyer" && (blockValue === null || weeklyCost === null)) {
    return { error: "Enter the block value and weekly cost in RM." };
  }

  const service = createAdminClient();
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) return { error: error?.message ?? "Could not create the account." };

  const { error: profileError } = await service
    .from("profiles")
    .insert({ id: data.user.id, display_name: name, role });
  if (profileError) {
    await service.auth.admin.deleteUser(data.user.id);
    return { error: profileError.message };
  }

  if (role === "lawyer") {
    const { error: settingsError } = await service.from("lawyer_settings").insert({
      lawyer_id: data.user.id,
      effective_from: currentMonday(),
      block_value: blockValue,
      weekly_cost: weeklyCost,
      share_percent: null,
    });
    if (settingsError) return { error: `Account created, but settings failed: ${settingsError.message}` };
  }
  refresh();
  return { ok: `Account created for ${name}. Give them the temporary password and ask them to change it.` };
}

export async function adminResetPassword(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const userId = text(form, "user_id");
  const password = String(form.get("password") ?? "");
  if (!userId) return { error: "Unknown account." };
  if (password.length < 10) return { error: "Use at least 10 characters." };
  const service = createAdminClient();
  const { error } = await service.auth.admin.updateUserById(userId, { password });
  if (error) return { error: error.message };
  return { ok: "Password reset." };
}

export async function adminSetActive(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const userId = text(form, "user_id");
  const active = text(form, "active") === "true";
  if (!userId) return { error: "Unknown account." };
  if (userId === admin.id) return { error: "You cannot deactivate your own account." };

  const service = createAdminClient();
  const { error } = await service.from("profiles").update({ active }).eq("id", userId);
  if (error) return { error: error.message };
  // Also block sign-in at the auth layer.
  const { error: banError } = await service.auth.admin.updateUserById(userId, {
    ban_duration: active ? "none" : "876000h",
  });
  if (banError) return { error: banError.message };
  refresh();
  return { ok: active ? "Account reactivated." : "Account deactivated." };
}
