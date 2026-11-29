import { test } from "node:test";
import assert from "node:assert/strict";
import { formatRM, settingsForWeek, shareOf } from "./money.ts";
import { isoWeekNumber, addDays, currentMonday, klMinutes, klToday, mondayOf, parseMonday, weekDates } from "./dates.ts";
import { buildWeek, countStates, type BlockRow } from "./blocks.ts";
import { assignRanks, nudge, ordinal, rankStandings } from "./standings.ts";
import { feePace, overdueItems, planCoverage, triage, weekFees, type DueItem } from "./fees.ts";
import { parseDate, parseDelimited, parseDueDates, parseFee, planImport } from "./csv.ts";


test("settings: effective dating", () => {
  const rows = [{ effective_from: "2026-11-02" }, { effective_from: "2026-11-30" }];
  assert.equal(settingsForWeek(rows, "2026-11-23")?.effective_from, "2026-11-02");
  assert.equal(settingsForWeek(rows, "2026-11-30")?.effective_from, "2026-11-30");
  assert.equal(settingsForWeek(rows, "2026-10-26"), null);
});

test("dates: Kuala Lumpur day and week boundaries", () => {
  // 16:30 UTC on Sunday is 00:30 Monday in Kuala Lumpur.
  const t = new Date("2026-11-29T16:30:00Z");
  assert.equal(klToday(t), "2026-11-30");
  assert.equal(klMinutes(t), 30);
  assert.equal(currentMonday(t), "2026-11-30");
  assert.equal(currentMonday(new Date("2026-11-29T15:30:00Z")), "2026-11-23");
  assert.equal(mondayOf("2026-12-05"), "2026-11-30");
  assert.deepEqual(weekDates("2026-11-30").at(-1), "2026-12-04");
  assert.equal(parseMonday("2026-12-01"), null);
  assert.equal(parseMonday("2026-13-40"), null);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(isoWeekNumber("2026-11-30"), 49);
  assert.equal(isoWeekNumber("2026-12-28"), 53);
  assert.equal(isoWeekNumber("2027-01-04"), 1);
  assert.equal(isoWeekNumber("2025-12-29"), 1);
});

test("blocks: states, due and counts", () => {
  const row = (date: string, slot: "AM" | "PM", over: Partial<BlockRow>): BlockRow => ({
    id: date + slot, lawyer_id: "l", block_date: date, slot, week_start: "2026-11-30",
    planned_matter: "M1", confirmed_matter: null, confirmed_at: null, is_late: false, ...over,
  });
  const rows = [
    row("2026-11-30", "AM", { confirmed_matter: "M1", confirmed_at: "x" }),
    row("2026-11-30", "PM", { confirmed_matter: "M1", confirmed_at: "x", is_late: true }),
    row("2026-12-02", "AM", {}),
    row("2026-12-02", "PM", {}),
  ];
  // Wednesday 2 Dec, 13:00
  const cells = buildWeek("2026-11-30", rows, "2026-12-02", 13 * 60);
  assert.deepEqual(cells.map((c) => c.state), [
    "confirmed", "late", "missed", "missed", "planned", "planned", "empty", "empty", "empty", "empty",
  ]);
  assert.deepEqual(cells.map((c) => c.due), [false, false, true, true, true, false, false, false, false, false]);
  assert.deepEqual(countStates(cells), { confirmed: 2, late: 1, missed: 2 });
  assert.equal(cells[4].planEditable, true);
  assert.equal(cells[2].planEditable, false);
});

test("standings: ties share a place and the next place is skipped", () => {
  const row = (name: string, on_time: number, streak_weeks = 0) => ({ lawyer_id: name, display_name: name, on_time, streak_weeks });
  const ranked = rankStandings([row("Ferhat", 1), row("Sadya", 3), row("Chyi", 4, 2), row("Kimberley", 5, 1), row("Frantasia", 4)]);
  assert.deepEqual(ranked.map((r) => [r.display_name, r.rank]), [
    ["Kimberley", 1], ["Chyi", 2], ["Frantasia", 2], ["Sadya", 4], ["Ferhat", 5],
  ]);
  // Everyone level at the start of the week: all first, listed by name.
  assert.deepEqual(rankStandings([row("B", 0), row("A", 0)]).map((r) => [r.display_name, r.rank]), [["A", 1], ["B", 1]]);
  assert.deepEqual(assignRanks([9, 9, 7, 7, 7, 2], (n) => n).map((r) => r.rank), [1, 1, 3, 3, 3, 6]);
});

