import { z } from "zod";
import { parseRinggit } from "@/lib/money";
import {
  REVENUE_KIND_IDS,
  SEGMENT_IDS,
  SOURCE_IDS,
  STAGE_IDS,
  TEAM_SIZE_IDS,
  TIMING_IDS,
  TOOL_IDS,
  TOOL_OPTIONS,
} from "@/lib/pipeline";

/**
 * Every value that arrives from a form is checked here before it reaches the database.
 * The same rules back the public enquiry form and the internal pipeline.
 */

export const LIMITS = {
  name: 120,
  firmName: 160,
  email: 254,
  phone: 30,
  toolsOther: 300,
  mainProblem: 2000,
  note: 5000,
  shortText: 300,
  draftSubject: 200,
  draftBody: 40_000,
} as const;

/** Strips control characters and collapses runs of whitespace: for single-line fields. */
export function singleLine(value: string): string {
  return value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
}

/** Keeps line breaks, drops other control characters: for notes and descriptions. */
export function multiLine(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    // Every control character except the line break and the tab.
    .replace(/[^\P{Cc}\n\t]+/gu, "")
    .replace(/[\p{Zl}\p{Zp}]/gu, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

const line = (max: number) => z.string().max(max * 4).transform(singleLine).pipe(z.string().max(max));
const text = (max: number) => z.string().max(max * 4).transform(multiLine).pipe(z.string().max(max));

const email = z
  .string()
  .max(LIMITS.email * 2)
  .transform((value) => singleLine(value).toLowerCase())
  .pipe(z.email("Enter an email address we can reply to, like name@firm.my.").max(LIMITS.email));

const phone = z
  .string()
  .max(LIMITS.phone * 2)
  .transform(singleLine)
  .pipe(
    z.union([
      z.literal(""),
      z
        .string()
        .max(LIMITS.phone)
        .regex(/^\+?[\d\s().-]{6,}$/, "Use digits only, with an optional + for the country code."),
    ]),
  );

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "That date does not exist.");

const optionalDate = z.union([z.literal("").transform(() => null), isoDate]);

/** An amount in ringgit typed by a person; becomes whole sen, or null when left empty. */
const optionalRinggit = z
  .string()
  .max(40)
  .transform((value, ctx) => {
    const sen = parseRinggit(value);
    if (sen === undefined) {
      ctx.addIssue({ code: "custom", message: "Enter an amount in ringgit, like 4500 or 4500.50." });
      return z.NEVER;
    }
    return sen;
  });

const requiredRinggit = optionalRinggit.refine((sen): sen is number => sen !== null && sen > 0, "Enter an amount greater than zero.");

/** The public "Discuss your practice" form. */
export const publicEnquirySchema = z.object({
  name: line(LIMITS.name).pipe(z.string().min(2, "Tell us your name.")),
  firmName: line(LIMITS.firmName).pipe(z.string().min(2, "Tell us your firm's name, or the name you plan to practise under.")),
  email,
  phone,
  teamSize: z.enum(TEAM_SIZE_IDS, "Choose the option closest to your team."),
  tools: z.array(z.enum(TOOL_IDS)).max(TOOL_IDS.length).default([]),
  toolsOther: line(LIMITS.toolsOther).default(""),
  mainProblem: text(LIMITS.mainProblem).pipe(
    z.string().min(20, "A sentence or two is enough, but give us something to prepare with (at least 20 characters)."),
  ),
  timing: z.enum(TIMING_IDS, "Choose when you would want to start."),
  consent: z.literal("yes", "We need your agreement before we can keep your details and reply."),
});

export type PublicEnquiryInput = z.infer<typeof publicEnquirySchema>;

/** Turns the ticked tools and the free-text field into the single line stored with the enquiry. */
export function describeTools(tools: readonly string[], other: string): string {
  const labels: string[] = TOOL_OPTIONS.filter((option) => tools.includes(option.id)).map((option) => option.label);
  if (other) labels.push(other);
  return labels.join("; ");
}

/** An enquiry typed in by staff: a referral, someone met at an event, an existing relationship. */
export const manualEnquirySchema = z.object({
  name: line(LIMITS.name).pipe(z.string().min(2, "Enter the person's name.")),
  firmName: line(LIMITS.firmName).pipe(z.string().min(2, "Enter the firm or proposed practice name.")),
  email,
  phone,
  teamSize: z.enum(TEAM_SIZE_IDS, "Choose a team size."),
  currentTools: line(LIMITS.shortText).default(""),
  mainProblem: text(LIMITS.mainProblem).pipe(z.string().min(3, "Note what they want help with, even briefly.")),
  timing: z.enum(TIMING_IDS, "Choose the expected timing."),
  source: z.enum(SOURCE_IDS, "Choose how this enquiry reached you.").refine((value) => value !== "website", "Choose how this enquiry reached you."),
  sourceDetail: line(LIMITS.shortText).default(""),
});

export type ManualEnquiryInput = z.infer<typeof manualEnquirySchema>;

/** Editing where an enquiry stands. */
export const pipelineDetailsSchema = z.object({
  segment: z.enum(SEGMENT_IDS),
  owner: line(LIMITS.name).default(""),
  nextAction: line(LIMITS.shortText).default(""),
  nextActionOn: optionalDate,
  proposalFee: optionalRinggit,
  proposalMonthly: optionalRinggit,
  proposalSentOn: optionalDate,
});

export type PipelineDetailsInput = z.infer<typeof pipelineDetailsSchema>;

export const stageChangeSchema = z
  .object({
    stage: z.enum(STAGE_IDS),
    closedReason: line(LIMITS.shortText).default(""),
  })
  .refine((value) => value.stage !== "closed" || value.closedReason.length >= 3, {
    path: ["closedReason"],
    message: "Record why this is not proceeding. It is what you learn from.",
  });

export const noteSchema = z.object({
  body: text(LIMITS.note).pipe(z.string().min(1, "Write the note first.")),
});

export const revenueSchema = z.object({
  receivedOn: isoDate,
  amount: requiredRinggit,
  kind: z.enum(REVENUE_KIND_IDS),
  reference: line(LIMITS.shortText).default(""),
  note: line(LIMITS.shortText).default(""),
});

export type RevenueInput = z.infer<typeof revenueSchema>;

export const voidRevenueSchema = z.object({
  reason: line(LIMITS.shortText).pipe(z.string().min(3, "Say why this entry is being voided.")),
});

export const draftSchema = z.object({
  subject: line(LIMITS.draftSubject).default(""),
  body: text(LIMITS.draftBody).default(""),
});

export const signInSchema = z.object({
  email: z.string().max(LIMITS.email * 2).transform((value) => singleLine(value).toLowerCase()),
  password: z.string().min(1).max(400),
});

export const uuidSchema = z.uuid();

export type FieldErrors = Record<string, string>;

/** First message per field, keyed by the field's name: the shape the forms render. */
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

/** Reads a FormData into a plain object, keeping repeated keys (checkbox groups) as arrays. */
export function formToObject(form: FormData, arrayKeys: readonly string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(form.keys())) {
    if (key.startsWith("$")) continue; // React's own bookkeeping fields
    const values = form.getAll(key).filter((value): value is string => typeof value === "string");
    out[key] = arrayKeys.includes(key) ? values : (values[0] ?? "");
  }
  for (const key of arrayKeys) if (!(key in out)) out[key] = [];
  return out;
}
