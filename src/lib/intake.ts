import "server-only";
import { privacy } from "@/content/privacy";
import { site } from "@/content/site";
import { DatabaseNotConfiguredError, query } from "@/lib/db";
import { createEnquiry } from "@/lib/enquiries";
import { segmentFromTeamSize } from "@/lib/pipeline";
import { hit } from "@/lib/ratelimit";
import { opaqueKey } from "@/lib/secrets";
import { type FieldErrors, describeTools, fieldErrors, publicEnquirySchema, singleLine } from "@/lib/validation";

/**
 * Receiving an enquiry from the public form.
 *
 * The one rule that matters: the caller may tell the person their enquiry was received ONLY when this
 * returns { ok: true }, and that happens only after Postgres has confirmed the row. Every other path
 * returns ok: false with something honest to show them, including a way to reach us by email.
 */

/** A field no person can see. Anything typed into it was typed by a program. */
export const HONEYPOT_FIELD = "company_website";

const PER_ADDRESS_PER_HOUR = 5;
/** A brake for a flood from many addresses. Generous enough that real demand never reaches it. */
const SITE_WIDE_PER_HOUR = 60;
const HOUR = 60 * 60;

export type IntakeResult =
  | { ok: true; reference: string }
  | { ok: false; reason: "invalid"; errors: FieldErrors; message: string }
  | { ok: false; reason: "automated" | "busy" | "unavailable"; message: string };

const emailUs = `Please email ${site.contactEmail} and we will pick it up from there.`;

export async function receiveEnquiry(raw: Record<string, unknown>, context: { address: string }): Promise<IntakeResult> {
  if (typeof raw[HONEYPOT_FIELD] === "string" && raw[HONEYPOT_FIELD].trim() !== "") {
    return { ok: false, reason: "automated", message: `Something about that submission looked automated, so it was not sent. ${emailUs}` };
  }

  const parsed = publicEnquirySchema.safeParse(raw);
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    const count = Object.keys(errors).length;
    return {
      ok: false,
      reason: "invalid",
      errors,
      message: count === 1 ? "One answer needs attention before this can be sent." : `${count} answers need attention before this can be sent.`,
    };
  }
  const input = parsed.data;

  try {
    const [fromAddress, siteWide] = await Promise.all([
      hit(`enquiry-ip:${opaqueKey("enquiry-ip", context.address)}`, HOUR),
      hit("enquiry-all", HOUR),
    ]);
    if (fromAddress > PER_ADDRESS_PER_HOUR || siteWide > SITE_WIDE_PER_HOUR) {
      return { ok: false, reason: "busy", message: `We have received several enquiries from this connection in the last hour, so this one was not sent. ${emailUs}` };
    }

    const created = await createEnquiry({
      name: input.name,
      firmName: input.firmName,
      email: input.email,
      phone: input.phone,
      teamSize: input.teamSize,
      currentTools: describeTools(input.tools, input.toolsOther),
      mainProblem: input.mainProblem,
      timing: input.timing,
      source: "website",
      sourceDetail: typeof raw.sourceDetail === "string" ? singleLine(raw.sourceDetail).slice(0, 200) : "",
      segment: segmentFromTeamSize(input.teamSize),
      consent: { wording: privacy.consentWording, privacyNoticeVersion: privacy.version },
      actor: "website",
    });
    return { ok: true, reference: created.reference };
  } catch (error) {
    if (!(error instanceof DatabaseNotConfiguredError)) console.error("[intake] could not save an enquiry:", error);
    else console.error("[intake] no database is configured, so enquiries cannot be saved.");
    return { ok: false, reason: "unavailable", message: `We could not save your enquiry, so nothing has been sent. Please try again in a moment. If it keeps happening, ${emailUs.charAt(0).toLowerCase()}${emailUs.slice(1)}` };
  }
}

/** True when an enquiry with this reference was saved within the last day: what the confirmation page checks. */
export async function wasRecentlyReceived(reference: string): Promise<boolean> {
  if (!/^LG-[2-9A-HJ-NP-Z]{6}$/.test(reference)) return false;
  const rows = await query<{ found: number }>(
    `SELECT 1 AS found FROM enquiries WHERE reference = $1 AND created_at > now() - interval '1 day' LIMIT 1`,
    [reference],
  );
  return rows.length > 0;
}
