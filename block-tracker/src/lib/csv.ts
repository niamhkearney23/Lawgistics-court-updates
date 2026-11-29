import { normaliseMatterNo, type Matter, type Milestone } from "./fees.ts";
import { isIsoDate } from "./dates.ts";

/** Splits pasted spreadsheet text. The delimiter (tab, comma or semicolon) is detected from the first line. */
export function parseDelimited(text: string): string[][] {
  const input = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const first = input.split("\n", 1)[0] ?? "";
  const count = (c: string) => first.split(c).length - 1;
  const delimiter = ["\t", ",", ";"].reduce((best, c) => (count(c) > count(best) ? c : best), "\t");

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Header names Core Matter or a spreadsheet might use for each field. */
const ALIASES = {
  matter: ["matter", "matter no", "matter number", "matter ref", "file", "file no", "file number", "file ref", "ref", "imanage", "imanage no"],
  title: ["title", "matter title", "matter name", "file name", "case name", "case title", "name"],
  client: ["client", "client name"],
  lawyer: ["lawyer", "fee earner", "responsible lawyer", "handler", "solicitor", "partner", "assigned to", "owner"],
  due: ["due date", "due", "date", "deadline date", "target date"],
  description: ["description", "event", "task", "milestone", "stage", "action", "particulars", "details", "due item", "deadline"],
  fee: ["fee", "amount", "fee amount", "milestone fee", "stage fee", "value"],
} as const;

type Field = keyof typeof ALIASES;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Reads ISO dates and day/month/year (Malaysian order), with numeric or named months. Returns null if not a real date. */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let y: number, m: number, d: number;
  let hit: RegExpMatchArray | null;
  if ((hit = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  else if ((hit = s.match(/^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{2}|\d{4})$/))) {
    [d, m, y] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
    if (y < 100) y += 2000;
  } else if ((hit = s.match(/^(\d{1,2})[\s\-/]([A-Za-z]{3,9})[\s\-/,]*(\d{2}|\d{4})$/))) {
    d = Number(hit[1]);
    m = MONTHS.indexOf(hit[2].slice(0, 3).toLowerCase()) + 1;
    y = Number(hit[3]);
    if (y < 100) y += 2000;
    if (m === 0) return null;
  } else return null;
  const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

/** "RM 1,500.00" becomes 1500. Blank is no fee. Returns undefined when it is not a number. */
export function parseFee(raw: string): number | null | undefined {
  const s = raw.replace(/rm/i, "").replace(/[,\s]/g, "");
  if (s === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return undefined;
  return Number(s);
}

export type ImportRow = {
  line: number;
  matter_no: string;
  title: string;
  client: string;
  lawyer: string;
  due_date: string | null;
  description: string;
  fee: number | null;
  errors: string[];
};

export type ParsedImport = { rows: ImportRow[]; headerError: string | null; columns: Partial<Record<Field, string>> };

/** Reads a Core Matter export (or any sheet with similar headers) into rows, flagging what cannot be read. */
export function parseDueDates(text: string): ParsedImport {
  const table = parseDelimited(text);
  if (table.length < 2) return { rows: [], headerError: "Paste the header row and at least one data row.", columns: {} };

  const header = table[0].map(norm);
  const index = {} as Record<Field, number>;
  const columns: Partial<Record<Field, string>> = {};
  const used = new Set<number>();
  // Claim the most specific fields first so "due date" is not taken as "date" for something else.
  for (const field of ["matter", "due", "fee", "lawyer", "client", "title", "description"] as Field[]) {
    const found = header.findIndex((h, i) => !used.has(i) && (ALIASES[field] as readonly string[]).includes(h));
    index[field] = found;
    if (found >= 0) {
      used.add(found);
      columns[field] = table[0][found];
    }
  }
  const required = ["matter", "due", "description"] as const;
  const missing = required.filter((f) => index[f] < 0);
  if (missing.length) {
    const names: Record<(typeof required)[number], string> = { matter: "matter number", due: "due date", description: "description" };
    return {
      rows: [],
      headerError: `Missing column${missing.length > 1 ? "s" : ""}: ${missing.map((f) => names[f]).join(", ")}. Found: ${table[0].join(", ")}.`,
      columns,
    };
  }

  const cell = (r: string[], f: Field) => (index[f] >= 0 ? (r[index[f]] ?? "").trim() : "");
  const rows: ImportRow[] = table.slice(1).map((r, n) => {
    const errors: string[] = [];
    const matter_no = cell(r, "matter");
    const rawDue = cell(r, "due");
    const due_date = parseDate(rawDue);
    const description = cell(r, "description");
    const feeRaw = cell(r, "fee");
    const fee = parseFee(feeRaw);
    if (!matter_no) errors.push("No matter number");
    if (matter_no.length > 40) errors.push("Matter number is too long");
    if (!rawDue) errors.push("No due date");
    else if (!due_date) errors.push(`Date "${rawDue}" is not day/month/year or yyyy-mm-dd`);
    if (!description) errors.push("No description");
    if (description.length > 200) errors.push("Description is too long");
    if (fee === undefined) errors.push(`Fee "${feeRaw}" is not an amount`);
    return {
      line: n + 2,
      matter_no,
      title: cell(r, "title"),
      client: cell(r, "client"),
      lawyer: cell(r, "lawyer"),
      due_date,
      description,
      fee: fee === undefined ? null : fee,
      errors,
    };
  });
  return { rows, headerError: null, columns };
}

export type ImportPlan = {
  newMatters: { matter_no: string; title: string; client: string | null; lawyer_id: string | null }[];
  newMilestones: { matter_no: string; description: string; due_date: string; fee_amount: number }[];
  /** Rows already in the app: same matter, date and description. */
  duplicates: number;
  invalid: ImportRow[];
  /** Lawyer names in the file that match no account. The matter is created unassigned. */
  unknownLawyers: string[];
  /** Existing matters the file would add milestones to. */
  existingMatters: number;
};

/**
 * What an import would do, without doing it. Unknown matter numbers become new
 * matters (assigned by lawyer name when it matches); known ones just gain milestones.
 * Rows already present are skipped, so importing the same export twice is safe.
 */
export function planImport(
  rows: ImportRow[],
  matters: Pick<Matter, "id" | "matter_no">[],
  existing: (Pick<Milestone, "matter_id" | "description" | "due_date">)[],
  lawyers: { id: string; display_name: string }[],
): ImportPlan {
  const matterByNo = new Map(matters.map((m) => [normaliseMatterNo(m.matter_no), m]));
  const lawyerByName = new Map(lawyers.map((l) => [l.display_name.trim().toLowerCase(), l.id]));
  const seen = new Set(existing.map((e) => `${e.matter_id}|${e.due_date ?? ""}|${e.description.trim().toLowerCase()}`));

  const plan: ImportPlan = { newMatters: [], newMilestones: [], duplicates: 0, invalid: [], unknownLawyers: [], existingMatters: 0 };
  const created = new Map<string, number>();
  const touchedExisting = new Set<string>();
  const unknown = new Set<string>();

  for (const r of rows) {
    if (r.errors.length) {
      plan.invalid.push(r);
      continue;
    }
    const key = normaliseMatterNo(r.matter_no);
    const known = matterByNo.get(key);
    if (known) {
      touchedExisting.add(key);
      const sig = `${known.id}|${r.due_date}|${r.description.trim().toLowerCase()}`;
      if (seen.has(sig)) {
        plan.duplicates += 1;
        continue;
      }
      seen.add(sig);
    } else {
      if (!created.has(key)) {
        let lawyer_id: string | null = null;
        if (r.lawyer) {
          lawyer_id = lawyerByName.get(r.lawyer.trim().toLowerCase()) ?? null;
          if (!lawyer_id) unknown.add(r.lawyer);
        }
        created.set(key, plan.newMatters.length);
        plan.newMatters.push({ matter_no: r.matter_no.trim(), title: r.title, client: r.client || null, lawyer_id });
      }
      const sig = `new:${key}|${r.due_date}|${r.description.trim().toLowerCase()}`;
      if (seen.has(sig)) {
        plan.duplicates += 1;
        continue;
      }
      seen.add(sig);
    }
    plan.newMilestones.push({ matter_no: r.matter_no.trim(), description: r.description, due_date: r.due_date!, fee_amount: r.fee ?? 0 });
  }
  plan.unknownLawyers = [...unknown];
  plan.existingMatters = touchedExisting.size;
  return plan;
}
