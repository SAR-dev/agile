import { describe, expect, it } from "vitest";
import {
  type CalendarSpanIssue,
  calendarViewFromParam,
  daysBetween,
  decodeDragPayload,
  encodeDragPayload,
  entriesByDay,
  expandCalendarDays,
  filterCalendarDays,
  filterEntriesByDay,
  isValidISODate,
  nextISODate,
  shiftISODate,
} from "@/lib/projects/calendar-model";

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

  it("marks continuation days for a span inside the window", () => {
    const byDay = entriesByDay([issue({ startDate: "2026-01-05", endDate: "2026-01-07" })], { from: "2026-01-01", to: "2026-01-31" });
    expect(byDay.get("2026-01-05")?.[0]).toMatchObject({ continuesBefore: false, continuesAfter: true });
    expect(byDay.get("2026-01-06")?.[0]).toMatchObject({ continuesBefore: true, continuesAfter: true });
    expect(byDay.get("2026-01-07")?.[0]).toMatchObject({ continuesBefore: true, continuesAfter: false });
  });

  it("marks a clamped span as continuing past the window edges", () => {
    const byDay = entriesByDay([issue({ startDate: "2025-12-30", endDate: "2026-01-02" })], { from: "2026-01-01", to: "2026-01-02" });
    expect(byDay.get("2026-01-01")?.[0]).toMatchObject({ continuesBefore: true, continuesAfter: true });
    expect(byDay.get("2026-01-02")?.[0]).toMatchObject({ continuesBefore: true, continuesAfter: false });
  });

  it("filters richer day entries by category", () => {
    const byDay = entriesByDay([issue({}), issue({ id: "DEMO-2", number: 2, category: "done", startDate: "2026-01-06" })], {
      from: "2026-01-01",
      to: "2026-01-31",
    });
    expect([...filterEntriesByDay(byDay, null).keys()]).toEqual(["2026-01-05", "2026-01-06"]);
    expect([...filterEntriesByDay(byDay, "done").keys()]).toEqual(["2026-01-06"]);
    expect([...filterEntriesByDay(byDay, "doing").keys()]).toEqual([]);
  });

  it("parses the view parameter with a month default", () => {
    expect(calendarViewFromParam("week")).toBe("week");
    expect(calendarViewFromParam("agenda")).toBe("agenda");
    expect(calendarViewFromParam("month")).toBe("month");
    expect(calendarViewFromParam("nope")).toBe("month");
    expect(calendarViewFromParam(undefined)).toBe("month");
  });

  it("shifts ISO dates and measures day distances for drag moves", () => {
    expect(shiftISODate("2026-01-31", 1)).toBe("2026-02-01");
    expect(shiftISODate("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-01-05", "2026-01-07")).toBe(2);
    expect(daysBetween("2026-01-07", "2026-01-05")).toBe(-2);
    expect(daysBetween("2026-01-05", "2026-01-05")).toBe(0);
  });

  it("validates real calendar dates only", () => {
    expect(isValidISODate("2026-02-28")).toBe(true);
    expect(isValidISODate("2028-02-29")).toBe(true);
    expect(isValidISODate("2026-02-29")).toBe(false);
    expect(isValidISODate("2026-99-99")).toBe(false);
    expect(isValidISODate("2026-1-5")).toBe(false);
    expect(isValidISODate(undefined)).toBe(false);
  });

  it("round-trips the drag payload and rejects garbage", () => {
    const raw = encodeDragPayload({ id: "DEMO-7", from: "2026-01-06" });
    expect(decodeDragPayload(raw)).toEqual({ id: "DEMO-7", from: "2026-01-06" });
    expect(decodeDragPayload("DEMO-7")).toBeNull();
    expect(decodeDragPayload(JSON.stringify({ id: "DEMO-7", from: "nope" }))).toBeNull();
    expect(decodeDragPayload("")).toBeNull();
  });

  it("shows a span whose due date precedes its start instead of hiding it", () => {
    const byDay = entriesByDay([issue({ startDate: "2026-01-07", endDate: "2026-01-05" })], { from: "2026-01-01", to: "2026-01-31" });
    expect([...byDay.keys()]).toEqual(["2026-01-05", "2026-01-06", "2026-01-07"]);
    expect(byDay.get("2026-01-05")?.[0]).toMatchObject({ continuesBefore: false, continuesAfter: true });
    expect(byDay.get("2026-01-07")?.[0]).toMatchObject({ continuesBefore: true, continuesAfter: false });
  });
});

describe("overdue entries reach the month grid", () => {
  it("carries the overdue flag into the per-day month entries", () => {
    const days = expandCalendarDays([issue({ endDate: "2026-01-07", overdue: true })], { from: "2026-01-01", to: "2026-01-31" });
    expect(days).toHaveLength(3);
    expect(days.every((day) => day.entries?.every((entry) => entry.overdue === true))).toBe(true);
  });
});
