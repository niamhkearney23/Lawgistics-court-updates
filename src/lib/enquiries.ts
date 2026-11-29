import "server-only";
import { randomInt } from "node:crypto";
import { pgErrorCode, query } from "@/lib/db";
import { formatRinggit } from "@/lib/money";
import {
  type DraftKind,
  type RevenueKindId,
  type SegmentId,
  type SourceId,
  type StageId,
  revenueKindLabel,
  segmentLabel,
  stageRank,
} from "@/lib/pipeline";

/**
 * Everything the app reads from or writes to the pipeline tables.
 *
 * Each write is a single SQL statement (data-modifying CTEs where two tables change together), so it is
 * atomic without holding a transaction open, which matters on serverless connections.
 */

export class EnquiryNotFoundError extends Error {
  constructor() {
    super("That enquiry no longer exists.");
    this.name = "EnquiryNotFoundError";
  }
}

/** Someone else changed the enquiry after this page was loaded. */
export class StaleEnquiryError extends Error {
  constructor() {
    super("This enquiry was changed by someone else while you were editing. Reload and try again.");
    this.name = "StaleEnquiryError";
  }
}

export class HasConfirmedRevenueError extends Error {
  constructor() {
    super("This enquiry has confirmed revenue recorded against it, so it cannot be deleted.");
    this.name = "HasConfirmedRevenueError";
  }
}

export interface Enquiry {
  id: string;
  reference: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  name: string;
  firmName: string;
  email: string;
  phone: string;
  teamSize: string;
  currentTools: string;
  mainProblem: string;
  timing: string;
  source: SourceId;
  sourceDetail: string;
  consentAt: string | null;
  consentWording: string;
  privacyNoticeVersion: string;
  stage: StageId;
  stageChangedAt: string;
  furthestRank: number;
  closedReason: string;
  segment: SegmentId;
  owner: string;
  nextAction: string;
  nextActionOn: string | null;
  proposalFeeSen: number | null;
  proposalMonthlySen: number | null;
  proposalSentOn: string | null;
  /** Money actually received, voided entries excluded. */
  confirmedRevenueSen: number;
  confirmedPilotFeeSen: number;
}

export interface EnquiryEvent {
  id: string;
  createdAt: string;
  actor: string;
  kind: "created" | "note" | "stage" | "details" | "revenue" | "draft";
  body: string;
  fromStage: string | null;
  toStage: string | null;
}

export interface RevenueEntry {
  id: string;
  receivedOn: string;
  amountSen: number;
  kind: RevenueKindId;
  reference: string;
  note: string;
  createdAt: string;
  createdBy: string;
  voidedAt: string | null;
  voidedBy: string;
  voidReason: string;
}

export interface Draft {
  kind: DraftKind;
  subject: string;
  body: string;
  updatedAt: string;
  updatedBy: string;
}

export interface EnquiryDetail {
  enquiry: Enquiry;
  events: EnquiryEvent[];
  revenue: RevenueEntry[];
  drafts: Partial<Record<DraftKind, Draft>>;
  /** Other enquiries from the same email address, so a repeat is not treated as a stranger. */
  sameEmail: { id: string; reference: string; createdAt: string }[];
}

const timestamp = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
const day = (column: string) => `to_char(${column}, 'YYYY-MM-DD')`;

const ENQUIRY_COLUMNS = `
  e.id::text AS id, e.reference, ${timestamp("e.created_at")} AS created_at, ${timestamp("e.updated_at")} AS updated_at,
  e.version, e.name, e.firm_name, e.email, e.phone, e.team_size, e.current_tools, e.main_problem, e.timing,
  e.source, e.source_detail, ${timestamp("e.consent_at")} AS consent_at, e.consent_wording, e.privacy_notice_version,
  e.stage, ${timestamp("e.stage_changed_at")} AS stage_changed_at, e.furthest_rank, e.closed_reason, e.segment, e.owner,
  e.next_action, ${day("e.next_action_on")} AS next_action_on, e.proposal_fee_sen, e.proposal_monthly_sen,
  ${day("e.proposal_sent_on")} AS proposal_sent_on,
  COALESCE(r.total, 0)::text AS confirmed_revenue_sen, COALESCE(r.pilot_total, 0)::text AS confirmed_pilot_fee_sen`;

