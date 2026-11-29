import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { adminCreateUser, adminResetPassword, adminSetActive } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { PageHeading } from "@/components/ui/PageHeading";
import { Avatar, StatusLabel } from "@/components/ui/primitives";
import { requireAdmin, type Profile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Accounts" };
export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const admin = await requireAdmin();
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, display_name, role, active").order("display_name", { ascending: true });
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
    <main className="page">
      <PageHeading eyebrow="Admin" title="Accounts" lede="There is no public sign-up. Create each account here and pass on the temporary password." />

      {emailError ? (
        <p role="alert" className="form-error" style={{ marginBottom: "var(--lg-5)" }}>{emailError}</p>
      ) : null}

      <div className="split">
        <section aria-labelledby="existing-heading">
          <div className="section__head">
            <h2 id="existing-heading">People</h2>
            <span className="section__meta">{profiles.length}</span>
          </div>
          <div>
            {profiles.map((p) => (
              <div key={p.id} className="acct">
                <details>
                  <summary className="acct__main">
                    <Avatar name={p.display_name} />
                    <span className="acct__id">
                      <span className="acct__name">{p.display_name}</span>
                      <br />
                      <span className="acct__email">{emails.get(p.id) || "Email not available"}</span>
                    </span>
                    <span className="acct__role">{p.role === "admin" ? "Admin" : "Lawyer"}</span>
                    <StatusLabel state={p.active ? "confirmed" : "missed"}>{p.active ? "Active" : "Inactive"}</StatusLabel>
                    <ChevronDown size={16} strokeWidth={1.5} className="muted" aria-hidden="true" />
                    <span className="visually-hidden">Manage {p.display_name}</span>
                  </summary>
                  <div className="acct__panel">
                    <ActionForm action={adminResetPassword}>
                      <input type="hidden" name="user_id" value={p.id} />
                      <div className="field">
                        <label htmlFor={`pw-${p.id}`}>New temporary password</label>
                        <input id={`pw-${p.id}`} name="password" type="text" className="input input--mono" minLength={10} autoComplete="off" placeholder="At least 10 characters" required />
                      </div>
                      <SubmitButton className="btn btn--quiet" pendingLabel="Saving">Reset password</SubmitButton>
                    </ActionForm>
                    {p.id === admin.id ? null : (
                      <ActionForm action={adminSetActive}>
                        <input type="hidden" name="user_id" value={p.id} />
                        <input type="hidden" name="active" value={p.active ? "false" : "true"} />
                        <p className="secondary small" style={{ alignSelf: "center" }}>
                          {p.active ? "Deactivating blocks sign-in and keeps all history." : "Reactivating restores sign-in."}
                        </p>
                        <SubmitButton className="btn btn--quiet" pendingLabel="Saving">{p.active ? "Deactivate" : "Reactivate"}</SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                </details>
              </div>
            ))}
          </div>
        </section>

        <aside className="split__aside">
        <section className="section section--ink" aria-labelledby="new-heading" style={{ paddingTop: "var(--lg-5)" }}>
          <div className="section__head">
            <h2 id="new-heading">New account</h2>
          </div>
          <ActionForm action={adminCreateUser} className="stack" inlineOk>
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
              <input id="new-password" name="password" type="text" className="input input--mono" minLength={10} autoComplete="off" required />
              <span className="field__hint">At least 10 characters. They can change it after signing in.</span>
            </div>
            <div className="plan__slots">
              <div className="field">
                <label htmlFor="new-wt">Weekly target (RM)</label>
                <input id="new-wt" name="weekly_target" className="input num" inputMode="decimal" defaultValue="10000" />
              </div>
              <div className="field">
                <label htmlFor="new-bv">Block value (RM)</label>
                <input id="new-bv" name="block_value" className="input num" inputMode="decimal" defaultValue="1500" />
              </div>
              <div className="field">
                <label htmlFor="new-wc">Weekly cost (RM)</label>
                <input id="new-wc" name="weekly_cost" className="input num" inputMode="decimal" defaultValue="5000" />
              </div>
            </div>
            <span className="field__hint">Target, block value and weekly cost apply to lawyer accounts only.</span>
            <div>
              <SubmitButton className="btn" pendingLabel="Creating">Create account</SubmitButton>
            </div>
          </ActionForm>
        </section>
        </aside>
      </div>
    </main>
  );
}