test("standings: ordinals and the nudge line", () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 112].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "112th"]);
  const row = (name: string, on_time: number) => ({ lawyer_id: name, display_name: name, on_time, streak_weeks: 0 });
  const board = rankStandings([row("Kimberley", 5), row("Chyi", 4), row("Frantasia", 4), row("Sadya", 3), row("Ferhat", 1)]);
  assert.equal(nudge(board, "Sadya", "live"), "1 block from 2nd place.");
  assert.equal(nudge(board, "Ferhat", "live"), "2 blocks from 4th place.");
  assert.equal(nudge(board, "Chyi", "live"), "1 block from 1st place.");
  assert.equal(nudge(board, "Kimberley", "live"), "You are out in front. Keep it going.");
  assert.equal(nudge(board, "Sadya", "final"), "You finished 4th.");
  assert.equal(nudge(board, "Kimberley", "final"), "You finished first.");
  const level = rankStandings([row("A", 0), row("B", 0)]);
  assert.match(nudge(level, "A", "live")!, /^Everyone is level/);
  const shared = rankStandings([row("A", 6), row("B", 6), row("C", 2)]);
  assert.match(nudge(shared, "A", "live")!, /^Level at the top/);
  assert.equal(nudge(rankStandings([row("A", 10), row("B", 4)]), "A", "live"), "A perfect week. Well played.");
  assert.equal(nudge(board, "Nobody", "live"), null);
});

const item = (matter_no: string, description: string, due: string | null, fee: number, done: string | null = null): DueItem => ({
  id: matter_no + description, matter_id: matter_no, matter_no, title: "", lawyer_id: null, description, due_date: due, fee_amount: fee, completed_on: done, source: "manual",
});

test("fees: a week's earned figure, what is still due, and the gap", () => {
  const sadya = [
    item("KL-20301", "Defence filed", "2026-11-30", 3000, "2026-11-30"),
    item("KL-20301", "Discovery list", "2026-12-03", 2000),
    item("KL-20276", "Mediation", "2026-12-01", 2500, "2026-12-01"),
    item("KL-20276", "Settlement", "2026-12-04", 3000),
    item("KL-20344", "Opinion", "2026-12-03", 4000),
    item("KL-20255", "Demand letter", "2026-11-24", 1500, "2026-11-24"), // last week
  ];
  const w = weekFees(sadya, "2026-11-30", 10000);
  assert.equal(w.earned, 5500);
  assert.equal(w.remaining, 4500);
  assert.equal(w.percent, 55);
  assert.equal(w.reached, false);
  assert.equal(w.dueOpenFees, 9000);
  assert.equal(w.potential, 14500);
  assert.equal(w.gap, 0);
  assert.deepEqual(w.dueOpen.map((i) => i.description), ["Discovery list", "Opinion", "Settlement"]);
  // Last week is its own week.
  assert.equal(weekFees(sadya, "2026-11-23", 10000).earned, 1500);
  // A Saturday completion belongs to the week just ended.
  assert.equal(weekFees([item("A", "x", "2026-12-04", 500, "2026-12-05")], "2026-11-30", 1000).earned, 500);
  // Over target.
  const over = weekFees([item("A", "x", null, 12000, "2026-12-01")], "2026-11-30", 10000);
  assert.equal(over.reached, true);
  assert.equal(over.over, 2000);
  assert.equal(over.percent, 100);
});