const ENQUIRY_FROM = `
  FROM enquiries e
  LEFT JOIN (
    SELECT enquiry_id, sum(amount_sen) AS total, sum(amount_sen) FILTER (WHERE kind = 'pilot_fee') AS pilot_total
    FROM revenue_entries WHERE voided_at IS NULL GROUP BY enquiry_id
  ) r ON r.enquiry_id = e.id`;

type EnquiryRow = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === "string" ? value : value === null || value === undefined ? "" : String(value));
const nullableText = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const nullableInt = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

function toEnquiry(row: EnquiryRow): Enquiry {
  return {
    id: text(row.id),
    reference: text(row.reference),
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
    version: Number(row.version),
    name: text(row.name),
    firmName: text(row.firm_name),
    email: text(row.email),
    phone: text(row.phone),
    teamSize: text(row.team_size),
    currentTools: text(row.current_tools),
    mainProblem: text(row.main_problem),
    timing: text(row.timing),
    source: text(row.source) as SourceId,
    sourceDetail: text(row.source_detail),
    consentAt: nullableText(row.consent_at),
    consentWording: text(row.consent_wording),
    privacyNoticeVersion: text(row.privacy_notice_version),
    stage: text(row.stage) as StageId,
    stageChangedAt: text(row.stage_changed_at),
    furthestRank: Number(row.furthest_rank),
    closedReason: text(row.closed_reason),
    segment: text(row.segment) as SegmentId,
    owner: text(row.owner),
    nextAction: text(row.next_action),
    nextActionOn: nullableText(row.next_action_on),
    proposalFeeSen: nullableInt(row.proposal_fee_sen),
    proposalMonthlySen: nullableInt(row.proposal_monthly_sen),
    proposalSentOn: nullableText(row.proposal_sent_on),
    confirmedRevenueSen: Number(row.confirmed_revenue_sen ?? 0),
    confirmedPilotFeeSen: Number(row.confirmed_pilot_fee_sen ?? 0),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isEnquiryId = (value: string): boolean => UUID.test(value);

// No 0, 1, I or O: a reference read out over the phone should survive the journey.
const REFERENCE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function newReference(): string {
  let out = "LG-";
  for (let index = 0; index < 6; index += 1) out += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return out;
}

export interface NewEnquiry {
  name: string;
  firmName: string;
  email: string;
  phone: string;
  teamSize: string;
  currentTools: string;
  mainProblem: string;
  timing: string;
  source: SourceId;
  sourceDetail: string;
  segment: SegmentId;
  /** Present only for the public form, where the person ticked the consent box. */
  consent: { wording: string; privacyNoticeVersion: string } | null;
  actor: string;
}

/**
 * Saves a new enquiry and its first timeline entry in one statement.
 * Resolves only once Postgres has confirmed the row, which is what lets the form say "received".
 */
export async function createEnquiry(input: NewEnquiry): Promise<{ id: string; reference: string }> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const rows = await query<{ id: string; reference: string }>(
        `WITH created AS (
           INSERT INTO enquiries (reference, name, firm_name, email, phone, team_size, current_tools, main_problem, timing,
                                  source, source_detail, segment, consent_at, consent_wording, privacy_notice_version)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                   CASE WHEN $13::boolean THEN now() ELSE NULL END, $14, $15)
           RETURNING id, reference
         ), logged AS (
           INSERT INTO enquiry_events (enquiry_id, actor, kind, body, to_stage)
           SELECT id, $16, 'created', $17, 'new' FROM created
         )
         SELECT id::text AS id, reference FROM created`,
        [
          newReference(),
          input.name,
          input.firmName,
          input.email,
          input.phone,
          input.teamSize,
          input.currentTools,
          input.mainProblem,
          input.timing,
          input.source,
          input.sourceDetail,
          input.segment,
          input.consent !== null,
          input.consent?.wording ?? "",
          input.consent?.privacyNoticeVersion ?? "",
          input.actor,
          input.source === "website" ? "Submitted through the website form." : "Added by hand.",
        ],
      );
      const created = rows[0];
      if (!created) throw new Error("The database accepted the enquiry but returned nothing.");
      return created;
    } catch (error) {
      // A clash on the random reference is the only thing worth retrying.
      if (pgErrorCode(error) === "23505" && attempt < 4) continue;
      throw error;
    }
  }
  throw new Error("Could not allocate a unique reference.");
}

