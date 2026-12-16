import { describe, expect, it } from "vitest";
import { type CalendarSpanIssue, expandCalendarDays, filterCalendarDays, nextISODate } from "@/lib/projects/calendar-model";

function issue(overrides: Partial<CalendarSpanIssue>): CalendarSpanIssue {
  return {
    id: "DEMO-1",
    label: "Demo issue",
    projectKey: "DEMO",
    number: 1,
    category: "todo",
    startDate: "2026-01-05",
    ...overrides,
  };
}

describe("calendar model", () => {
  it("advances ISO dates across month and year boundaries", () => {
    expect(nextISODate("2026-01-31")).toBe("2026-02-01");
    expect(nextISODate("2026-12-31")).toBe("2027-01-01");
    expect(nextISODate("2028-02-28")).toBe("2028-02-29");
  });

  it("expands a start-to-due span into one entry per day", () => {
    const days = expandCalendarDays([issue({ endDate: "2026-01-07" })], { from: "2026-01-01", to: "2026-01-31" });
    expect(days.map((d) => d.date)).toEqual(["2026-01-05", "2026-01-06", "2026-01-07"]);
    expect(days.every((d) => d.entries?.[0]?.id === "DEMO-1")).toBe(true);
  });

  it("treats an issue without an end date as a single-day entry", () => {
    const days = expandCalendarDays([issue({})], { from: "2026-01-01", to: "2026-01-31" });
    expect(days).toHaveLength(1);
    expect(days[0]?.date).toBe("2026-01-05");
  });

  it("clamps spans crossing the bounds on both sides", () => {
    const crossing = issue({ startDate: "2025-12-30", endDate: "2026-02-02" });
    const days = expandCalendarDays([crossing], { from: "2026-01-01", to: "2026-01-03" });
    expect(days.map((d) => d.date)).toEqual(["2026-01-01", "2026-01-02", "2026-01-03"]);
    // The entry still carries the real span for its aria label.
    expect(days[0]?.entries?.[0]).toMatchObject({ startDate: "2025-12-30", endDate: "2026-02-02" });
  });

  it("skips spans entirely outside the bounds", () => {
    const days = expandCalendarDays([issue({ startDate: "2026-03-01", endDate: "2026-03-03" })], {
      from: "2026-01-01",
      to: "2026-01-31",
    });
    expect(days).toEqual([]);
  });

  it("filters by category and drops emptied days", () => {
    const days = expandCalendarDays([issue({}), issue({ id: "DEMO-2", number: 2, category: "done", startDate: "2026-01-06" })], {
      from: "2026-01-01",
      to: "2026-01-31",
    });
    expect(filterCalendarDays(days, null)).toHaveLength(2);
    expect(filterCalendarDays(days, "done").map((d) => d.date)).toEqual(["2026-01-06"]);
    expect(filterCalendarDays(days, "doing")).toEqual([]);
  });
});
