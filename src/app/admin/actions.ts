"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DUMMY_HASH, verifyPassword } from "@/lib/auth/password";
import { clientAddress, endSession, requestTransport, requireSession, startSession, SIGN_IN_PATH } from "@/lib/auth/session";
import { adminUsersProblem, findAdminUser } from "@/lib/auth/users";
import { buildDraft } from "@/lib/drafts";
import {
  EnquiryNotFoundError,
  HasConfirmedRevenueError,
  StaleEnquiryError,
  addNote,
  addRevenue,
  changeStage,
  createEnquiry,
  deleteDraft,
  deleteEnquiry,
  getEnquiry,
  isEnquiryId,
  saveDraft,
  updatePipelineDetails,
  voidRevenue,
} from "@/lib/enquiries";
import { DRAFT_KINDS, type DraftKind, segmentFromTeamSize } from "@/lib/pipeline";
import { hit, peek } from "@/lib/ratelimit";
import { opaqueKey, sessionSecret } from "@/lib/secrets";
import {
  type FieldErrors,
  draftSchema,
  fieldErrors,
  formToObject,
  manualEnquirySchema,
  noteSchema,
  pipelineDetailsSchema,
  revenueSchema,
  signInSchema,
  stageChangeSchema,
  voidRevenueSchema,
} from "@/lib/validation";

/**
 * Every change made in the pipeline goes through one of these server actions.
 *
 * Each action checks the session for itself (requireSession) before doing anything: an action is reachable
 * by a direct POST, so the page that rendered the form cannot be relied on to have checked.
 */

export interface ActionState {
  ok?: boolean;
  message?: string;
  errors?: FieldErrors;
  /** What the person typed, so a rejected form comes back filled in. */
  values?: Record<string, string>;
}

const SIGN_IN_WINDOW_SECONDS = 15 * 60;
const FAILURES_PER_ADDRESS = 8;
const FAILURES_PER_EMAIL = 20;

function typedValues(form: FormData, skip: readonly string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && !key.startsWith("$") && !skip.includes(key)) out[key] = value;
  }
  return out;
}

function problem(error: unknown): ActionState {
  if (error instanceof StaleEnquiryError || error instanceof EnquiryNotFoundError || error instanceof HasConfirmedRevenueError) {
    return { ok: false, message: error.message };
  }
  console.error("[admin] action failed:", error);
  return { ok: false, message: "That did not save. Nothing was changed. Try again, and if it keeps happening check the database is reachable." };
}

function enquiryPath(id: string): string {
  return `/admin/enquiries/${id}`;
}

export async function signIn(_previous: ActionState, form: FormData): Promise<ActionState> {
  const values = typedValues(form, ["password"]);
  const configuration = adminUsersProblem() ?? (sessionSecret() ? null : "SESSION_SECRET is not set (or is shorter than 32 characters).");
  if (configuration) {
    return { ok: false, values, message: "Sign-in is not set up yet. See docs/HANDOVER.md, section “First-time setup”." };
  }
  if ((await requestTransport()) === "insecure") {
    return { ok: false, values, message: "Sign-in only works over HTTPS." };
  }
  const parsed = signInSchema.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, values, message: "Enter your email and password." };

  // Only failed attempts are counted, so signing in correctly never uses up the allowance. A single address
  // gets few tries; an account gets more, so that guessing from many addresses is still capped.
  let addressBucket: string;
  let emailBucket: string;
  try {
    addressBucket = `signin-ip:${opaqueKey("signin-ip", await clientAddress())}`;
    emailBucket = `signin-email:${opaqueKey("signin-email", parsed.data.email)}`;
    const [fromAddress, forEmail] = await Promise.all([peek(addressBucket, SIGN_IN_WINDOW_SECONDS), peek(emailBucket, SIGN_IN_WINDOW_SECONDS)]);
    if (fromAddress >= FAILURES_PER_ADDRESS || forEmail >= FAILURES_PER_EMAIL) {
      return { ok: false, values, message: "Too many attempts. Wait 15 minutes and try again." };
    }
  } catch (error) {
    console.error("[admin] sign-in rate limit unavailable:", error);
    return { ok: false, values, message: "Sign-in is unavailable because the database cannot be reached. Try again shortly." };
  }

  const user = findAdminUser(parsed.data.email);
  const valid = await verifyPassword(parsed.data.password, user?.hash ?? DUMMY_HASH);
  if (!user || !valid) {
    await Promise.all([hit(addressBucket, SIGN_IN_WINDOW_SECONDS), hit(emailBucket, SIGN_IN_WINDOW_SECONDS)]).catch(() => undefined);
    return { ok: false, values, message: "That email and password do not match." };
  }

  await startSession(user);
  redirect("/admin");
}

