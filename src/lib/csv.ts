/**
 * CSV for spreadsheets. Enquiry text is written by strangers, so every cell is treated as hostile:
 * a cell that a spreadsheet would run as a formula is prefixed with an apostrophe.
 */

const BYTE_ORDER_MARK = String.fromCharCode(0xfeff);
const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "number" ? String(value) : value;
  if (typeof value !== "number" && FORMULA_TRIGGER.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  const lines = [header.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))];
  // A byte-order mark makes Excel read the file as UTF-8; CRLF is what the CSV convention expects.
  return `${BYTE_ORDER_MARK}${lines.join("\r\n")}\r\n`;
}
