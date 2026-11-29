import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { Wordmark } from "@/components/ui/Wordmark";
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
      <div className="login__panel">
        <Wordmark />
        <div className="card login__card">
          <div className="stack stack--sm">
            <h1>Sign in</h1>
            <p className="muted">Use the account your firm admin created for you.</p>
          </div>
          {notice === "inactive" ? (
            <p role="alert" className="form-error">
              This account is not active. Ask your admin.
            </p>
          ) : null}
          <ActionForm action={signIn} className="stack">
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" className="input" autoComplete="username" required />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
            </div>
            <SubmitButton className="btn btn--primary btn--block" pendingLabel="Signing in">
              Sign in
            </SubmitButton>
          </ActionForm>
        </div>
        <p className="login__foot">No public sign-up. Ask your admin for an account or a password reset.</p>
      </div>
    </main>
  );
}
