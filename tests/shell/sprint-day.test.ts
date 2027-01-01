import { describe, expect, it } from "vitest";
import { sprintDay } from "@/lib/sprints/day";

const sprint = { startDate: "2026-12-28", endDate: "2027-01-10" };

describe("sprintDay", () => {
  it("counts both ends", () => {
    expect(sprintDay(sprint, new Date(2027, 0, 1))).toEqual({ day: 5, total: 14 });
  });

  it("clamps outside the sprint", () => {
    expect(sprintDay(sprint, new Date(2026, 11, 1))?.day).toBe(1);
    expect(sprintDay(sprint, new Date(2027, 1, 1))?.day).toBe(14);
  });

  it("is null without both dates or with reversed dates", () => {
    expect(sprintDay({ startDate: null, endDate: "2027-01-10" })).toBeNull();
    expect(sprintDay({ startDate: "2027-01-10", endDate: null })).toBeNull();
    expect(sprintDay({ startDate: "2027-01-10", endDate: "2026-12-28" })).toBeNull();
  });

  it("handles a single-day sprint and defaults to today", () => {
    expect(sprintDay({ startDate: "2027-01-01", endDate: "2027-01-01" }, new Date(2027, 0, 1))).toEqual({ day: 1, total: 1 });
    const current = sprintDay(sprint);
    expect(current?.total).toBe(14);
    expect(current?.day).toBeGreaterThanOrEqual(1);
    expect(current?.day).toBeLessThanOrEqual(14);
  });
});
