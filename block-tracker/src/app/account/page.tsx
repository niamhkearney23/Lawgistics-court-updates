import type { Metadata } from "next";
import { changePassword } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { AppHeader } from "@/components/AppHeader";
import { requireProfile } from "@/lib/auth";

export const metadata: Metadata = { title: "Password" };

export default async function AccountPage() {
  const profile = await requireProfile();
  return (
    <>
      <AppHeader profile={profile} current="account" />
      <main className="page page--narrow">
        <div className="stack">
          <p className="eyebrow">{profile.display_name}</p>
          <h1>Change password</h1>
        </div>
        <ActionForm action={changePassword} className="stack">
          <div className="field">
            <label htmlFor="password">New password</label>
            <input
              id="password"
              name="password"
              type="password"
              className="input"
              minLength={10}
              autoComplete="new-password"
              required
            />
            <span className="field__hint">At least 10 characters.</span>
          </div>
          <div className="field">
            <label htmlFor="confirm">Repeat new password</label>
            <input
              id="confirm"
              name="confirm"
              type="password"
              className="input"
              minLength={10}
              autoComplete="new-password"
              required
            />
          </div>
          <SubmitButton pendingLabel="Saving">Change password</SubmitButton>
        </ActionForm>
      </main>
    </>
  );
}
