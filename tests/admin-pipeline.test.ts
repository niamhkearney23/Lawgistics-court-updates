import { describe, expect, it } from "vitest";
import {
  filterEnquiries,
  firstParam,
  mailLink,
  matchesSearch,
  monthsBefore,
  parseSearch,
  parseStageFilter,
  pastRetention,
  telLink,
  urgencyText,
  type Searchable,
} from "@/lib/admin-pipeline";

const enquiry = (over: Partial<Searchable> = {}): Searchable => ({
  stage: "new",
  reference: "LG-TEST22",
  name: "Sample Person",
  firmName: "Example & Co (sample)",
  email: "sample.person@example.test",
  ...over,
});

describe("reading the filter from the address", () => {
  it("takes the first value when a parameter is repeated", () => {
    expect(firstParam(["a", "b"])).toBe("a");
    expect(firstParam("a")).toBe("a");
    expect(firstParam(undefined)).toBe("");
  });

  it("accepts only real stages", () => {
    expect(parseStageFilter("proposal")).toBe("proposal");
    expect(parseStageFilter(["closed", "new"])).toBe("closed");
    expect(parseStageFilter("everything")).toBeNull();
    expect(parseStageFilter("")).toBeNull();
    expect(parseStageFilter(undefined)).toBeNull();
  });

  it("tidies and caps the search text", () => {
    expect(parseSearch("  Example   & Co ")).toBe("Example & Co");
    expect(parseSearch(undefined)).toBe("");
    expect(parseSearch("x".repeat(500))).toHaveLength(100);
  });
});

describe("searching", () => {
  it("matches firm, person, email or reference, whatever the capitals", () => {
    expect(matchesSearch(enquiry(), "example & co")).toBe(true);
    expect(matchesSearch(enquiry(), "SAMPLE PERSON")).toBe(true);
    expect(matchesSearch(enquiry(), "person@EXAMPLE")).toBe(true);
    expect(matchesSearch(enquiry(), "lg-test")).toBe(true);
    expect(matchesSearch(enquiry(), "nobody")).toBe(false);
  });

  it("matches everything when the search is empty", () => {
    expect(matchesSearch(enquiry(), "")).toBe(true);
    expect(matchesSearch(enquiry(), "   ")).toBe(true);
  });

  it("treats the search as plain text, not a pattern", () => {
    expect(matchesSearch(enquiry(), ".*")).toBe(false);
    expect(matchesSearch(enquiry(), "(sample)")).toBe(true);
  });

  it("combines the stage and the search", () => {
    const list = [
      enquiry({ reference: "LG-AAAAAA", stage: "new" }),
      enquiry({ reference: "LG-BBBBBB", stage: "proposal" }),
      enquiry({ reference: "LG-CCCCCC", stage: "proposal", firmName: "Another Practice (sample)" }),
    ];
    expect(filterEnquiries(list, { stage: null, search: "" })).toHaveLength(3);
    expect(filterEnquiries(list, { stage: "proposal", search: "" }).map((item) => item.reference)).toEqual(["LG-BBBBBB", "LG-CCCCCC"]);
    expect(filterEnquiries(list, { stage: "proposal", search: "another" }).map((item) => item.reference)).toEqual(["LG-CCCCCC"]);
    expect(filterEnquiries(list, { stage: "closed", search: "" })).toEqual([]);
  });
});

