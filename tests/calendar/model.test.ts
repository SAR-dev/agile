import { describe, expect, it } from "vitest";
import { monthBounds, monthGridBounds, monthKey, monthOfISODate, parseMonthParam, shiftMonth } from "@/lib/calendar/model";

const utc = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

describe("parseMonthParam", () => {
  it("reads a real YYYY-MM as the first day of that month", () => {
    expect(parseMonthParam("2026-12")?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(parseMonthParam("1900-01")?.toISOString()).toBe("1900-01-01T00:00:00.000Z");
  });

  it("rejects anything that is not a real month", () => {
    for (const bad of ["", "2026-13", "2026-00", "2026-1", "26-12", "2026-12-01", "1899-12", "3000-01", "december", null, undefined]) {
      expect(parseMonthParam(bad)).toBeNull();
    }
  });
});

describe("month helpers", () => {
  it("finds the month of an ISO date and formats it back", () => {
    expect(monthKey(monthOfISODate("2026-12-31"))).toBe("2026-12");
    expect(monthOfISODate("2027-01-01").toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("shifts across year boundaries in both directions", () => {
    expect(monthKey(shiftMonth(utc(2026, 12), 1))).toBe("2027-01");
    expect(monthKey(shiftMonth(utc(2026, 1), -1))).toBe("2025-12");
    expect(monthKey(shiftMonth(utc(2026, 3), 12))).toBe("2027-03");
  });

  it("bounds the calendar month, leap Februaries included", () => {
    expect(monthBounds(utc(2026, 12))).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthBounds(utc(2028, 2))).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthBounds(utc(2027, 2))).toEqual({ from: "2027-02-01", to: "2027-02-28" });
  });

  it("bounds the six-week grid, Monday first", () => {
    // 1 Dec 2026 is a Tuesday: the grid starts on Monday 30 Nov and runs 42 days.
    expect(monthGridBounds(utc(2026, 12))).toEqual({ from: "2026-11-30", to: "2027-01-10" });
    // 1 Feb 2027 is a Monday: the grid starts that day.
    expect(monthGridBounds(utc(2027, 2)).from).toBe("2027-02-01");
  });
});
