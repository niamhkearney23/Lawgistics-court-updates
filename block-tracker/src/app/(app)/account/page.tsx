import type { Metadata } from "next";
import { changePassword } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { SignOutButton } from "@/components/shell/Shells";
import { Avatar } from "@/components/ui/primitives";
import { requireProfile } from "@/lib/auth";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const profile = await requireProfile();
  return (
    <main className="page page--narrow">
      <h1>Account</h1>

      <section className="card">
        <div className="card__body row row--between">
          <div className="row">
            <Avatar name={profile.display_name} />
            <div>
              <div style={{ fontWeight: 500 }}>{profile.display_name}</div>
              <div className="muted" style={{ fontSize: "var(--lg-text-sm)" }}>
                {profile.role === "admin" ? "Admin" : "Lawyer"}
              </div>
            </div>
          </div>
          <SignOutButton />
        </div>
      </section>

      <section className="card" aria-labelledby="password-heading">
        <div className="card__head">
          <h2 id="password-heading">Change password</h2>
        </div>
        <ActionForm action={changePassword} className="card__body stack">
          <div className="field">
            <label htmlFor="password">New password</label>
            <input id="password" name="password" type="password" className="input" minLength={10} autoComplete="new-password" required />
            <span className="field__hint">At least 10 characters.</span>
          </div>
          <div className="field">
            <label htmlFor="confirm">Repeat new password</label>
            <input id="confirm" name="confirm" type="password" className="input" minLength={10} autoComplete="new-password" required />
          </div>
          <div>
            <SubmitButton pendingLabel="Saving">Change password</SubmitButton>
          </div>
        </ActionForm>
      </section>
    </main>
  );
}