export async function listEnquiries(): Promise<Enquiry[]> {
  const rows = await query<EnquiryRow>(`SELECT ${ENQUIRY_COLUMNS} ${ENQUIRY_FROM} ORDER BY e.created_at DESC, e.reference`);
  return rows.map(toEnquiry);
}

export async function getEnquiry(id: string): Promise<Enquiry | null> {
  if (!isEnquiryId(id)) return null;
  const rows = await query<EnquiryRow>(`SELECT ${ENQUIRY_COLUMNS} ${ENQUIRY_FROM} WHERE e.id = $1`, [id]);
  return rows[0] ? toEnquiry(rows[0]) : null;
}

export async function getEnquiryDetail(id: string): Promise<EnquiryDetail | null> {
  const enquiry = await getEnquiry(id);
  if (!enquiry) return null;
  const [events, revenue, drafts, sameEmail] = await Promise.all([
    query<Record<string, unknown>>(
      `SELECT id::text AS id, ${timestamp("created_at")} AS created_at, actor, kind, body, from_stage, to_stage
       FROM enquiry_events WHERE enquiry_id = $1 ORDER BY created_at DESC, id DESC`,
      [id],
    ),
    query<Record<string, unknown>>(
      `SELECT id::text AS id, ${day("received_on")} AS received_on, amount_sen, kind, reference, note,
              ${timestamp("created_at")} AS created_at, created_by, ${timestamp("voided_at")} AS voided_at, voided_by, void_reason
       FROM revenue_entries WHERE enquiry_id = $1 ORDER BY received_on DESC, created_at DESC`,
      [id],
    ),
    query<Record<string, unknown>>(
      `SELECT kind, subject, body, ${timestamp("updated_at")} AS updated_at, updated_by FROM drafts WHERE enquiry_id = $1`,
      [id],
    ),
    query<Record<string, unknown>>(
      `SELECT id::text AS id, reference, ${timestamp("created_at")} AS created_at
       FROM enquiries WHERE lower(email) = lower($1) AND id <> $2 ORDER BY created_at DESC LIMIT 10`,
      [enquiry.email, id],
    ),
  ]);
  const draftMap: Partial<Record<DraftKind, Draft>> = {};
  for (const row of drafts) {
    const kind = text(row.kind) as DraftKind;
    draftMap[kind] = { kind, subject: text(row.subject), body: text(row.body), updatedAt: text(row.updated_at), updatedBy: text(row.updated_by) };
  }
  return {
    enquiry,
    events: events.map((row) => ({
      id: text(row.id),
      createdAt: text(row.created_at),
      actor: text(row.actor),
      kind: text(row.kind) as EnquiryEvent["kind"],
      body: text(row.body),
      fromStage: nullableText(row.from_stage),
      toStage: nullableText(row.to_stage),
    })),
    revenue: revenue.map((row) => ({
      id: text(row.id),
      receivedOn: text(row.received_on),
      amountSen: Number(row.amount_sen),
      kind: text(row.kind) as RevenueKindId,
      reference: text(row.reference),
      note: text(row.note),
      createdAt: text(row.created_at),
      createdBy: text(row.created_by),
      voidedAt: nullableText(row.voided_at),
      voidedBy: text(row.voided_by),
      voidReason: text(row.void_reason),
    })),
    drafts: draftMap,
    sameEmail: sameEmail.map((row) => ({ id: text(row.id), reference: text(row.reference), createdAt: text(row.created_at) })),
  };
}