export async function signOut(): Promise<void> {
  await endSession();
  redirect(SIGN_IN_PATH);
}

export async function addManualEnquiry(_previous: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireSession();
  const values = typedValues(form);
  const parsed = manualEnquirySchema.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, values, errors: fieldErrors(parsed.error), message: "Some details need attention." };
  let created: { id: string };
  try {
    created = await createEnquiry({
      name: parsed.data.name,
      firmName: parsed.data.firmName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      teamSize: parsed.data.teamSize,
      currentTools: parsed.data.currentTools,
      mainProblem: parsed.data.mainProblem,
      timing: parsed.data.timing,
      source: parsed.data.source,
      sourceDetail: parsed.data.sourceDetail,
      segment: segmentFromTeamSize(parsed.data.teamSize),
      consent: null,
      actor: session.email,
    });
  } catch (error) {
    return { ...problem(error), values };
  }
  revalidatePath("/admin");
  redirect(enquiryPath(created.id));
}

/** Reads the enquiry id and the version the form was rendered with. */
function target(form: FormData): { id: string; version: number } | null {
  const id = form.get("id");
  const version = Number(form.get("version"));
  if (typeof id !== "string" || !isEnquiryId(id) || !Number.isInteger(version) || version < 1) return null;
  return { id, version };
}

const MISSING_TARGET: ActionState = { ok: false, message: "That form was incomplete. Reload the page and try again." };

export async function saveDetails(_previous: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireSession();
  const where = target(form);
  if (!where) return MISSING_TARGET;
  const values = typedValues(form);
  const parsed = pipelineDetailsSchema.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, values, errors: fieldErrors(parsed.error), message: "Some details need attention." };
  try {
    await updatePipelineDetails(
      where.id,
      where.version,
      {
        segment: parsed.data.segment,
        owner: parsed.data.owner,
        nextAction: parsed.data.nextAction,
        nextActionOn: parsed.data.nextActionOn,
        proposalFeeSen: parsed.data.proposalFee,
        proposalMonthlySen: parsed.data.proposalMonthly,
        proposalSentOn: parsed.data.proposalSentOn,
      },
      session.email,
    );
  } catch (error) {
    return { ...problem(error), values };
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Saved." };
}

export async function moveStage(_previous: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireSession();
  const where = target(form);
  if (!where) return MISSING_TARGET;
  const values = typedValues(form);
  const parsed = stageChangeSchema.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, values, errors: fieldErrors(parsed.error), message: "The stage was not changed." };
  let outcome: Awaited<ReturnType<typeof changeStage>>;
  try {
    outcome = await changeStage(where.id, where.version, parsed.data.stage, {
      actor: session.email,
      closedReason: parsed.data.closedReason,
      correction: form.get("correction") === "yes",
    });
  } catch (error) {
    return { ...problem(error), values };
  }
  if (outcome === "unchanged") return { ok: true, message: "It is already at that stage. Nothing was changed." };
  revalidatePath("/admin", "layout");
  return { ok: true, message: outcome === "reason-updated" ? "Reason updated." : "Stage updated." };
}

export async function writeNote(_previous: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireSession();
  const id = form.get("id");
  if (typeof id !== "string" || !isEnquiryId(id)) return MISSING_TARGET;
  const parsed = noteSchema.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, values: typedValues(form), errors: fieldErrors(parsed.error) };
  try {
    await addNote(id, session.email, parsed.data.body);
  } catch (error) {
    return { ...problem(error), values: typedValues(form) };
  }
  revalidatePath(enquiryPath(id));
  return { ok: true, message: "Note added." };
}

