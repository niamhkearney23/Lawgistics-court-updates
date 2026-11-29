import { daysBetween, todayInMalaysia } from "@/lib/format";
import { STAGE_IDS, type StageId } from "@/lib/pipeline";
import { actionUrgency } from "@/lib/summary";

/**
 * Small pure helpers for the pipeline screens: reading the filter from the address, matching a search,
 * finding enquiries past the retention period, and wording how pressing a next action is.
 * No database or framework code, so each is tested directly (tests/admin-pipeline.test.ts).
 */

const SEARCH_MAX = 100;

/** A query-string value can arrive once, several times or not at all. The first one is used. */
export function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** The stage named in ?stage=, or null when it is missing or not a real stage. */
export function parseStageFilter(value: string | string[] | undefined): StageId | null {
  const wanted = firstParam(value).trim();
  return (STAGE_IDS as readonly string[]).includes(wanted) ? (wanted as StageId) : null;
}

/** The text in ?q=, trimmed, with runs of white space collapsed, and capped in length. */
export function parseSearch(value: string | string[] | undefined): string {
  return firstParam(value).replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX);
}

export interface Searchable {
  stage: StageId;
  reference: string;
  name: string;
  firmName: string;
  email: string;
}

/** True when the text appears in the firm, person, email or reference, whatever the capitals. */
export function matchesSearch(enquiry: Searchable, search: string): boolean {
  const wanted = search.trim().toLowerCase();
  if (wanted === "") return true;
  return [enquiry.firmName, enquiry.name, enquiry.email, enquiry.reference].some((field) => field.toLowerCase().includes(wanted));
}

export function filterEnquiries<T extends Searchable>(enquiries: readonly T[], filter: { stage: StageId | null; search: string }): T[] {
  return enquiries.filter((enquiry) => (filter.stage === null || enquiry.stage === filter.stage) && matchesSearch(enquiry, filter.search));
}

/**
 * The calendar day `months` months before `day` (both "YYYY-MM-DD").
 * A day that does not exist in the earlier month (31 March less one month) becomes that month's last day.
 */
export function monthsBefore(day: string, months: number): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  const index = year * 12 + (month - 1) - months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = index - targetYear * 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const pad = (value: number, width: number) => String(value).padStart(width, "0");
  return `${pad(targetYear, 4)}-${pad(targetMonth + 1, 2)}-${pad(Math.min(date, lastDay), 2)}`;
}

/**
 * Enquiries that went nowhere (still "new", or closed) and were created more than `months` months ago.
 * The privacy notice promises to delete these, so the pipeline lists them until someone does.
 */
export function pastRetention<T extends { stage: StageId; createdAt: string }>(enquiries: readonly T[], today: string, months: number): T[] {
  const cutoff = monthsBefore(today, months);
  return enquiries.filter((enquiry) => {
    if (enquiry.stage !== "new" && enquiry.stage !== "closed") return false;
    const created = new Date(enquiry.createdAt);
    if (Number.isNaN(created.getTime())) return false;
    return todayInMalaysia(created) < cutoff;
  });
}

const days = (count: number) => `${count} ${count === 1 ? "day" : "days"}`;

/**
 * How pressing the next action is, in words: "Overdue by 3 days", "Due today", "No next action".
 * Empty for an enquiry that is completed or closed, where no next action is expected.
 */
export function urgencyText(enquiry: { stage: StageId; nextActionOn: string | null }, today: string): string {
  const urgency = actionUrgency(enquiry, today);
  if (urgency === "done") return "";
  if (urgency === "none" || enquiry.nextActionOn === null) return "No next action";
  const gap = daysBetween(today, enquiry.nextActionOn);
  if (urgency === "overdue") return `Overdue by ${days(-gap)}`;
  if (urgency === "today") return "Due today";
  return gap === 1 ? "Due tomorrow" : `Due in ${days(gap)}`;
}

/** A mailto: link for an address typed by an enquirer. The address is encoded, never trusted as a link. */
export function mailLink(email: string): string {
  return `mailto:${encodeURIComponent(email.trim())}`;
}

/**
 * A tel: link for a phone number typed by an enquirer: digits only, with a leading + kept for the country
 * code. Returns null when there are too few digits to be a number, so no link is shown.
 */
export function telLink(phone: string): string | null {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 6 || digits.length > 20) return null;
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits}`;
}