export interface PipelineDetails {
  segment: SegmentId;
  owner: string;
  nextAction: string;
  nextActionOn: string | null;
  proposalFeeSen: number | null;
  proposalMonthlySen: number | null;
  proposalSentOn: string | null;
}

function describeChanges(before: Enquiry, after: PipelineDetails): string[] {
  const changes: string[] = [];
  if (before.segment !== after.segment) changes.push(`Segment: ${segmentLabel(after.segment)}`);
  if (before.owner !== after.owner) changes.push(`Owner: ${after.owner || "nobody"}`);
  if (before.nextAction !== after.nextAction || before.nextActionOn !== after.nextActionOn) {
    changes.push(
      after.nextAction || after.nextActionOn
        ? `Next action: ${after.nextAction || "(not described)"}${after.nextActionOn ? ` by ${after.nextActionOn}` : ""}`
        : "Next action cleared",
    );
  }
  if (before.proposalFeeSen !== after.proposalFeeSen) {
    changes.push(`Proposed pilot fee: ${after.proposalFeeSen === null ? "cleared" : formatRinggit(after.proposalFeeSen)}`);
  }
  if (before.proposalMonthlySen !== after.proposalMonthlySen) {
    changes.push(
      `Proposed monthly support: ${after.proposalMonthlySen === null ? "cleared" : formatRinggit(after.proposalMonthlySen)}`,
    );
  }
  if (before.proposalSentOn !== after.proposalSentOn) changes.push(`Proposal sent: ${after.proposalSentOn ?? "date cleared"}`);
  return changes;
}

/** Saves the working details of an enquiry. `version` is the one the editor loaded. */
export async function updatePipelineDetails(id: string, version: number, details: PipelineDetails, actor: string): Promise<void> {
  const before = await getEnquiry(id);
  if (!before) throw new EnquiryNotFoundError();
  if (before.version !== version) throw new StaleEnquiryError();
  const changes = describeChanges(before, details);
  if (changes.length === 0) return;
  const rows = await query<{ id: string }>(
    `WITH updated AS (
       UPDATE enquiries
       SET segment = $3, owner = $4, next_action = $5, next_action_on = $6::date, proposal_fee_sen = $7,
           proposal_monthly_sen = $8, proposal_sent_on = $9::date, updated_at = now(), version = version + 1
       WHERE id = $1 AND version = $2
       RETURNING id
     ), logged AS (
       INSERT INTO enquiry_events (enquiry_id, actor, kind, body) SELECT id, $10, 'details', $11 FROM updated
     )
     SELECT id::text AS id FROM updated`,
    [
      id,
      version,
      details.segment,
      details.owner,
      details.nextAction,
      details.nextActionOn,
      details.proposalFeeSen,
      details.proposalMonthlySen,
      details.proposalSentOn,
      actor,
      changes.join("\n"),
    ],
  );
  if (rows.length === 0) throw new StaleEnquiryError();
}

/**
 * Moves an enquiry to another stage. `correction` is for undoing a mis-click: it also resets how far the
 * enquiry is counted as having reached, so the mistake does not inflate the measures.
 */
