/**
 * The pipeline's vocabulary: stages, sources, segments and the options offered on the public form.
 * No database or framework code here, so it can be imported from anywhere (including the browser).
 */

export const STAGES = [
  { id: "new", label: "New enquiry", hint: "Arrived, not yet looked at." },
  { id: "qualified", label: "Qualified", hint: "Fits the pilot: right kind of practice, real problem, plausible timing." },
  { id: "discovery", label: "Discovery", hint: "A discovery conversation is booked or has happened." },
  { id: "proposal", label: "Proposal", hint: "A written proposal has been sent." },
  { id: "pilot_agreed", label: "Pilot agreed", hint: "Scope and fee agreed in writing." },
  { id: "active", label: "Active", hint: "The pilot is being delivered." },
  { id: "completed", label: "Completed", hint: "Pilot finished and reviewed with the firm." },
  { id: "closed", label: "Closed / Not proceeding", hint: "Not going ahead. Record why." },
] as const;

export type StageId = (typeof STAGES)[number]["id"];

export const STAGE_IDS = STAGES.map((s) => s.id) as [StageId, ...StageId[]];

/** Order of the stages an enquiry moves forward through. "closed" sits outside the sequence. */
export const OPEN_STAGE_IDS: readonly StageId[] = STAGE_IDS.filter((id) => id !== "closed");

export function stageLabel(id: string): string {
  return STAGES.find((s) => s.id === id)?.label ?? id;
}

/** 0 for "new" up to 6 for "completed". "closed" has no rank of its own. */
export function stageRank(id: StageId): number {
  return OPEN_STAGE_IDS.indexOf(id);
}

/** The stage that normally follows, or null at the end of the line. */
export function nextStage(id: StageId): StageId | null {
  const rank = stageRank(id);
  if (rank < 0) return null;
  return OPEN_STAGE_IDS[rank + 1] ?? null;
}

/** Ranks used by the three measures of success. */
export const RANK_DISCOVERY = stageRank("discovery");
export const RANK_PROPOSAL = stageRank("proposal");
export const RANK_PILOT_AGREED = stageRank("pilot_agreed");

export const SOURCES = [
  { id: "website", label: "Website form" },
  { id: "existing_relationship", label: "Existing relationship" },
  { id: "referral", label: "Referral" },
  { id: "event", label: "Event or training" },
  { id: "outreach", label: "Our outreach" },
  { id: "other", label: "Other" },
] as const;
export type SourceId = (typeof SOURCES)[number]["id"];
export const SOURCE_IDS = SOURCES.map((s) => s.id) as [SourceId, ...SourceId[]];

export const SEGMENTS = [
  { id: "unknown", label: "Not yet classified" },
  { id: "setting_up", label: "Setting up an independent practice" },
  { id: "small_firm", label: "Owner of a small firm" },
  { id: "other", label: "Other" },
] as const;
export type SegmentId = (typeof SEGMENTS)[number]["id"];
export const SEGMENT_IDS = SEGMENTS.map((s) => s.id) as [SegmentId, ...SegmentId[]];

/** Team sizes offered on the public form. The first option is how a lawyer who has not opened yet identifies. */
export const TEAM_SIZES = [
  { id: "setting_up", label: "Not open yet: I am setting up" },
  { id: "solo", label: "Just me" },
  { id: "2-5", label: "2 to 5 people" },
  { id: "6-15", label: "6 to 15 people" },
  { id: "16+", label: "16 or more" },
] as const;
export type TeamSizeId = (typeof TEAM_SIZES)[number]["id"];
export const TEAM_SIZE_IDS = TEAM_SIZES.map((s) => s.id) as [TeamSizeId, ...TeamSizeId[]];

export const TIMINGS = [
  { id: "now", label: "Within the next month" },
  { id: "1-3m", label: "In 1 to 3 months" },
  { id: "3-6m", label: "In 3 to 6 months" },
  { id: "exploring", label: "No fixed date, exploring" },
] as const;
export type TimingId = (typeof TIMINGS)[number]["id"];
export const TIMING_IDS = TIMINGS.map((s) => s.id) as [TimingId, ...TimingId[]];

/** Tools a firm can tick on the public form. Stored as a plain comma-separated line of labels. */
export const TOOL_OPTIONS = [
  { id: "email", label: "Outlook or Gmail" },
  { id: "word", label: "Word or Google Docs" },
  { id: "spreadsheets", label: "Excel or other spreadsheets" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "shared_drive", label: "Shared drive (OneDrive, Google Drive, Dropbox)" },
  { id: "practice_software", label: "Practice management software" },
  { id: "accounting", label: "Accounting software" },
  { id: "paper", label: "Paper files" },
] as const;
export type ToolId = (typeof TOOL_OPTIONS)[number]["id"];
export const TOOL_IDS = TOOL_OPTIONS.map((t) => t.id) as [ToolId, ...ToolId[]];

export const REVENUE_KINDS = [
  { id: "pilot_fee", label: "Pilot fee" },
  { id: "support_fee", label: "Recurring support fee" },
  { id: "other", label: "Other" },
] as const;
export type RevenueKindId = (typeof REVENUE_KINDS)[number]["id"];
export const REVENUE_KIND_IDS = REVENUE_KINDS.map((k) => k.id) as [RevenueKindId, ...RevenueKindId[]];

export const DRAFT_KINDS = ["follow_up", "proposal"] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

function labelOf(list: readonly { id: string; label: string }[], id: string): string {
  return list.find((item) => item.id === id)?.label ?? id;
}
/** How staff see it. The public form's wording is first-person, which reads oddly in the pipeline. */
export const teamSizeLabel = (id: string) => (id === "setting_up" ? "Not open yet (setting up)" : labelOf(TEAM_SIZES, id));
export const timingLabel = (id: string) => labelOf(TIMINGS, id);
export const sourceLabel = (id: string) => labelOf(SOURCES, id);
export const segmentLabel = (id: string) => labelOf(SEGMENTS, id);
export const revenueKindLabel = (id: string) => labelOf(REVENUE_KINDS, id);

/** A sensible first guess at the segment from the team size given on the form. Staff can change it. */
export function segmentFromTeamSize(teamSize: string): SegmentId {
  if (teamSize === "setting_up") return "setting_up";
  if (teamSize === "solo" || teamSize === "2-5" || teamSize === "6-15") return "small_firm";
  return "unknown";
}
