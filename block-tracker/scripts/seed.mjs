// Creates the admin and lawyer accounts with their money settings.
//
//   1. Copy scripts/seed-users.example.json to scripts/seed-users.json
//      and replace the email addresses with real ones.
//   2. Put the Supabase URL and service role key in .env.local.
//   3. Run: npm run seed
//
// A temporary password is generated for each new account and printed once.
// Accounts that already exist are left untouched, so the script is safe to re-run.

import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}

let users;
try {
  users = JSON.parse(readFileSync(new URL("./seed-users.json", import.meta.url), "utf8"));
} catch {
  console.error("scripts/seed-users.json not found. Copy seed-users.example.json and edit the emails.");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

// Monday of the current week in Kuala Lumpur.
function currentMonday() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  const weekday = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (weekday - 1));
  return d.toISOString().slice(0, 10);
}

const { data: existing, error: listError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
if (listError) {
  console.error(`Could not reach Supabase: ${listError.message}`);
  process.exit(1);
}
const known = new Set(existing.users.map((u) => (u.email ?? "").toLowerCase()));

let failed = false;
for (const u of users) {
  const email = String(u.email).toLowerCase();
  if (known.has(email)) {
    console.log(`skip     ${u.name} <${email}> already exists`);
    continue;
  }
  const password = randomBytes(12).toString("base64url");
  const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    console.error(`failed   ${u.name} <${email}>: ${error.message}`);
    failed = true;
    continue;
  }
  const role = u.role === "admin" ? "admin" : "lawyer";
  const { error: profileError } = await supabase
    .from("profiles")
    .insert({ id: data.user.id, display_name: u.name, role });
  if (profileError) {
    console.error(`failed   ${u.name}: ${profileError.message}`);
    await supabase.auth.admin.deleteUser(data.user.id);
    failed = true;
    continue;
  }
  if (role === "lawyer") {
    const { error: settingsError } = await supabase.from("lawyer_settings").insert({
      lawyer_id: data.user.id,
      effective_from: currentMonday(),
      block_value: u.block_value,
      weekly_cost: u.weekly_cost,
      weekly_target: u.weekly_target ?? 10000,
      share_percent: u.share_percent ?? null,
    });
    if (settingsError) {
      console.error(`failed   settings for ${u.name}: ${settingsError.message}`);
      failed = true;
    }
  }
  console.log(`created  ${u.name} <${email}> (${role})  temporary password: ${password}`);
}

process.exit(failed ? 1 : 0);
