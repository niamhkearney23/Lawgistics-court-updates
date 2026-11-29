import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMoney, formatRM, planProjection, settingsForWeek } from "./money.ts";
import { isoWeekNumber, addDays, currentMonday, klMinutes, klToday, mondayOf, parseMonday, weekDates } from "./dates.ts";
import { buildWeek, countStates, type BlockRow } from "./blocks.ts";
import { assignRanks, nudge, ordinal, rankStandings } from "./standings.ts";
import { finishPoint, targetPace } from "./pace.ts";

const std = { block_value: 1500, weekly_cost: 5000, share_percent: null };
const kim = { block_value: 2000, weekly_cost: 5000, share_percent: null };

test("money: before break-even", () => {
  const m = computeMoney(2, std);
  assert.equal(m.billed, 3000);
  assert.equal(m.breakEvenPercent, 60);
  assert.equal(m.inProfit, false);
  assert.equal(m.remaining, 2000);
  assert.equal(m.share, null);
});

test("money: profit and full-week target", () => {
  const m = computeMoney(4, std);
  assert.equal(m.breakEvenPercent, 100);
  assert.equal(m.inProfit, true);
  assert.equal(m.profit, 1000);
  assert.equal(m.fullWeekTarget, 10000);
  assert.equal(m.targetPercent, 10);
  assert.equal(computeMoney(10, kim).profit, 15000);
  assert.equal(computeMoney(10, kim).targetPercent, 100);
});

test("money: exactly at cost is break-even, not profit", () => {
  const m = computeMoney(5, { block_value: 1000, weekly_cost: 5000, share_percent: 20 });
  assert.equal(m.breakEvenPercent, 100);
  assert.equal(m.inProfit, false);
  assert.equal(m.share, 0);
});

test("money: blocks to break-even", () => {
  // 5000 / 1500 = 3.33, so the fourth block passes break-even.
  assert.equal(computeMoney(0, std).breakEvenBlocks, 4);
  assert.equal(computeMoney(2, std).blocksToBreakEven, 2);
  assert.equal(computeMoney(3, std).blocksToBreakEven, 1);
  assert.equal(computeMoney(4, std).blocksToBreakEven, 0);
  assert.equal(computeMoney(4, std).inProfit, true);
  // 5000 / 2000 = 2.5, so the third block.
  assert.equal(computeMoney(1, kim).blocksToBreakEven, 2);
  // Exactly at cost: break-even reached with zero blocks to go.
  assert.equal(computeMoney(5, { block_value: 1000, weekly_cost: 5000, share_percent: null }).blocksToBreakEven, 0);
  assert.equal(computeMoney(0, { block_value: 0, weekly_cost: 5000, share_percent: null }).blocksToBreakEven, null);
  assert.equal(computeMoney(0, std).fullWeekRevenue, 15000);
});

test("money: share only when set", () => {
  assert.equal(computeMoney(6, { ...std, share_percent: 25 }).share, 1000);
  assert.equal(formatRM(7500), "RM\u00a07,500.00");
});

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

test("plan projection: what a plan is worth if every planned block is confirmed", () => {
  // 3 done, 1 missed, 6 upcoming of which 0 are planned: 3 x 1500 = 4500, 500 short.
  const none = planProjection(3, 0, 6, std);
  assert.equal(none.money.billed, 4500);
  assert.equal(none.reached, false);
  assert.equal(none.blocksToGo, 1);
  assert.equal(none.breakEvenReachable, true);
  assert.equal(none.openValue, 9000);
  // Plan three more: 6 x 1500 = 9000, passes break-even with 4000 contribution.
  const some = planProjection(3, 3, 3, std);
  assert.equal(some.total, 6);
  assert.equal(some.reached, true);
  assert.equal(some.blocksToGo, 0);
  assert.equal(some.money.profit, 4000);
  assert.equal(some.openValue, 4500);
  // Only 3 blocks left in the week and break-even needs 4: out of reach.
  const lost = planProjection(0, 0, 3, std);
  assert.equal(lost.breakEvenReachable, false);
  assert.equal(lost.blocksToGo, 4);
  // Exactly at cost counts as reached.
  assert.equal(planProjection(0, 5, 5, { block_value: 1000, weekly_cost: 5000, share_percent: null }).reached, true);
});

test("pace: how early the target is hit and how many blocks that frees", () => {
  assert.equal(finishPoint([true, true, true, false, true], 4), 5);
  assert.equal(finishPoint([true, true, false], 4), null);
  assert.equal(finishPoint([true], 0), null);
  const row = (date: string, slot: "AM" | "PM", over: Partial<BlockRow>): BlockRow => ({
    id: date + slot, lawyer_id: "l", block_date: date, slot, week_start: "2026-11-30",
    planned_matter: "M1", confirmed_matter: null, confirmed_at: null, is_late: false, ...over,
  });
  const done = { confirmed_matter: "M1", confirmed_at: "x" };
  // Wed 2 Dec 13:10. Mon AM, Mon PM, Tue AM confirmed; Tue PM missed; Wed AM and PM and Thu AM planned.
  const rows = [
    row("2026-11-30", "AM", done), row("2026-11-30", "PM", done), row("2026-12-01", "AM", done), row("2026-12-01", "PM", {}),
    row("2026-12-02", "AM", {}), row("2026-12-02", "PM", {}), row("2026-12-03", "AM", {}),
  ];
  const cells = buildWeek("2026-11-30", rows, "2026-12-02", 13 * 60);
  // Break-even takes 4 blocks (1,500 against 5,000).
  const pace = targetPace(cells, 4)!;
  assert.equal(pace.reached, null);
  assert.deepEqual(pace.projected, { index: 5, label: "Wed AM", freed: 5 });
  assert.equal(pace.missing, 0);
  // Confirm Tue PM late and Wed AM: reached on block 4, Tue PM, freeing 6.
  const later = buildWeek("2026-11-30", [
    ...rows.slice(0, 3), row("2026-12-01", "PM", { ...done, is_late: true }), row("2026-12-02", "AM", done), ...rows.slice(5),
  ], "2026-12-02", 13 * 60);
  assert.deepEqual(targetPace(later, 4)!.reached, { index: 4, label: "Tue PM", freed: 6 });
  // Kimberley needs 3 blocks and has them by Tue AM: 7 free.
  assert.deepEqual(targetPace(cells, 3)!.reached, { index: 3, label: "Tue AM", freed: 7 });
  // Too little planned to show a finish point.
  const sparse = buildWeek("2026-11-30", rows.slice(0, 2), "2026-12-02", 13 * 60);
  const none = targetPace(sparse, 4)!;
  assert.equal(none.projected, null);
  assert.equal(none.missing, 2);
  assert.equal(targetPace(cells, null), null);
  assert.equal(targetPace(cells, 11), null);
});
