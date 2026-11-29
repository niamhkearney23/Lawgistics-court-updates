import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams;
  if (!notice) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) redirect("/");
  }

  return (
    <main className="login">
      <div className="login__card">
        <div className="stack">
          <p className="eyebrow">Block Tracker</p>
          <h1>Sign in</h1>
        </div>
        {notice === "inactive" ? (
          <p role="alert" className="form-msg form-msg--error">
            This account is not active. Ask the admin.
          </p>
        ) : null}
        <ActionForm action={signIn} className="stack">
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" className="input" autoComplete="username" required />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              className="input"
              autoComplete="current-password"
              required
            />
          </div>
          <SubmitButton className="button button--block" pendingLabel="Signing in">
            Sign in
          </SubmitButton>
        </ActionForm>
        <p className="small muted">Accounts are created by the admin. Ask them if you need a password reset.</p>
      </div>
    </main>
  );
}
