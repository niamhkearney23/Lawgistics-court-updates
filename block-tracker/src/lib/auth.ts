import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export type Profile = {
  id: string;
  display_name: string;
  role: "lawyer" | "admin";
  active: boolean;
};

/** The signed-in user's profile, or a redirect to the login page. */
export const requireProfile = cache(async (): Promise<Profile> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name, role, active")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile || !profile.active) redirect("/login?notice=inactive");
  return profile as Profile;
});

export async function requireAdmin(): Promise<Profile> {
  const profile = await requireProfile();
  if (profile.role !== "admin") redirect("/");
  return profile;
}

export async function requireLawyer(): Promise<Profile> {
  const profile = await requireProfile();
  if (profile.role !== "lawyer") redirect("/");
  return profile;
}
