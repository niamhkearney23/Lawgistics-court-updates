import { afterwards, deliverables, feeStatement, outOfScope, pilot, responsibilities, timeline, timelineNote } from "@/content/pilot";
import { site, standingDisclaimer } from "@/content/site";
import { followUpTemplate, proposalTemplate } from "@/content/templates";
import { formatCalendarDay, todayInMalaysia } from "@/lib/format";
import { formatRinggit } from "@/lib/money";
import type { DraftKind } from "@/lib/pipeline";

/**
 * Turns a template and an enquiry into a first draft for a person to edit.
 *
 * The draft is only ever text on a screen: nothing here sends anything. Values typed by the enquirer are
 * inserted once and never re-read as template syntax, so braces in their message cannot pull in other fields.
 */

export interface DraftSource {
  reference: string;
  name: string;
  firmName: string;
  currentTools: string;
  mainProblem: string;
  proposalFeeSen: number | null;
  proposalMonthlySen: number | null;
}

const bullets = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join("\n");

function excerpt(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 40))} ...`;
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (whole, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`Template uses {{${key}}} but no value was supplied for it.`);
    return value;
  });
}

export function buildDraft(kind: DraftKind, enquiry: DraftSource, senderName: string, today: string = todayInMalaysia()) {
  const common: Record<string, string> = {
    reference: enquiry.reference,
    name: enquiry.name,
    firmName: enquiry.firmName,
    senderName,
    contactEmail: site.contactEmail,
    firstCallLength: site.firstCallLength,
  };

  if (kind === "follow_up") {
    const values = {
      ...common,
      mainProblem: excerpt(enquiry.mainProblem, 500),
      toolsLine: enquiry.currentTools
        ? `what works and what does not about the tools you mentioned (${excerpt(enquiry.currentTools, 160)}).`
        : "which tools you rely on day to day: email, WhatsApp, a shared drive, any practice system.",
    };
    return { subject: fill(followUpTemplate.subject, values), body: fill(followUpTemplate.body, values) };
  }

  const values = {
    ...common,
    mainProblem: excerpt(enquiry.mainProblem, 700),
    legalEntity: site.legalEntity ?? "[REGISTERED BUSINESS NAME]",
    registrationNumber: site.registrationNumber ?? "[REGISTRATION NUMBER]",
    registeredAddress: site.registeredAddress ?? "[REGISTERED ADDRESS]",
    today: formatCalendarDay(today),
    outcome: `${pilot.outcome.charAt(0).toLowerCase()}${pilot.outcome.slice(1)}`,
    deliverables: deliverables.map((item, index) => `${index + 1}. ${item.title}. ${item.work}\n   You keep: ${item.keep}`).join("\n"),
    timeline: bullets(timeline.map((phase) => `${phase.when}: ${phase.title}. ${phase.detail}`)),
    timelineNote,
    responsibilities: bullets(responsibilities),
    outOfScope: bullets(outOfScope),
    proposalFee: enquiry.proposalFeeSen === null ? "[FEE TO BE CONFIRMED]" : formatRinggit(enquiry.proposalFeeSen),
    proposalMonthly:
      enquiry.proposalMonthlySen === null ? "[MONTHLY FEE, OR DELETE THIS PARAGRAPH]" : `${formatRinggit(enquiry.proposalMonthlySen)} a month`,
    noShare: feeStatement.noShare,
    afterwards: bullets(afterwards.map((route) => `${route.title}: ${route.detail}`)),
    disclaimer: standingDisclaimer,
  };
  return { subject: fill(proposalTemplate.subject, values), body: fill(proposalTemplate.body, values) };
}

/** The [CAPITALISED INSTRUCTIONS] still left in a draft. It should not be used until this is empty. */
export function openItems(text: string): string[] {
  return text.match(/\[[A-Z][A-Z0-9 ,.:;'()/&-]{3,}\]/g) ?? [];
}

/** A mailto: link carrying the draft, for opening in your own email program. Long drafts are better copied. */
export function mailtoLink(to: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
