import type { Metadata } from "next";
import { adminCreateUser, adminResetPassword, adminSetActive } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { AppHeader } from "@/components/AppHeader";
import { requireAdmin, type Profile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Accounts" };
export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const admin = await requireAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, role, active")
    .order("display_name", { ascending: true });
  const profiles = (data ?? []) as Profile[];

  // Email addresses live in Supabase auth, which needs the service role to list.
  const emails = new Map<string, string>();
  let emailError: string | null = null;
  try {
    const { data: list, error } = await createAdminClient().auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error) emailError = error.message;
    for (const u of list?.users ?? []) emails.set(u.id, u.email ?? "");
  } catch (e) {
    emailError = e instanceof Error ? e.message : "Could not load email addresses.";
  }

  return (
    <>
      <AppHeader profile={admin} current="users" />
      <main className="page">
        <div className="stack">
          <p className="eyebrow">Admin</p>
          <h1>Accounts</h1>
          <p className="muted">There is no public sign-up. Create each account here and pass on the temporary password.</p>
        </div>

        {emailError ? (
          <p role="alert" className="form-msg form-msg--error">
            {emailError}
          </p>
        ) : null}

        <section className="section" aria-labelledby="existing-heading">
          <h2 id="existing-heading">Existing accounts</h2>
          {profiles.map((p) => (
            <div key={p.id} className="card stack">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div>
                  <h3>{p.display_name}</h3>
                  <p className="small muted">{emails.get(p.id) || "Email not available"}</p>
                </div>
                <div className="row">
                  <span className="tag tag--quiet">{p.role === "admin" ? "Admin" : "Lawyer"}</span>
                  <span className={p.active ? "tag tag--ok" : "tag tag--missed"}>{p.active ? "Active" : "Inactive"}</span>
                </div>
              </div>
              <details>
                <summary>Reset password</summary>
                <ActionForm action={adminResetPassword} className="stack">
                  <input type="hidden" name="user_id" value={p.id} />
                  <div className="field">
                    <label htmlFor={`pw-${p.id}`}>New temporary password</label>
                    <input
                      id={`pw-${p.id}`}
                      name="password"
                      type="text"
                      className="input mono"
                      minLength={10}
                      autoComplete="off"
                      required
                    />
                    <span className="field__hint">At least 10 characters.</span>
                  </div>
                  <div className="row">
                    <SubmitButton className="button button--small" pendingLabel="Saving">
                      Reset password
                    </SubmitButton>
                  </div>
                </ActionForm>
              </details>
              {p.id === admin.id ? null : (
                <ActionForm action={adminSetActive} className="stack">
                  <input type="hidden" name="user_id" value={p.id} />
                  <input type="hidden" name="active" value={p.active ? "false" : "true"} />
                  <div className="row">
                    <SubmitButton className="button button--quiet button--small" pendingLabel="Saving">
                      {p.active ? "Deactivate account" : "Reactivate account"}
                    </SubmitButton>
                  </div>
                </ActionForm>
              )}
            </div>
          ))}
        </section>

        <section className="section" aria-labelledby="new-heading">
          <h2 id="new-heading">Create an account</h2>
          <ActionForm action={adminCreateUser} className="card stack">
            <div className="field">
              <label htmlFor="display_name">Name</label>
              <input id="display_name" name="display_name" className="input" maxLength={80} required />
            </div>
            <div className="field">
              <label htmlFor="new-email">Email</label>
              <input id="new-email" name="email" type="email" className="input" autoComplete="off" required />
            </div>
            <div className="field">
              <label htmlFor="role">Role</label>
              <select id="role" name="role" className="select" defaultValue="lawyer">
                <option value="lawyer">Lawyer</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="new-password">Temporary password</label>
              <input
                id="new-password"
                name="password"
                type="text"
                className="input mono"
                minLength={10}
                autoComplete="off"
                required
              />
              <span className="field__hint">At least 10 characters. They can change it after signing in.</span>
            </div>
            <div className="plan__slots">
              <div className="field">
                <label htmlFor="new-bv">Block value (RM)</label>
                <input id="new-bv" name="block_value" className="input mono" inputMode="decimal" defaultValue="1500" />
              </div>
              <div className="field">
                <label htmlFor="new-wc">Weekly cost (RM)</label>
                <input id="new-wc" name="weekly_cost" className="input mono" inputMode="decimal" defaultValue="5000" />
              </div>
            </div>
            <p className="field__hint">Block value and weekly cost apply to lawyer accounts only.</p>
            <div className="row">
              <SubmitButton pendingLabel="Creating">Create account</SubmitButton>
            </div>
          </ActionForm>
        </section>
      </main>
    </>
  );
}
