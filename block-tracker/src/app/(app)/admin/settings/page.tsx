import type { Metadata } from "next";
import Link from "next/link";
import { adminSaveSettings } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { PageHeading } from "@/components/ui/PageHeading";
import { Avatar } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/auth";
import { fetchLawyers, fetchSettings } from "@/lib/data";
import { addDays, currentMonday, formatDayMonth } from "@/lib/dates.ts";
import { formatRM, settingsForWeek } from "@/lib/money.ts";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [lawyers, settingsRows] = await Promise.all([fetchLawyers(supabase), fetchSettings(supabase)]);
  const thisMonday = currentMonday();
  const nextMonday = addDays(thisMonday, 7);

  return (
    <main className="page">
      <PageHeading
        eyebrow="Admin"
        title="Settings"
        lede="The weekly fee target, weekly cost and profit share for each lawyer. A change applies from the Monday you choose; earlier weeks keep the figures they ran on."
      />

      <section aria-label="Lawyer settings">
        {lawyers.length === 0 ? (
          <div className="empty">
            <strong>No lawyers yet</strong>
            <p>
              <Link className="link" href="/admin/users">
                Create accounts
              </Link>
            </p>
          </div>
        ) : null}
        {lawyers.map((lawyer) => {
          const rows = settingsRows.filter((s) => s.lawyer_id === lawyer.id);
          const current = settingsForWeek(rows, thisMonday);
          const pending = rows.find((s) => s.effective_from > thisMonday) ?? null;
          const shown = pending ?? current;
          return (
            <div key={lawyer.id} className="setrow">
              <div className="setrow__who">
                <Avatar name={lawyer.display_name} />
                <div>
                  <div className="setrow__name">
                    {lawyer.display_name}
                    {lawyer.active ? "" : " (inactive)"}
                  </div>
                  <div className="setrow__meta num">
                    {pending
                      ? `Change queued from ${formatDayMonth(pending.effective_from)}`
                      : current
                        ? `Target ${formatRM(current.weekly_target)} a week`
                        : "No settings yet"}
                  </div>
                </div>
              </div>
              <ActionForm action={adminSaveSettings} className="setrow__form">
                <input type="hidden" name="lawyer_id" value={lawyer.id} />
                <div className="field">
                  <label htmlFor={`wt-${lawyer.id}`}>Weekly target (RM)</label>
                  <input id={`wt-${lawyer.id}`} name="weekly_target" className="input num" inputMode="decimal" defaultValue={shown?.weekly_target ?? ""} required />
                </div>
                <div className="field">
                  <label htmlFor={`bv-${lawyer.id}`}>Block value (RM)</label>
                  <input id={`bv-${lawyer.id}`} name="block_value" className="input num" inputMode="decimal" defaultValue={shown?.block_value ?? ""} required />
                </div>
                <div className="field">
                  <label htmlFor={`wc-${lawyer.id}`}>Weekly cost (RM)</label>
                  <input id={`wc-${lawyer.id}`} name="weekly_cost" className="input num" inputMode="decimal" defaultValue={shown?.weekly_cost ?? ""} required />
                </div>
                <div className="field">
                  <label htmlFor={`sp-${lawyer.id}`}>Share (%)</label>
                  <input id={`sp-${lawyer.id}`} name="share_percent" className="input num" inputMode="decimal" defaultValue={shown?.share_percent ?? ""} placeholder="Not set" />
                </div>
                <div className="field">
                  <label htmlFor={`ap-${lawyer.id}`}>Applies from</label>
                  <select id={`ap-${lawyer.id}`} name="applies" className="select" defaultValue="next">
                    <option value="next">Next Monday, {formatDayMonth(nextMonday)}</option>
                    <option value="this">This week, {formatDayMonth(thisMonday)}</option>
                  </select>
                </div>
                <SubmitButton className="btn btn--quiet" pendingLabel="Saving">Save</SubmitButton>
              </ActionForm>
            </div>
          );
        })}
      </section>
    </main>
  );
}