test("fees: blocks freed by reaching the target early (day level)", () => {
  const monday = "2026-11-30";
  const today = "2026-12-02";
  // Chyi: 5,000 on Monday and 6,000 on Tuesday reaches 10,000 on Tuesday, leaving Wed to Fri: 6 blocks.
  const chyi = weekFees([item("A", "a", "2026-11-30", 5000, "2026-11-30"), item("B", "b", "2026-12-01", 6000, "2026-12-01")], monday, 10000);
  const reached = feePace(chyi, monday, today).reachedOn!;
  assert.deepEqual([reached.label, reached.freed], ["Tue", 6]);
  // Sadya: 5,500 earned; 2,000 + 4,000 due Thursday takes her over: Thursday, leaving Friday: 2 blocks.
  const sadya = weekFees([
    item("A", "a", "2026-11-30", 3000, "2026-11-30"), item("B", "b", "2026-12-01", 2500, "2026-12-01"),
    item("C", "c", "2026-12-03", 2000), item("D", "d", "2026-12-03", 4000), item("E", "e", "2026-12-04", 3000),
  ], monday, 10000);
  const p = feePace(sadya, monday, today);
  assert.equal(p.reachedOn, null);
  assert.deepEqual([p.projectedOn!.label, p.projectedOn!.freed], ["Thu", 2]);
  // Kimberley (15,000): only Friday's milestone gets her there: nothing left over.
  const kim = weekFees([
    item("A", "a", "2026-12-01", 6000, "2026-12-01"), item("B", "b", "2026-12-02", 5000, "2026-12-02"),
    item("C", "c", "2026-12-03", 3000), item("D", "d", "2026-12-04", 2500),
  ], monday, 15000);
  assert.deepEqual([feePace(kim, monday, today).projectedOn!.label, feePace(kim, monday, today).projectedOn!.freed], ["Fri", 0]);
  // An overdue item can only be done from today, so it cannot finish the week earlier than today.
  const late = weekFees([item("A", "a", "2026-12-01", 10000)], monday, 10000);
  assert.equal(feePace(late, monday, today).projectedOn!.label, "Wed");
  // Not enough due: no finish day, and the gap says how far short.
  const ferhat = weekFees([item("A", "a", "2026-12-01", 1000), item("B", "b", "2026-12-02", 2000), item("C", "c", "2026-12-03", 1500)], monday, 10000);
  assert.equal(feePace(ferhat, monday, today).projectedOn, null);
  assert.equal(ferhat.gap, 5500);
  assert.deepEqual(overdueItems(ferhat.dueOpen, today).map((i) => i.description), ["a"]);
});

test("fees: which due milestones the plan gives a block to", () => {
  const due = [item("KL-20301", "Discovery", "2026-12-03", 2000), item("KL-20344", "Opinion", "2026-12-03", 4000)];
  const c = planCoverage(due, ["kl-20301", "KL-20276", ""]);
  assert.deepEqual(c.covered.map((i) => i.matter_no), ["KL-20301"]);
  assert.deepEqual(c.uncovered.map((i) => i.matter_no), ["KL-20344"]);
  assert.equal(c.uncoveredFees, 4000);
});

test("import: dates, fees and delimiters from a Core Matter export", () => {
  assert.equal(parseDate("2026-12-03"), "2026-12-03");
  assert.equal(parseDate("3/12/2026"), "2026-12-03"); // day first
  assert.equal(parseDate("03-12-26"), "2026-12-03");
  assert.equal(parseDate("3 Dec 2026"), "2026-12-03");
  assert.equal(parseDate("3-Dec-26"), "2026-12-03");
  assert.equal(parseDate("31/02/2026"), null);
  assert.equal(parseDate("12/13/2026"), null);
  assert.equal(parseDate("soon"), null);
  assert.equal(parseFee("RM 1,500.00"), 1500);
  assert.equal(parseFee(""), null);
  assert.equal(parseFee("1500"), 1500);
  assert.equal(parseFee("abc"), undefined);
  assert.deepEqual(parseDelimited('a\tb\n"x, y"\t"say ""hi"""\n'), [["a", "b"], ["x, y", 'say "hi"']]);
  assert.deepEqual(parseDelimited("a;b\n1;2"), [["a", "b"], ["1", "2"]]);
});

