import { daysBetween } from "@/lib/format";
import { OPEN_STAGE_IDS, RANK_DISCOVERY, RANK_PILOT_AGREED, RANK_PROPOSAL, STAGE_IDS, type StageId } from "@/lib/pipeline";

/**
 * The numbers shown above the pipeline. Pure functions over the list of enquiries, so they are easy to test
 * and impossible to get out of step with what is on screen.
 *
 * Proposed values and confirmed revenue are deliberately separate figures and are never added together.
 */

export interface SummaryEnquiry {
  stage: StageId;
  furthestRank: number;
  nextActionOn: string | null;
  proposalFeeSen: number | null;
  proposalMonthlySen: number | null;
  proposalSentOn: string | null;
  confirmedRevenueSen: number;
  confirmedPilotFeeSen: number;
}

export interface PipelineSummary {
  total: number;
  byStage: Record<StageId, number>;
  /** Enquiries that got as far as a discovery conversation, whatever happened next. */
  discoveryConversations: number;
  /** Enquiries that were sent a proposal, whatever happened next. */
  proposalsSent: number;
  /** Enquiries where a pilot was agreed in writing. */
  pilotsAgreed: number;
  /** Enquiries with a pilot fee actually received. */
  paidPilots: number;
  /** One-off fees in proposals that are still awaiting an answer. Not revenue. */
  openProposalFeeSen: number;
  openProposalCount: number;
  /** One-off fees agreed (pilot agreed, active or completed). Not revenue until it is received. */
  agreedFeeSen: number;
  /** Money received and recorded as such. */
  confirmedRevenueSen: number;
  overdueActions: number;
  dueTodayActions: number;
  noNextAction: number;
}

const isOpen = (stage: StageId) => stage !== "closed" && stage !== "completed";

export function summarise(enquiries: readonly SummaryEnquiry[], today: string): PipelineSummary {
  const byStage = Object.fromEntries(STAGE_IDS.map((id) => [id, 0])) as Record<StageId, number>;
  const summary: PipelineSummary = {
    total: enquiries.length,
    byStage,
    discoveryConversations: 0,
    proposalsSent: 0,
    pilotsAgreed: 0,
    paidPilots: 0,
    openProposalFeeSen: 0,
    openProposalCount: 0,
    agreedFeeSen: 0,
    confirmedRevenueSen: 0,
    overdueActions: 0,
    dueTodayActions: 0,
    noNextAction: 0,
  };
  for (const enquiry of enquiries) {
    byStage[enquiry.stage] += 1;
    if (enquiry.furthestRank >= RANK_DISCOVERY) summary.discoveryConversations += 1;
    if (enquiry.furthestRank >= RANK_PROPOSAL || enquiry.proposalSentOn !== null) summary.proposalsSent += 1;
    if (enquiry.furthestRank >= RANK_PILOT_AGREED) summary.pilotsAgreed += 1;
    if (enquiry.confirmedPilotFeeSen > 0) summary.paidPilots += 1;
    summary.confirmedRevenueSen += enquiry.confirmedRevenueSen;
    if (enquiry.stage === "proposal") {
      summary.openProposalCount += 1;
      summary.openProposalFeeSen += enquiry.proposalFeeSen ?? 0;
    }
    if (enquiry.stage === "pilot_agreed" || enquiry.stage === "active" || enquiry.stage === "completed") {
      summary.agreedFeeSen += enquiry.proposalFeeSen ?? 0;
    }
    if (isOpen(enquiry.stage)) {
      if (enquiry.nextActionOn === null) summary.noNextAction += 1;
      else {
        const days = daysBetween(today, enquiry.nextActionOn);
        if (days < 0) summary.overdueActions += 1;
        else if (days === 0) summary.dueTodayActions += 1;
      }
    }
  }
  return summary;
}

export type ActionUrgency = "overdue" | "today" | "soon" | "later" | "none" | "done";

/** How pressing an enquiry's next action is, for ordering and labelling the work list. */
export function actionUrgency(enquiry: { stage: StageId; nextActionOn: string | null }, today: string): ActionUrgency {
  if (!isOpen(enquiry.stage)) return "done";
  if (enquiry.nextActionOn === null) return "none";
  const days = daysBetween(today, enquiry.nextActionOn);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  return days <= 7 ? "soon" : "later";
}

const URGENCY_ORDER: Record<ActionUrgency, number> = { overdue: 0, today: 1, none: 2, soon: 3, later: 4, done: 5 };

/** Overdue first, then due today, then enquiries nobody has planned a next step for. */
export function byUrgency<T extends { stage: StageId; nextActionOn: string | null; createdAt: string }>(today: string) {
  return (a: T, b: T): number => {
    const diff = URGENCY_ORDER[actionUrgency(a, today)] - URGENCY_ORDER[actionUrgency(b, today)];
    if (diff !== 0) return diff;
    if (a.nextActionOn && b.nextActionOn && a.nextActionOn !== b.nextActionOn) return a.nextActionOn < b.nextActionOn ? -1 : 1;
    return a.createdAt < b.createdAt ? 1 : -1;
  };
}

export { OPEN_STAGE_IDS };
