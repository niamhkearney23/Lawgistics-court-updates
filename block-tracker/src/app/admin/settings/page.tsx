import type { Metadata } from "next";
import Link from "next/link";
import { adminSaveSettings } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { AppHeader } from "@/components/AppHeader";
import { requireAdmin } from "@/lib/auth";
import { fetchLawyers, fetchSettings } from "@/lib/data";
import { addDays, currentMonday, formatDayMonth } from "@/lib/dates.ts";
import { BLOCKS_PER_WEEK, formatRM, settingsForWeek } from "@/lib/money.ts";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const profile = await requireAdmin();
  const supabase = await createClient();
  const [lawyers, settingsRows] = await Promise.all([fetchLawyers(supabase), fetchSettings(supabase)]);
  const thisMonday = currentMonday();
  const nextMonday = addDays(thisMonday, 7);

  return (
    <>
      <AppHeader profile={profile} current="settings" />
      <main className="page">
        <div className="stack">
          <p className="eyebrow">Admin</p>
          <h1>Money settings</h1>
          <p className="muted">
            Changes apply from the Monday you choose. Earlier weeks keep the figures they were run on.
          </p>
        </div>

        {lawyers.length === 0 ? (
          <p className="card muted">
            No lawyer accounts yet. <Link href="/admin/users">Create accounts</Link>
          </p>
        ) : null}

        {lawyers.map((lawyer) => {
          const rows = settingsRows.filter((s) => s.lawyer_id === lawyer.id);
          const current = settingsForWeek(rows, thisMonday);
          const pending = rows.find((s) => s.effective_from > thisMonday) ?? null;
          const shown = pending ?? current;
          return (
            <section key={lawyer.id} className="card stack" aria-labelledby={`s-${lawyer.id}`}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h2 id={`s-${lawyer.id}`}>{lawyer.display_name}</h2>
                {lawyer.active ? null : <span className="tag tag--quiet">Inactive</span>}
              </div>
              <p className="small muted">
                {current ? (
                  <>
                    This week: block value <span className="mono">{formatRM(current.block_value)}</span>, weekly cost{" "}
                    <span className="mono">{formatRM(current.weekly_cost)}</span>, full-week profit target{" "}
                    <span className="mono">
                      {formatRM(BLOCKS_PER_WEEK * current.block_value - current.weekly_cost)}
                    </span>
                    , share {current.share_percent === null ? "not set" : `${current.share_percent}%`}.
                  </>
                ) : (
                  "No settings apply to this week yet."
                )}
                {pending ? ` A change is queued from ${formatDayMonth(pending.effective_from)} and is shown below.` : ""}
              </p>
              <ActionForm action={adminSaveSettings} className="settings__form">
                <input type="hidden" name="lawyer_id" value={lawyer.id} />
                <div className="field">
                  <label htmlFor={`bv-${lawyer.id}`}>Block value (RM)</label>
                  <input
                    id={`bv-${lawyer.id}`}
                    name="block_value"
                    className="input mono"
                    inputMode="decimal"
                    defaultValue={shown?.block_value ?? ""}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor={`wc-${lawyer.id}`}>Weekly cost (RM)</label>
                  <input
                    id={`wc-${lawyer.id}`}
                    name="weekly_cost"
                    className="input mono"
                    inputMode="decimal"
                    defaultValue={shown?.weekly_cost ?? ""}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor={`sp-${lawyer.id}`}>Share of profit (%)</label>
                  <input
                    id={`sp-${lawyer.id}`}
                    name="share_percent"
                    className="input mono"
                    inputMode="decimal"
                    defaultValue={shown?.share_percent ?? ""}
                    placeholder="Not set"
                  />
                </div>
                <div className="field">
                  <label htmlFor={`ap-${lawyer.id}`}>Applies from</label>
                  <select id={`ap-${lawyer.id}`} name="applies" className="select" defaultValue="next">
                    <option value="next">Next Monday, {formatDayMonth(nextMonday)}</option>
                    <option value="this">This week, {formatDayMonth(thisMonday)}</option>
                  </select>
                </div>
                <div className="settings__actions">
                  <SubmitButton pendingLabel="Saving">Save</SubmitButton>
                </div>
              </ActionForm>
            </section>
          );
        })}
      </main>
    </>
  );
}
