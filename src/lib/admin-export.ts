import type { Enquiry, RevenueExportRow } from "@/lib/enquiries";
import { formatDay, formatDayTime } from "@/lib/format";
import { senToPlain } from "@/lib/money";
import { OPEN_STAGE_IDS, revenueKindLabel, segmentLabel, sourceLabel, stageLabel, teamSizeLabel, timingLabel } from "@/lib/pipeline";

/**
 * The two spreadsheet downloads: column headings and one row per record.
 *
 * Proposed values and confirmed revenue sit in separate columns whose headings say which is which, so a
 * total taken in a spreadsheet cannot mix the two by accident.
 */

export const ENQUIRY_EXPORT_HEADER = [
  "Reference",
  "Created (Malaysia time)",
  "Name",
  "Firm",
  "Email",
  "Phone",
  "Team size",
  "Timing",
  "Current tools",
  "Main problem",
  "Source",
  "Source detail",
  "Segment",
  "Stage",
  "Furthest stage reached",
  "Closed reason",
  "Owner",
  "Next action",
  "Next action date",
  "Proposed pilot fee (RM, not revenue)",
  "Proposed monthly support (RM, not revenue)",
  "Proposal sent date",
  "Confirmed revenue received (RM)",
  "Consent recorded (UTC)",
] as const;

/** The furthest point an enquiry reached, as a stage label. It is kept when the enquiry is later closed. */
export function furthestStageLabel(furthestRank: number): string {
  const id = OPEN_STAGE_IDS[furthestRank];
  return id ? stageLabel(id) : "";
}

export function enquiryExportRow(enquiry: Enquiry): string[] {
  return [
    enquiry.reference,
    formatDay(enquiry.createdAt),
    enquiry.name,
    enquiry.firmName,
    enquiry.email,
    enquiry.phone,
    teamSizeLabel(enquiry.teamSize),
    timingLabel(enquiry.timing),
    enquiry.currentTools,
    enquiry.mainProblem,
    sourceLabel(enquiry.source),
    enquiry.sourceDetail,
    segmentLabel(enquiry.segment),
    stageLabel(enquiry.stage),
    furthestStageLabel(enquiry.furthestRank),
    enquiry.closedReason,
    enquiry.owner,
    enquiry.nextAction,
    enquiry.nextActionOn ?? "",
    senToPlain(enquiry.proposalFeeSen),
    senToPlain(enquiry.proposalMonthlySen),
    enquiry.proposalSentOn ?? "",
    senToPlain(enquiry.confirmedRevenueSen),
    enquiry.consentAt ?? "no",
  ];
}

export const REVENUE_EXPORT_HEADER = [
  "Enquiry reference",
  "Firm",
  "Date received",
  "Amount received (RM)",
  "Kind",
  "Payment reference",
  "Note",
  "Recorded by",
  "Recorded at (Malaysia time)",
  "Voided",
  "Voided by",
  "Void reason",
] as const;

export function revenueExportRow(entry: RevenueExportRow): string[] {
  return [
    entry.enquiryReference,
    entry.firmName,
    entry.receivedOn,
    senToPlain(entry.amountSen),
    revenueKindLabel(entry.kind),
    entry.reference,
    entry.note,
    entry.createdBy,
    formatDayTime(entry.createdAt),
    entry.voidedAt ? "yes" : "no",
    entry.voidedBy,
    entry.voidReason,
  ];
}

/** "lawgistics-enquiries-2026-12-04.csv": the date is today in Malaysia. */
export function exportFileName(kind: "enquiries" | "revenue", today: string): string {
  return `lawgistics-${kind}-${today}.csv`;
}
