"use server";

import { redirect } from "next/navigation";
import { site } from "@/content/site";
import { clientAddress } from "@/lib/auth/session";
import { type IntakeResult, receiveEnquiry } from "@/lib/intake";
import { notifyNewEnquiry } from "@/lib/notify";
import { type FieldErrors, formToObject } from "@/lib/validation";

/**
 * The public enquiry form's one action.
 *
 * The rule it keeps: the visitor is sent to the confirmation page ONLY after receiveEnquiry() has returned
 * { ok: true }, which happens only once Postgres has confirmed the row. Every other outcome returns a state
 * that puts them back on the form, with what they typed and an honest account of what happened.
 */

/** What the person typed, echoed back so a rejected form re-renders filled in. The hidden field is never echoed. */
export interface EnquiryFormValues {
  name: string;
  firmName: string;
  email: string;
  phone: string;
  teamSize: string;
  tools: string[];
  toolsOther: string;
  mainProblem: string;
  timing: string;
  /** "yes" when the consent box was ticked, otherwise empty. */
  consent: string;
}

export interface EnquiryFormState {
  /**
   * "idle" until the form has been sent. There is no success value: success is the redirect.
   * "unconfirmed" is never returned from here. The form sets it in the browser when a submission got no
   * answer at all (a dropped connection), which is the one case where nobody can say whether it arrived.
   */
  status: "idle" | "invalid" | "automated" | "busy" | "unavailable" | "unconfirmed";
  message: string;
  errors: FieldErrors;
  values: EnquiryFormValues;
  /** How many times the form has come back. The form keys its fields on this so the echoed answers are applied. */
  attempt: number;
}

function typedValues(raw: Record<string, unknown>): EnquiryFormValues {
  const text = (key: string): string => {
    const value = raw[key];
    return typeof value === "string" ? value : "";
  };
  return {
    name: text("name"),
    firmName: text("firmName"),
    email: text("email"),
    phone: text("phone"),
    teamSize: text("teamSize"),
    tools: Array.isArray(raw.tools) ? raw.tools.filter((value): value is string => typeof value === "string") : [],
    toolsOther: text("toolsOther"),
    mainProblem: text("mainProblem"),
    timing: text("timing"),
    consent: raw.consent === "yes" ? "yes" : "",
  };
}

export async function submitEnquiry(previous: EnquiryFormState, formData: FormData): Promise<EnquiryFormState> {
  const raw = formToObject(formData, ["tools"]);

  let result: IntakeResult;
  try {
    result = await receiveEnquiry(raw, { address: await clientAddress() });
  } catch (error) {
    // receiveEnquiry handles its own database failures. Anything that still escapes did so before a row
    // was written, so "nothing has been sent" is true, and the person keeps their answers.
    console.error("[discuss] the enquiry could not be handed to intake:", error);
    result = {
      ok: false,
      reason: "unavailable",
      message: `We could not save your enquiry, so nothing has been sent. Please try again in a moment. If it keeps happening, please email ${site.contactEmail} and we will pick it up from there.`,
    };
  }

  if (result.ok) {
    // The enquiry is saved. The optional ping must never stand between the person and their confirmation.
    try {
      await notifyNewEnquiry(result.reference);
    } catch (error) {
      console.error("[discuss] new-enquiry ping failed:", error);
    }
    redirect(`/discuss/received?ref=${encodeURIComponent(result.reference)}`);
  }

  const attempts = typeof previous?.attempt === "number" && Number.isSafeInteger(previous.attempt) ? previous.attempt : 0;
  return {
    status: result.reason,
    message: result.message,
    errors: result.reason === "invalid" ? result.errors : {},
    values: typedValues(raw),
    attempt: attempts + 1,
  };
}
