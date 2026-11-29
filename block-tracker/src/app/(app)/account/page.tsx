import type { Metadata } from "next";
import { changePassword } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { SignOutButton } from "@/components/shell/Shells";
import { PageHeading } from "@/components/ui/PageHeading";
import { requireProfile } from "@/lib/auth";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const profile = await requireProfile();
  return (
    <main className="page page--narrow">
      <PageHeading eyebrow={profile.role === "admin" ? "Admin" : "Lawyer"} title={profile.display_name} />

      <section className="section section--ink" aria-labelledby="password-heading">
        <div className="section__head">
          <h2 id="password-heading">Change password</h2>
        </div>
        <ActionForm action={changePassword} className="stack">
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
            <SubmitButton className="btn" pendingLabel="Saving">
              Change password
            </SubmitButton>
          </div>
        </ActionForm>
      </section>

      <section className="section" aria-labelledby="session-heading">
        <div className="section__head" style={{ alignItems: "center", marginBottom: 0 }}>
          <h2 id="session-heading">Session</h2>
          <SignOutButton />
        </div>
      </section>
    </main>
  );
}