export async function recordRevenue(_previous: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireSession();
  const id = form.get("id");
  if (typeof id !== "string" || !isEnquiryId(id)) return MISSING_TARGET;
  const values = typedValues(form);
  if (form.get("confirmed") !== "yes") {
    return { ok: false, values, errors: { confirmed: "Tick the box to confirm the money has actually arrived." } };
  }
  const parsed = revenueSchema.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, values, errors: fieldErrors(parsed.error), message: "The entry was not recorded." };
  try {
    await addRevenue(id, session.email, {
      receivedOn: parsed.data.receivedOn,
      amountSen: parsed.data.amount,
      kind: parsed.data.kind,
      reference: parsed.data.reference,
      note: parsed.data.note,
    });
  } catch (error) {
    return { ...problem(error), values };
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Confirmed revenue recorded." };
}

export async function voidRevenueEntry(_previous: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireSession();
  const id = form.get("id");
  const revenueId = form.get("revenueId");
  if (typeof id !== "string" || typeof revenueId !== "string" || !isEnquiryId(id) || !isEnquiryId(revenueId)) return MISSING_TARGET;
  const parsed = voidRevenueSchema.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, values: typedValues(form), errors: fieldErrors(parsed.error) };
  try {
    await voidRevenue(id, revenueId, session.email, parsed.data.reason);
  } catch (error) {
    return { ...problem(error), values: typedValues(form) };
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Entry voided." };
}

function draftKind(form: FormData): DraftKind | null {
  const kind = form.get("kind");
  return typeof kind === "string" && (DRAFT_KINDS as readonly string[]).includes(kind) ? (kind as DraftKind) : null;
}

/** Fills a draft from the template and the enquiry's details. It is saved for editing; it is never sent. */
export async function startDraft(_previous: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireSession();
  const id = form.get("id");
  const kind = draftKind(form);
  if (typeof id !== "string" || !isEnquiryId(id) || !kind) return MISSING_TARGET;
  try {
    const enquiry = await getEnquiry(id);
    if (!enquiry) throw new EnquiryNotFoundError();
    const draft = buildDraft(kind, enquiry, session.name);
    await saveDraft(id, kind, draft.subject, draft.body, session.email);
  } catch (error) {
    return problem(error);
  }
  revalidatePath(enquiryPath(id));
  return { ok: true, message: "Draft created from the template. Edit it before you use it." };
}

export async function saveDraftText(_previous: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireSession();
  const id = form.get("id");
  const kind = draftKind(form);
  if (typeof id !== "string" || !isEnquiryId(id) || !kind) return MISSING_TARGET;
  // A long edit must survive a failed save, so every failure hands back exactly what was typed.
  const values = typedValues(form);
  const parsed = draftSchema.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, values, errors: fieldErrors(parsed.error), message: "The draft was not saved." };
  try {
    await saveDraft(id, kind, parsed.data.subject, parsed.data.body, session.email);
  } catch (error) {
    return { ...problem(error), values };
  }
  revalidatePath(enquiryPath(id));
  return { ok: true, message: "Draft saved." };
}

export async function discardDraft(_previous: ActionState, form: FormData): Promise<ActionState> {
  await requireSession();
  const id = form.get("id");
  const kind = draftKind(form);
  if (typeof id !== "string" || !isEnquiryId(id) || !kind) return MISSING_TARGET;
  try {
    await deleteDraft(id, kind);
  } catch (error) {
    return problem(error);
  }
  revalidatePath(enquiryPath(id));
  return { ok: true, message: "Draft discarded." };
}

/** Deleting asks for the reference to be typed, so it cannot happen by a slip of the hand. */
export async function removeEnquiry(_previous: ActionState, form: FormData): Promise<ActionState> {
  await requireSession();
  const id = form.get("id");
  if (typeof id !== "string" || !isEnquiryId(id)) return MISSING_TARGET;
  const typed = String(form.get("confirmReference") ?? "").trim().toUpperCase();
  try {
    const enquiry = await getEnquiry(id);
    if (!enquiry) throw new EnquiryNotFoundError();
    if (typed !== enquiry.reference) {
      return { ok: false, errors: { confirmReference: `Type ${enquiry.reference} exactly to confirm.` } };
    }
    await deleteEnquiry(id);
  } catch (error) {
    return problem(error);
  }
  revalidatePath("/admin", "layout");
  redirect("/admin?deleted=1");
}