test("import: reads rows by header name and says what it cannot read", () => {
  const text = [
    "File No\tTitle\tClient\tFee Earner\tDeadline\tDue Date\tFee",
    "KL-100\tTan v Lim\tTan\tSadya\tDefence filed\t3/12/2026\tRM 3,000",
    "KL-100\tTan v Lim\tTan\tSadya\tDiscovery\t10/12/2026\t",
    "\t\t\t\tNo matter\t3/12/2026\t",
    "KL-101\t\t\t\tBad date\tsoon\t",
  ].join("\n");
  const parsed = parseDueDates(text);
  assert.equal(parsed.headerError, null);
  assert.equal(parsed.rows.length, 4);
  assert.deepEqual(
    [parsed.rows[0].matter_no, parsed.rows[0].description, parsed.rows[0].due_date, parsed.rows[0].fee, parsed.rows[0].lawyer],
    ["KL-100", "Defence filed", "2026-12-03", 3000, "Sadya"],
  );
  assert.equal(parsed.rows[1].fee, null);
  assert.deepEqual(parsed.rows[2].errors, ["No matter number"]);
  assert.match(parsed.rows[3].errors[0], /not day\/month\/year/);
  const missing = parseDueDates("File No\tTitle\nKL-1\tx");
  assert.match(missing.headerError!, /Missing columns: due date, description/);
  assert.match(parseDueDates("only a header").headerError!, /header row and at least one data row/);
});

test("import: a plan that is safe to run twice", () => {
  const parsed = parseDueDates(
    [
      "Matter\tFee Earner\tTitle\tDescription\tDue Date\tFee",
      "KL-100\tsadya\tTan v Lim\tDefence filed\t3/12/2026\t3000",
      "kl-100\t\t\tDiscovery\t10/12/2026\t",
      "KL-200\tNobody\tNew file\tOpinion\t4/12/2026\t1000",
      "KL-200\tNobody\tNew file\tOpinion\t4/12/2026\t1000",
      "KL-300\t\t\tBad\tsoon\t",
    ].join("\n"),
  );
  const matters = [{ id: "m1", matter_no: "KL-100" }];
  const existing = [{ matter_id: "m1", description: "Defence filed", due_date: "2026-12-03" }];
  const lawyers = [{ id: "u1", display_name: "Sadya" }];
  const plan = planImport(parsed.rows, matters, existing, lawyers);
  assert.equal(plan.duplicates, 2); // Defence filed already there; the second Opinion row repeats the first
  assert.deepEqual(plan.newMilestones.map((m) => m.description), ["Discovery", "Opinion"]);
  assert.deepEqual(plan.newMatters, [{ matter_no: "KL-200", title: "New file", client: null, lawyer_id: null }]);
  assert.deepEqual(plan.unknownLawyers, ["Nobody"]);
  assert.equal(plan.invalid.length, 1);
  assert.equal(plan.existingMatters, 1);
  // A new matter named with a known lawyer is assigned to them.
  const assigned = planImport(parseDueDates("Matter\tLawyer\tDescription\tDue Date\nKL-9\tSADYA\tx\t2026-12-03").rows, [], [], lawyers);
  assert.equal(assigned.newMatters[0].lawyer_id, "u1");
});

test("money: formatting, effective dating and share", () => {
  assert.equal(formatRM(7500), "RM\u00a07,500.00");
  assert.equal(shareOf(8000, 5000, 20), 600);
  assert.equal(shareOf(3000, 5000, 20), 0); // below cost: no share
  assert.equal(shareOf(8000, 5000, null), null);
});

test("triage: fees, no-fee deadlines to decide, and fees with no deadline", () => {
  const mon = "2026-11-30";
  const today = "2026-12-02";
  const items = [
    item("A", "fee due", "2026-12-03", 2000),
    item("B", "no fee", "2026-12-03", 0),
    item("C", "no fee, chosen", "2026-12-04", 0),
    item("D", "no fee, handed on", "2026-12-04", 0),
    item("E", "money, no date", null, 1500),
    item("F", "money, no date, bigger", null, 3000),
    item("G", "next week", "2026-12-08", 0),
    item("H", "overdue no fee", "2026-12-01", 0),
  ];
  items[2].decision = "do";
  items[3].decision = "delegate";
  const t = triage(items, mon, today);
  assert.deepEqual(t.earns.map((i) => i.matter_no), ["A", "C"]);
  assert.deepEqual(t.decide.map((i) => i.matter_no), ["H", "B"]);
  assert.deepEqual(t.pullForward.map((i) => i.matter_no), ["F", "E"]);
  assert.equal(t.pullForwardFees, 4500);
  // A delegated item is off the lawyer's lists everywhere.
  assert.ok(!overdueItems(items, today).some((i) => i.matter_no === "D"));
  assert.ok(!weekFees(items, mon, 10000).dueOpen.some((i) => i.matter_no === "D"));
});
