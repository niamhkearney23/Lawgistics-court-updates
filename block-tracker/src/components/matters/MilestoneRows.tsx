import { completeMilestone } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { Money } from "@/components/ui/primitives";
import { dueLabel, type DueItem } from "@/lib/fees.ts";

/**
 * A ruled list of milestones: what is due, when, and what it is worth.
 * Open ones carry a "Mark complete" button; ones completed today can be undone.
 */
export function MilestoneRows({
  items,
  today,
  empty,
}: {
  items: DueItem[];
  today: string;
  empty?: string;
}) {
  if (items.length === 0)
    return empty ? <p className="secondary small">{empty}</p> : null;
  return (
    <ul className="ms-list">
      {items.map((i) => {
        const overdue =
          !i.completed_on && i.due_date !== null && i.due_date < today;
        const canUndo = i.completed_on === today;
        return (
          <li key={i.id} className="ms">
            <div className="ms__what">
              <span className="ms__no mono">{i.matter_no}</span>
              <span className="ms__desc">{i.description}</span>
              {i.title ? <span className="ms__sub">{i.title}</span> : null}
            </div>
            <div className={overdue ? "ms__due is-negative" : "ms__due"}>
              {i.completed_on ? "Completed" : dueLabel(i.due_date, today)}
            </div>
            <div className="ms__fee num">
              {i.fee_amount > 0 ? (
                <Money value={i.fee_amount} flat />
              ) : (
                <span className="muted">No fee</span>
              )}
            </div>
            <div className="ms__act">
              {!i.completed_on ? (
                <ActionForm action={completeMilestone}>
                  <input type="hidden" name="id" value={i.id} />
                  <SubmitButton
                    className="btn btn--quiet"
                    pendingLabel="Saving"
                  >
                    Mark complete
                  </SubmitButton>
                </ActionForm>
              ) : canUndo ? (
                <ActionForm action={completeMilestone}>
                  <input type="hidden" name="id" value={i.id} />
                  <input type="hidden" name="done" value="false" />
                  <SubmitButton className="textbtn" pendingLabel="Saving">
                    Undo
                  </SubmitButton>
                </ActionForm>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