export async function changeStage(
  id: string,
  version: number,
  to: StageId,
  options: { actor: string; closedReason?: string; correction?: boolean },
): Promise<"moved" | "reason-updated" | "unchanged"> {
  const before = await getEnquiry(id);
  if (!before) throw new EnquiryNotFoundError();
  if (before.version !== version) throw new StaleEnquiryError();
  if (before.stage === to) {
    // Already there. The one thing worth changing in place is the recorded reason for closing.
    const reason = options.closedReason ?? "";
    if (to !== "closed" || reason === "" || reason === before.closedReason) return "unchanged";
    const updated = await query<{ id: string }>(
      `WITH changed AS (
         UPDATE enquiries SET closed_reason = $3, updated_at = now(), version = version + 1
         WHERE id = $1 AND version = $2 RETURNING id
       ), logged AS (
         INSERT INTO enquiry_events (enquiry_id, actor, kind, body) SELECT id, $4, 'details', $5 FROM changed
       )
       SELECT id::text AS id FROM changed`,
      [id, version, reason, options.actor, `Reason for closing: ${reason}`],
    );
    if (updated.length === 0) throw new StaleEnquiryError();
    return "reason-updated";
  }
  const rank = stageRank(to);
  const closedReason = to === "closed" ? (options.closedReason ?? "") : "";
  const resetFurthest = Boolean(options.correction) && rank >= 0;
  const rows = await query<{ id: string }>(
    `WITH moved AS (
       UPDATE enquiries
       SET stage = $3, stage_changed_at = now(), updated_at = now(), version = version + 1, closed_reason = $4,
           furthest_rank = CASE WHEN $5::boolean THEN $6::integer ELSE GREATEST(furthest_rank, $6::integer) END
       WHERE id = $1 AND version = $2
       RETURNING id
     ), logged AS (
       INSERT INTO enquiry_events (enquiry_id, actor, kind, body, from_stage, to_stage)
       SELECT id, $7, 'stage', $8, $9, $3 FROM moved
     )
     SELECT id::text AS id FROM moved`,
    [
      id,
      version,
      to,
      closedReason,
      resetFurthest,
      Math.max(rank, 0),
      options.actor,
      [closedReason, options.correction ? "Recorded as a correction." : ""].filter(Boolean).join(" "),
      before.stage,
    ],
  );
  if (rows.length === 0) throw new StaleEnquiryError();
  return "moved";
}

export async function addNote(id: string, actor: string, body: string): Promise<void> {
  if (!isEnquiryId(id)) throw new EnquiryNotFoundError();
  const rows = await query<{ id: string }>(
    `WITH note AS (
       INSERT INTO enquiry_events (enquiry_id, actor, kind, body)
       SELECT id, $2, 'note', $3 FROM enquiries WHERE id = $1
       RETURNING enquiry_id
     )
     UPDATE enquiries SET updated_at = now() WHERE id IN (SELECT enquiry_id FROM note) RETURNING id::text AS id`,
    [id, actor, body],
  );
  if (rows.length === 0) throw new EnquiryNotFoundError();
}

export interface NewRevenue {
  receivedOn: string;
  amountSen: number;
  kind: RevenueKindId;
  reference: string;
  note: string;
}

/** Records money that has actually been received. Proposed values never arrive here. */
export async function addRevenue(id: string, actor: string, entry: NewRevenue): Promise<void> {
  if (!isEnquiryId(id)) throw new EnquiryNotFoundError();
  const summary = `Confirmed ${formatRinggit(entry.amountSen)} received on ${entry.receivedOn} (${revenueKindLabel(entry.kind)})${
    entry.reference ? `, ref ${entry.reference}` : ""
  }.`;
  const rows = await query<{ id: string }>(
    `WITH entry AS (
       INSERT INTO revenue_entries (enquiry_id, received_on, amount_sen, kind, reference, note, created_by)
       SELECT id, $2::date, $3, $4, $5, $6, $7 FROM enquiries WHERE id = $1
       RETURNING enquiry_id
     ), logged AS (
       INSERT INTO enquiry_events (enquiry_id, actor, kind, body) SELECT enquiry_id, $7, 'revenue', $8 FROM entry
     )
     UPDATE enquiries SET updated_at = now() WHERE id IN (SELECT enquiry_id FROM entry) RETURNING id::text AS id`,
    [id, entry.receivedOn, entry.amountSen, entry.kind, entry.reference, entry.note, actor, summary],
  );
  if (rows.length === 0) throw new EnquiryNotFoundError();
}

