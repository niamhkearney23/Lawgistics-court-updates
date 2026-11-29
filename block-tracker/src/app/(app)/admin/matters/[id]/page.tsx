import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminDeleteMatter, adminRemoveAgreement, adminSaveMilestones, adminUploadAgreement } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { MatterForm } from "@/components/matters/MatterForm";
import { PageHeading } from "@/components/ui/PageHeading";
import { Money } from "@/components/ui/primitives";
import { requireAdmin } from "@/lib/auth";
import { fetchLawyers, fetchMatters, fetchMilestones } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Matter" };
export const dynamic = "force-dynamic";

export default async function MatterPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const supabase = await createClient();
  const [matters, allMilestones, lawyers] = await Promise.all([fetchMatters(supabase), fetchMilestones(supabase), fetchLawyers(supabase)]);
  const matter = matters.find((m) => m.id === id);
  if (!matter) notFound();
  const milestones = allMilestones.filter((m) => m.matter_id === id).sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));

  const total = milestones.reduce((n, m) => n + m.fee_amount, 0);
  const earned = milestones.filter((m) => m.completed_on).reduce((n, m) => n + m.fee_amount, 0);

  return (
    <main className="page page--medium">
      <PageHeading
        eyebrow={
          <span className="crumbs">
            <Link href="/admin/matters">Matters</Link>
            <span aria-hidden="true">/</span>
            <span>{matter.matter_no}</span>
          </span>
        }
        title={matter.matter_no}
        lede={[matter.title, matter.client].filter(Boolean).join(" · ") || "No title yet"}
      />

      <section className="section section--ink" aria-labelledby="matter-heading">
        <div className="section__head">
          <h2 id="matter-heading">Matter</h2>
          <span className="section__meta">{matter.status === "closed" ? "Closed" : "Open"}</span>
        </div>
        <MatterForm matter={matter} lawyers={lawyers.filter((l) => l.active || l.id === matter.lawyer_id)} />
      </section>

      <section className="section" aria-labelledby="agreement-heading">
        <div className="section__head">
          <h2 id="agreement-heading">Fee agreement</h2>
        </div>
        <div className="figures" style={{ ["--cols" as string]: 3 }}>
          <div className="figure">
            <p className="eyebrow">Fees in the agreement</p>
            <p className="figure__value">
              <Money value={total} compact />
            </p>
            <p className="figure__note">{milestones.length} {milestones.length === 1 ? "milestone" : "milestones"}</p>
          </div>
          <div className="figure">
            <p className="eyebrow">Earned</p>
            <p className="figure__value">
              <Money value={earned} compact />
            </p>
            <p className="figure__note">Milestones completed</p>
          </div>
          <div className="figure">
            <p className="eyebrow">Still to earn</p>
            <p className="figure__value">
              <Money value={total - earned} compact />
            </p>
            <p className="figure__note">Not yet completed</p>
          </div>
        </div>

        <div className="agreement">
          {matter.fee_file_path ? (
            <div className="agreement__file">
              <a className="link" href={`/matters/${matter.id}/agreement`} target="_blank" rel="noopener">
                {matter.fee_file_name ?? "Fee agreement.pdf"}
              </a>
              <ActionForm action={adminRemoveAgreement}>
                <input type="hidden" name="matter_id" value={matter.id} />
                <SubmitButton className="textbtn" pendingLabel="Removing">
                  Remove
                </SubmitButton>
              </ActionForm>
            </div>
          ) : (
            <p className="secondary small">No fee agreement uploaded yet.</p>
          )}
          <ActionForm action={adminUploadAgreement} className="agreement__upload">
            <input type="hidden" name="matter_id" value={matter.id} />
            <div className="field">
              <label htmlFor="agreement-file">{matter.fee_file_path ? "Replace with a new PDF" : "Upload the fee agreement (PDF)"}</label>
              <input id="agreement-file" name="file" type="file" accept="application/pdf,.pdf" className="input input--file" required />
              <span className="field__hint">Up to 5 MB. Download it from iManage, then upload it here. The figures typed below drive the tracking.</span>
            </div>
            <SubmitButton className="btn btn--quiet" pendingLabel="Uploading">
              Upload
            </SubmitButton>
          </ActionForm>
        </div>
      </section>

      <section className="section" aria-labelledby="milestones-heading">
        <div className="section__head">
          <h2 id="milestones-heading">Milestones</h2>
          <span className="section__meta">A fee is earned in the week its milestone is completed</span>
        </div>
        <ActionForm action={adminSaveMilestones} className="mse">
          <input type="hidden" name="matter_id" value={matter.id} />
          <div className="mse__head" aria-hidden="true">
            <span className="eyebrow">Description</span>
            <span className="eyebrow">Due date</span>
            <span className="eyebrow">Fee (RM)</span>
            <span className="eyebrow">Completed on</span>
            <span className="eyebrow">Remove</span>
          </div>
          {milestones.map((m) => (
            <div key={m.id} className="mse__row">
              <input type="hidden" name="ms_id" value={m.id} />
              <div className="field mse__desc">
                <label htmlFor={`d-${m.id}`}>Description</label>
                <input id={`d-${m.id}`} name={`ms_${m.id}_description`} className="input" defaultValue={m.description} maxLength={200} />
              </div>
              <div className="field">
                <label htmlFor={`due-${m.id}`}>Due date</label>
                <input id={`due-${m.id}`} name={`ms_${m.id}_due`} type="date" className="input" defaultValue={m.due_date ?? ""} />
              </div>
              <div className="field">
                <label htmlFor={`f-${m.id}`}>Fee (RM)</label>
                <input id={`f-${m.id}`} name={`ms_${m.id}_fee`} className="input num" inputMode="decimal" defaultValue={m.fee_amount ? String(m.fee_amount) : ""} placeholder="0" />
              </div>
              <div className="field">
                <label htmlFor={`c-${m.id}`}>Completed on</label>
                <input id={`c-${m.id}`} name={`ms_${m.id}_done`} type="date" className="input" defaultValue={m.completed_on ?? ""} />
              </div>
              <label className="mse__del">
                <input type="checkbox" name={`ms_${m.id}_delete`} />
                <span>Remove</span>
              </label>
            </div>
          ))}
          <div className="mse__row mse__row--new">
            <div className="field mse__desc">
              <label htmlFor="new_description">Add a milestone</label>
              <input id="new_description" name="new_description" className="input" maxLength={200} placeholder="Description, for example Defence filed" />
            </div>
            <div className="field">
              <label htmlFor="new_due">Due date</label>
              <input id="new_due" name="new_due" type="date" className="input" />
            </div>
            <div className="field">
              <label htmlFor="new_fee">Fee (RM)</label>
              <input id="new_fee" name="new_fee" className="input num" inputMode="decimal" placeholder="0" />
            </div>
          </div>
          <div className="matterform__actions">
            <SubmitButton className="btn" pendingLabel="Saving">
              Save milestones
            </SubmitButton>
          </div>
        </ActionForm>
      </section>

      <section className="section" aria-labelledby="danger-heading">
        <details className="danger">
          <summary id="danger-heading">Delete this matter</summary>
          <ActionForm action={adminDeleteMatter} className="stack">
            <input type="hidden" name="id" value={matter.id} />
            <p className="secondary small">This deletes the matter, its milestones and its fee agreement. It cannot be undone. Type {matter.matter_no} to confirm.</p>
            <div className="field">
              <label htmlFor="confirm">Matter number</label>
              <input id="confirm" name="confirm" className="input input--mono" autoComplete="off" />
            </div>
            <div>
              <SubmitButton className="btn btn--quiet" pendingLabel="Deleting">
                Delete matter
              </SubmitButton>
            </div>
          </ActionForm>
        </details>
      </section>
    </main>
  );
}
