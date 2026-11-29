/**
 * Money is held as whole sen (1 ringgit = 100 sen) so sums never pick up floating-point error.
 */

const MAX_SEN = 2_000_000_000; // just under the Postgres integer ceiling: RM 20 million

/**
 * Reads an amount typed by a person ("4500", "4,500.50", "RM 4 500") into sen.
 * Returns null for an empty field and undefined for something that is not a valid amount.
 */
export function parseRinggit(input: string): number | null | undefined {
  const trimmed = input.trim();
  if (trimmed === "") return null;
  const cleaned = trimmed.replace(/^rm\s*/i, "").replace(/[,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(cleaned)) return undefined;
  const [whole = "0", fraction = ""] = cleaned.split(".");
  const sen = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(sen) || sen > MAX_SEN) return undefined;
  return sen;
}

/** "RM 4,500.00". Null renders as an en dash so empty cells read as "nothing recorded". */
export function formatRinggit(sen: number | null | undefined): string {
  if (sen === null || sen === undefined) return "–";
  const negative = sen < 0;
  const abs = Math.abs(sen);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = (abs % 100).toString().padStart(2, "0");
  return `${negative ? "-" : ""}RM ${whole}.${fraction}`;
}

/** Plain "4500.00" for spreadsheets and form fields. */
export function senToPlain(sen: number | null | undefined): string {
  if (sen === null || sen === undefined) return "";
  return `${Math.trunc(sen / 100)}.${Math.abs(sen % 100).toString().padStart(2, "0")}`;
}
