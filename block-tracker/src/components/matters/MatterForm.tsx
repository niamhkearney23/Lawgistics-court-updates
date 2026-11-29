import { adminSaveMatter } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import type { Matter } from "@/lib/fees.ts";

/** Create or edit a matter. With a matter given, it saves in place; without, it creates one and opens it. */
export function MatterForm({
  matter,
  lawyers,
}: {
  matter?: Matter;
  lawyers: { id: string; display_name: string }[];
}) {
  return (
    <ActionForm action={adminSaveMatter} className="matterform">
      {matter ? <input type="hidden" name="id" value={matter.id} /> : null}
      <div className="field">
        <label htmlFor="matter_no">iManage matter number</label>
        <input
          id="matter_no"
          name="matter_no"
          className="input input--mono"
          defaultValue={matter?.matter_no ?? ""}
          maxLength={40}
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </div>
      <div className="field">
        <label htmlFor="title">Title</label>
        <input
          id="title"
          name="title"
          className="input"
          defaultValue={matter?.title ?? ""}
          maxLength={200}
          autoComplete="off"
        />
      </div>
      <div className="field">
        <label htmlFor="client">Client</label>
        <input
          id="client"
          name="client"
          className="input"
          defaultValue={matter?.client ?? ""}
          maxLength={200}
          autoComplete="off"
        />
      </div>
      <div className="field">
        <label htmlFor="lawyer_id">Lawyer</label>
        <select
          id="lawyer_id"
          name="lawyer_id"
          className="select"
          defaultValue={matter?.lawyer_id ?? ""}
        >
          <option value="">Unassigned</option>
          {lawyers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.display_name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="status">Status</label>
        <select
          id="status"
          name="status"
          className="select"
          defaultValue={matter?.status ?? "open"}
        >
          <option value="open">Open</option>
          <option value="closed">Closed</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="imanage_ref">
          iManage reference for the fee agreement
        </label>
        <input
          id="imanage_ref"
          name="imanage_ref"
          className="input"
          defaultValue={matter?.imanage_ref ?? ""}
          maxLength={200}
          autoComplete="off"
          placeholder="Optional: document number or link"
        />
      </div>
      <div className="matterform__actions">
        <SubmitButton className="btn" pendingLabel="Saving">
          {matter ? "Save matter" : "Create matter"}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