describe("the retention reminder", () => {
  it("counts back whole months, into earlier years", () => {
    expect(monthsBefore("2026-11-29", 24)).toBe("2024-11-29");
    expect(monthsBefore("2026-01-15", 1)).toBe("2025-12-15");
    expect(monthsBefore("2026-03-10", 14)).toBe("2025-01-10");
    expect(monthsBefore("2026-06-30", 0)).toBe("2026-06-30");
  });

  it("uses the last day of a shorter month", () => {
    expect(monthsBefore("2026-03-31", 1)).toBe("2026-02-28");
    expect(monthsBefore("2024-03-31", 1)).toBe("2024-02-29");
    expect(monthsBefore("2026-02-28", 24)).toBe("2024-02-28");
    expect(monthsBefore("2026-12-31", 6)).toBe("2026-06-30");
  });

  it("lists only enquiries that went nowhere and are older than the period", () => {
    const today = "2026-11-29";
    const list = [
      { id: "old-new", stage: "new" as const, createdAt: "2024-11-01T03:00:00Z" },
      { id: "old-closed", stage: "closed" as const, createdAt: "2023-05-20T03:00:00Z" },
      { id: "old-active", stage: "active" as const, createdAt: "2023-05-20T03:00:00Z" },
      { id: "old-completed", stage: "completed" as const, createdAt: "2023-05-20T03:00:00Z" },
      { id: "old-proposal", stage: "proposal" as const, createdAt: "2023-05-20T03:00:00Z" },
      { id: "recent-new", stage: "new" as const, createdAt: "2026-11-01T03:00:00Z" },
      { id: "recent-closed", stage: "closed" as const, createdAt: "2025-01-01T03:00:00Z" },
    ];
    expect(pastRetention(list, today, 24).map((item) => item.id)).toEqual(["old-new", "old-closed"]);
  });

  it("means more than the period: an enquiry created exactly that many months ago is not yet listed", () => {
    const list = [
      { id: "on-the-day", stage: "new" as const, createdAt: "2024-11-29T04:00:00Z" },
      { id: "day-before", stage: "new" as const, createdAt: "2024-11-28T04:00:00Z" },
    ];
    expect(pastRetention(list, "2026-11-29", 24).map((item) => item.id)).toEqual(["day-before"]);
  });

  it("reads the created date in Malaysian time", () => {
    // 17:30 UTC on the 28th is already 01:30 on the 29th in Kuala Lumpur.
    const list = [{ id: "late-evening-utc", stage: "new" as const, createdAt: "2024-11-28T17:30:00Z" }];
    expect(pastRetention(list, "2026-11-29", 24)).toEqual([]);
    expect(pastRetention(list, "2026-11-30", 24).map((item) => item.id)).toEqual(["late-evening-utc"]);
  });

  it("ignores a created date it cannot read", () => {
    expect(pastRetention([{ stage: "new" as const, createdAt: "" }], "2026-11-29", 24)).toEqual([]);
  });
});

describe("wording how pressing a next action is", () => {
  const today = "2026-11-29";

  it("says how overdue it is", () => {
    expect(urgencyText({ stage: "qualified", nextActionOn: "2026-11-26" }, today)).toBe("Overdue by 3 days");
    expect(urgencyText({ stage: "qualified", nextActionOn: "2026-11-28" }, today)).toBe("Overdue by 1 day");
  });

  it("says when it is due today, tomorrow or later", () => {
    expect(urgencyText({ stage: "discovery", nextActionOn: "2026-11-29" }, today)).toBe("Due today");
    expect(urgencyText({ stage: "discovery", nextActionOn: "2026-11-30" }, today)).toBe("Due tomorrow");
    expect(urgencyText({ stage: "discovery", nextActionOn: "2026-12-04" }, today)).toBe("Due in 5 days");
    expect(urgencyText({ stage: "discovery", nextActionOn: "2027-01-08" }, today)).toBe("Due in 40 days");
  });

  it("says when nothing is planned", () => {
    expect(urgencyText({ stage: "new", nextActionOn: null }, today)).toBe("No next action");
  });

  it("says nothing for an enquiry that is finished", () => {
    expect(urgencyText({ stage: "closed", nextActionOn: null }, today)).toBe("");
    expect(urgencyText({ stage: "completed", nextActionOn: "2026-11-01" }, today)).toBe("");
  });
});

describe("links built from what an enquirer typed", () => {
  it("encodes the email address", () => {
    expect(mailLink("sample.person@example.test")).toBe("mailto:sample.person%40example.test");
    expect(mailLink("a@example.test?cc=other@example.test&subject=x")).toBe("mailto:a%40example.test%3Fcc%3Dother%40example.test%26subject%3Dx");
    expect(mailLink('"><script>@example.test')).not.toMatch(/[<>"]/);
  });

  it("keeps only digits in a phone link, and a leading plus", () => {
    expect(telLink("+60 12-345 6789")).toBe("tel:+60123456789");
    expect(telLink("(03) 2345 6789")).toBe("tel:0323456789");
    expect(telLink("012 345 6789;ext=1,,,123#")).toBe("tel:01234567891123");
  });

  it("offers no phone link when there is no usable number", () => {
    expect(telLink("")).toBeNull();
    expect(telLink("call me")).toBeNull();
    expect(telLink("12345")).toBeNull();
    expect(telLink("9".repeat(40))).toBeNull();
  });
});