/** Marks an entry as recorded in error. The row stays, struck through, and stops counting. */
export async function voidRevenue(enquiryId: string, revenueId: string, actor: string, reason: string): Promise<void> {
  if (!isEnquiryId(enquiryId) || !isEnquiryId(revenueId)) throw new EnquiryNotFoundError();
  const rows = await query<{ id: string }>(
    `WITH voided AS (
       UPDATE revenue_entries SET voided_at = now(), voided_by = $3, void_reason = $4
       WHERE id = $2 AND enquiry_id = $1 AND voided_at IS NULL
       RETURNING enquiry_id, amount_sen, received_on
     ), logged AS (
       INSERT INTO enquiry_events (enquiry_id, actor, kind, body)
       SELECT enquiry_id, $3,
              'revenue',
              'Voided the entry of RM ' || to_char(amount_sen / 100.0, 'FM999G999G990D00') || ' dated ' ||
              to_char(received_on, 'YYYY-MM-DD') || ': ' || $4
       FROM voided
     )
     UPDATE enquiries SET updated_at = now() WHERE id IN (SELECT enquiry_id FROM voided) RETURNING id::text AS id`,
    [enquiryId, revenueId, actor, reason],
  );
  if (rows.length === 0) throw new EnquiryNotFoundError();
}

export async function saveDraft(id: string, kind: DraftKind, subject: string, body: string, actor: string): Promise<void> {
  if (!isEnquiryId(id)) throw new EnquiryNotFoundError();
  try {
    await query(
      `INSERT INTO drafts (enquiry_id, kind, subject, body, updated_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (enquiry_id, kind)
       DO UPDATE SET subject = EXCLUDED.subject, body = EXCLUDED.body, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [id, kind, subject, body, actor],
    );
  } catch (error) {
    if (pgErrorCode(error) === "23503") throw new EnquiryNotFoundError();
    throw error;
  }
}

export async function deleteDraft(id: string, kind: DraftKind): Promise<void> {
  if (!isEnquiryId(id)) throw new EnquiryNotFoundError();
  await query(`DELETE FROM drafts WHERE enquiry_id = $1 AND kind = $2`, [id, kind]);
}

/**
 * Removes an enquiry and everything attached to it: for a deletion request, or for spam.
 * Refused while confirmed revenue is recorded against it, because that is a financial record.
 */
export async function deleteEnquiry(id: string): Promise<void> {
  if (!isEnquiryId(id)) throw new EnquiryNotFoundError();
  await query(
    `DELETE FROM revenue_entries
     WHERE enquiry_id = $1 AND voided_at IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM revenue_entries live WHERE live.enquiry_id = $1 AND live.voided_at IS NULL)`,
    [id],
  );
  try {
    const rows = await query<{ id: string }>(`DELETE FROM enquiries WHERE id = $1 RETURNING id::text AS id`, [id]);
    if (rows.length === 0) throw new EnquiryNotFoundError();
  } catch (error) {
    if (pgErrorCode(error) === "23503") throw new HasConfirmedRevenueError();
    throw error;
  }
}

export interface RevenueExportRow extends RevenueEntry {
  enquiryReference: string;
  firmName: string;
}

export async function listRevenueForExport(): Promise<RevenueExportRow[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT v.id::text AS id, ${day("v.received_on")} AS received_on, v.amount_sen, v.kind, v.reference, v.note,
            ${timestamp("v.created_at")} AS created_at, v.created_by, ${timestamp("v.voided_at")} AS voided_at, v.voided_by,
            v.void_reason, e.reference AS enquiry_reference, e.firm_name
     FROM revenue_entries v JOIN enquiries e ON e.id = v.enquiry_id
     ORDER BY v.received_on, v.created_at`,
  );
  return rows.map((row) => ({
    id: text(row.id),
    receivedOn: text(row.received_on),
    amountSen: Number(row.amount_sen),
    kind: text(row.kind) as RevenueKindId,
    reference: text(row.reference),
    note: text(row.note),
    createdAt: text(row.created_at),
    createdBy: text(row.created_by),
    voidedAt: nullableText(row.voided_at),
    voidedBy: text(row.voided_by),
    voidReason: text(row.void_reason),
    enquiryReference: text(row.enquiry_reference),
    firmName: text(row.firm_name),
  }));
}
