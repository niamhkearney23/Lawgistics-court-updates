"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, requireProfile } from "@/lib/auth";
import { fetchBlocks, fetchLawyers, fetchMatters, fetchMilestones } from "@/lib/data";
import { parseDate, parseDueDates, parseFee, planImport } from "@/lib/csv.ts";
import { normaliseMatterNo } from "@/lib/fees.ts";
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
  const weeklyTarget = parseAmount(text(form, "weekly_target"));
  const shareRaw = text(form, "share_percent");
  const sharePercent = shareRaw === "" ? null : parseAmount(shareRaw);
  const applies = text(form, "applies");

  if (!lawyerId) return { error: "Unknown lawyer." };
  if (blockValue === null) return { error: "Block value must be a number in RM, for example 1500." };
  if (weeklyCost === null) return { error: "Weekly cost must be a number in RM, for example 5000." };
  if (weeklyTarget === null) return { error: "Weekly target must be a number in RM, for example 10000." };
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
      weekly_target: weeklyTarget,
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
  const weeklyTarget = parseAmount(text(form, "weekly_target"));

  if (!name) return { error: "Enter a name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 10) return { error: "Temporary password must be at least 10 characters." };
  if (role === "lawyer" && (blockValue === null || weeklyCost === null || weeklyTarget === null)) {
    return { error: "Enter the block value, weekly cost and weekly target in RM." };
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
      weekly_target: weeklyTarget,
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

// ---------------------------------------------------------------------------
// Matters, fee milestones and fee agreements
// ---------------------------------------------------------------------------

const BUCKET = "fee-agreements";
const MAX_AGREEMENT_BYTES = 5 * 1024 * 1024;

function friendly(message: string): string {
  if (/duplicate key|already exists/i.test(message)) return "That matter number (or milestone) already exists.";
  if (/row-level security|permission denied/i.test(message)) return "You do not have permission to do that.";
  return message;
}

export async function adminSaveMatter(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const id = text(form, "id");
  const matterNo = text(form, "matter_no").replace(/\s+/g, " ");
  const title = text(form, "title");
  const client = text(form, "client");
  const lawyerId = text(form, "lawyer_id");
  const status = text(form, "status") === "closed" ? "closed" : "open";
  const imanageRef = text(form, "imanage_ref");

  if (!matterNo) return { error: "Enter the matter number." };
  if (matterNo.length > 40) return { error: "The matter number is too long (40 characters at most)." };
  if (title.length > 200 || client.length > 200 || imanageRef.length > 200) return { error: "A field is too long (200 characters at most)." };

  const supabase = await createClient();
  const fields = {
    matter_no: matterNo,
    title,
    client: client || null,
    lawyer_id: lawyerId || null,
    status,
    imanage_ref: imanageRef || null,
    updated_at: new Date().toISOString(),
  };

  if (id) {
    const { error } = await supabase.from("matters").update(fields).eq("id", id);
    if (error) return { error: friendly(error.message) };
    refresh();
    return { ok: "Matter saved." };
  }
  const { data, error } = await supabase.from("matters").insert(fields).select("id").single();
  if (error || !data) return { error: friendly(error?.message ?? "Could not create the matter.") };
  refresh();
  redirect(`/admin/matters/${data.id}`);
}

export async function adminDeleteMatter(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const id = text(form, "id");
  const typed = text(form, "confirm");
  if (!id) return { error: "Unknown matter." };
  const supabase = await createClient();
  const { data: matter } = await supabase.from("matters").select("matter_no, fee_file_path").eq("id", id).maybeSingle();
  if (!matter) return { error: "Unknown matter." };
  if (normaliseMatterNo(typed) !== normaliseMatterNo(matter.matter_no)) {
    return { error: `Type the matter number (${matter.matter_no}) to confirm. This also deletes its milestones.` };
  }
  const { error } = await supabase.from("matters").delete().eq("id", id);
  if (error) return { error: friendly(error.message) };
  if (matter.fee_file_path) await createAdminClient().storage.from(BUCKET).remove([matter.fee_file_path]);
  refresh();
  redirect("/admin/matters");
}

export async function adminSaveMilestones(_prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const matterId = text(form, "matter_id");
  if (!matterId) return { error: "Unknown matter." };
  const supabase = await createClient();

  const { data: existingRows, error: loadError } = await supabase.from("milestones").select("*").eq("matter_id", matterId);
  if (loadError) return { error: friendly(loadError.message) };
  const existing = new Map((existingRows ?? []).map((r) => [r.id as string, r]));

  const problems: string[] = [];
  let changed = 0;

  for (const id of form.getAll("ms_id").map(String)) {
    const row = existing.get(id);
    if (!row) continue;
    if (form.get(`ms_${id}_delete`)) {
      const { error } = await supabase.from("milestones").delete().eq("id", id);
      if (error) problems.push(`${row.description}: ${friendly(error.message)}`);
      else changed += 1;
      continue;
    }
    const description = text(form, `ms_${id}_description`);
    const dueRaw = text(form, `ms_${id}_due`);
    const doneRaw = text(form, `ms_${id}_done`);
    const fee = parseFee(text(form, `ms_${id}_fee`));
    const due = dueRaw ? parseDate(dueRaw) : null;
    const done = doneRaw ? parseDate(doneRaw) : null;
    if (!description || description.length > 200) { problems.push(`"${row.description}": enter a description (200 characters at most).`); continue; }
    if (dueRaw && !due) { problems.push(`${description}: the due date is not a date.`); continue; }
    if (doneRaw && !done) { problems.push(`${description}: the completed date is not a date.`); continue; }
    if (fee === undefined) { problems.push(`${description}: the fee is not an amount.`); continue; }
    const feeAmount = fee ?? 0;
    const same =
      description === row.description && (due ?? null) === (row.due_date ?? null) && (done ?? null) === (row.completed_on ?? null) && feeAmount === Number(row.fee_amount);
    if (same) continue;
    const { error } = await supabase
      .from("milestones")
      .update({
        description,
        due_date: due,
        fee_amount: feeAmount,
        completed_on: done,
        completed_by: done ? (row.completed_on === done ? row.completed_by : admin.id) : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) problems.push(`${description}: ${friendly(error.message)}`);
    else changed += 1;
  }

  const newDescription = text(form, "new_description");
  if (newDescription) {
    const dueRaw = text(form, "new_due");
    const due = dueRaw ? parseDate(dueRaw) : null;
    const fee = parseFee(text(form, "new_fee"));
    if (newDescription.length > 200) problems.push("New milestone: the description is too long.");
    else if (dueRaw && !due) problems.push("New milestone: the due date is not a date.");
    else if (fee === undefined) problems.push("New milestone: the fee is not an amount.");
    else {
      const { error } = await supabase
        .from("milestones")
        .insert({ matter_id: matterId, description: newDescription, due_date: due, fee_amount: fee ?? 0, source: "manual" });
      if (error) problems.push(`New milestone: ${friendly(error.message)}`);
      else changed += 1;
    }
  }

  refresh();
  if (problems.length) return { error: problems.join(" ") };
  return { ok: changed === 0 ? "No changes to save." : `Saved. ${changed} ${changed === 1 ? "change" : "changes"}.` };
}

export async function adminUploadAgreement(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const matterId = text(form, "matter_id");
  const file = form.get("file");
  if (!matterId) return { error: "Unknown matter." };
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the fee agreement PDF to upload." };
  if (file.size > MAX_AGREEMENT_BYTES) return { error: "The PDF must be 5 MB or smaller." };
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return { error: "That file is not a PDF." };

  const supabase = await createClient();
  const { data: matter } = await supabase.from("matters").select("id, fee_file_path").eq("id", matterId).maybeSingle();
  if (!matter) return { error: "Unknown matter." };

  const path = `${matterId}/${Date.now()}.pdf`;
  const service = createAdminClient();
  const { error: uploadError } = await service.storage.from(BUCKET).upload(path, bytes, { contentType: "application/pdf", upsert: false });
  if (uploadError) return { error: `Could not store the file: ${uploadError.message}` };

  const name = file.name.replace(/^.*[\\/]/, "").slice(0, 120) || "fee-agreement.pdf";
  const { error } = await supabase
    .from("matters")
    .update({ fee_file_path: path, fee_file_name: name, updated_at: new Date().toISOString() })
    .eq("id", matterId);
  if (error) {
    await service.storage.from(BUCKET).remove([path]);
    return { error: friendly(error.message) };
  }
  if (matter.fee_file_path) await service.storage.from(BUCKET).remove([matter.fee_file_path]);
  refresh();
  return { ok: `Fee agreement uploaded: ${name}` };
}

export async function adminRemoveAgreement(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const matterId = text(form, "matter_id");
  const supabase = await createClient();
  const { data: matter } = await supabase.from("matters").select("fee_file_path").eq("id", matterId).maybeSingle();
  if (!matter?.fee_file_path) return { error: "There is no fee agreement to remove." };
  const { error } = await supabase.from("matters").update({ fee_file_path: null, fee_file_name: null }).eq("id", matterId);
  if (error) return { error: friendly(error.message) };
  await createAdminClient().storage.from(BUCKET).remove([matter.fee_file_path]);
  refresh();
  return { ok: "Fee agreement removed." };
}

// ---------------------------------------------------------------------------
// Import due dates from Core Matter
// ---------------------------------------------------------------------------

export type ImportPreview = {
  rows: number;
  newMatters: number;
  existingMatters: number;
  newMilestones: number;
  fees: number;
  duplicates: number;
  invalid: { line: number; message: string }[];
  unknownLawyers: string[];
  columns: string[];
};
export type ImportState = { error?: string; ok?: string; preview?: ImportPreview } | null;

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export async function adminImport(_prev: ImportState, form: FormData): Promise<ImportState> {
  await requireAdmin();
  const intent = text(form, "intent") === "import" ? "import" : "preview";
  let content = String(form.get("text") ?? "");
  const file = form.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_IMPORT_BYTES) return { error: "The file is larger than 2 MB. Split it into smaller exports." };
    content = await file.text();
  }
  if (!content.trim()) return { error: "Paste the export, or choose a CSV file." };

  const parsed = parseDueDates(content);
  if (parsed.headerError) return { error: parsed.headerError };

  const supabase = await createClient();
  const [matters, milestones, lawyers] = await Promise.all([fetchMatters(supabase), fetchMilestones(supabase), fetchLawyers(supabase)]);
  const plan = planImport(parsed.rows, matters, milestones, lawyers);

  const fees = plan.newMilestones.reduce((n, m) => n + m.fee_amount, 0);
  const preview: ImportPreview = {
    rows: parsed.rows.length,
    newMatters: plan.newMatters.length,
    existingMatters: plan.existingMatters,
    newMilestones: plan.newMilestones.length,
    fees,
    duplicates: plan.duplicates,
    invalid: plan.invalid.map((r) => ({ line: r.line, message: r.errors.join(". ") })),
    unknownLawyers: plan.unknownLawyers,
    columns: Object.values(parsed.columns),
  };
  if (intent === "preview") return { preview };
  if (plan.newMilestones.length === 0 && plan.newMatters.length === 0) return { error: "Nothing new to import.", preview };

  // Create the new matters first, then attach milestones to every matter by number.
  const idByNo = new Map(matters.map((m) => [normaliseMatterNo(m.matter_no), m.id]));
  for (let i = 0; i < plan.newMatters.length; i += 500) {
    const chunk = plan.newMatters.slice(i, i + 500).map((m) => ({ ...m, status: "open" }));
    const { data, error } = await supabase.from("matters").insert(chunk).select("id, matter_no");
    if (error) return { error: `Matters were not created: ${friendly(error.message)}`, preview };
    for (const row of data ?? []) idByNo.set(normaliseMatterNo(row.matter_no), row.id);
  }
  const rows = plan.newMilestones.map((m) => ({
    matter_id: idByNo.get(normaliseMatterNo(m.matter_no))!,
    description: m.description,
    due_date: m.due_date,
    fee_amount: m.fee_amount,
    source: "import",
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from("milestones").insert(rows.slice(i, i + 500));
    if (error) return { error: `Milestones were not added: ${friendly(error.message)}`, preview };
  }
  refresh();
  return {
    ok: `Imported ${plan.newMilestones.length} ${plan.newMilestones.length === 1 ? "milestone" : "milestones"}${plan.newMatters.length ? ` and ${plan.newMatters.length} new ${plan.newMatters.length === 1 ? "matter" : "matters"}` : ""}.`,
  };
}

// ---------------------------------------------------------------------------
// Completing milestones (lawyer, on their own matters, or admin)
// ---------------------------------------------------------------------------

export async function completeMilestone(_prev: FormState, form: FormData): Promise<FormState> {
  await requireProfile();
  const id = text(form, "id");
  const done = text(form, "done") !== "false";
  if (!id) return { error: "Unknown milestone." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("complete_milestone", { p_id: id, p_done: done });
  if (error) return { error: error.message };
  refresh();
  const fee = Number((data as { fee_amount?: number } | null)?.fee_amount ?? 0);
  const label = (data as { description?: string } | null)?.description ?? "Milestone";
  return { ok: done ? `Completed: ${label}${fee > 0 ? `. RM ${fee.toLocaleString("en-MY")} earned.` : "."}` : `Reopened: ${label}` };
}

/** Do, defer or delegate a deadline that carries no fee. */
export async function decideMilestone(_prev: FormState, form: FormData): Promise<FormState> {
  await requireProfile();
  const id = text(form, "id");
  const decision = text(form, "decision");
  if (!id || !["do", "defer", "delegate", "clear"].includes(decision)) return { error: "Choose do, defer or delegate." };
  const date = text(form, "date");
  if (decision === "defer" && !isIsoDate(date)) return { error: "Choose the date to defer it to." };
  const name = text(form, "name");
  if (decision === "delegate" && !name) return { error: "Say who it is delegated to." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decide_milestone", {
    p_id: id,
    p_decision: decision,
    p_date: decision === "defer" ? date : null,
    p_name: decision === "delegate" ? name : null,
  });
  if (error) return { error: error.message };
  refresh();
  const label = (data as { description?: string } | null)?.description ?? "Deadline";
  const said = { do: "Doing", defer: "Deferred", delegate: `Delegated to ${name}`, clear: "Decision cleared" }[decision];
  return { ok: decision === "delegate" ? `${said}: ${label}` : `${said}: ${label}` };
}
