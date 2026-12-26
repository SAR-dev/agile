import { describe, expect, it } from "vitest";
import {
  addDays,
  coveredSeconds,
  daysBetween,
  fromZonedInput,
  secondsWithinDay,
  splitByDay,
  toZonedInput,
  zonedDayEnd,
  zonedDayStart,
} from "@/lib/day-plan/time";

describe("addDays", () => {
  it("shifts a calendar date", () => {
    expect(addDays("2026-12-23", 1)).toBe("2026-12-24");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-12-23", -1)).toBe("2026-12-22");
  });
});

describe("zonedDayStart / zonedDayEnd", () => {
  it("returns UTC midnight for UTC", () => {
    expect(zonedDayStart("2026-12-23", "UTC").toISOString()).toBe("2026-12-23T00:00:00.000Z");
    expect(zonedDayEnd("2026-12-23", "UTC").toISOString()).toBe("2026-12-24T00:00:00.000Z");
  });
});

describe("secondsWithinDay", () => {
  it("counts overlap with the day", () => {
    const start = new Date("2026-12-23T23:00:00Z");
    const end = new Date("2026-12-24T01:00:00Z");
    expect(secondsWithinDay(start, end, "2026-12-23", "UTC")).toBe(3600);
    expect(secondsWithinDay(start, end, "2026-12-24", "UTC")).toBe(3600);
  });
  it("returns 0 when no overlap", () => {
    const start = new Date("2026-12-25T00:00:00Z");
    const end = new Date("2026-12-25T01:00:00Z");
    expect(secondsWithinDay(start, end, "2026-12-23", "UTC")).toBe(0);
  });
});

describe("splitByDay", () => {
  it("splits an interval across days", () => {
    const start = new Date("2026-12-23T23:00:00Z");
    const end = new Date("2026-12-24T01:00:00Z");
    const result = splitByDay(start, end, "UTC");
    expect(result.get("2026-12-23")).toBe(3600);
    expect(result.get("2026-12-24")).toBe(3600);
  });
});

describe("coveredSeconds", () => {
  it("unions overlapping intervals", () => {
    const a = new Date("2026-12-23T00:00:00Z");
    const b = new Date("2026-12-23T02:00:00Z");
    const c = new Date("2026-12-23T01:00:00Z");
    const d = new Date("2026-12-23T03:00:00Z");
    expect(
      coveredSeconds([
        { start: a, end: b },
        { start: c, end: d },
      ]),
    ).toBe(10800);
  });
  it("ignores empty intervals", () => {
    const a = new Date("2026-12-23T00:00:00Z");
    expect(coveredSeconds([{ start: a, end: a }])).toBe(0);
  });
});

describe("daysBetween", () => {
  it("lists every touched day", () => {
    const from = new Date("2026-12-23T23:00:00Z");
    const to = new Date("2026-12-25T01:00:00Z");
    expect(daysBetween(from, to, "UTC")).toEqual(["2026-12-23", "2026-12-24", "2026-12-25"]);
  });
});

describe("toZonedInput / fromZonedInput", () => {
  it("round-trips an instant", () => {
    const instant = new Date("2026-12-23T12:34:00Z");
    const value = toZonedInput(instant, "UTC");
    expect(value).toBe("2026-12-23T12:34");
    expect(fromZonedInput(value, "UTC").toISOString()).toBe(instant.toISOString());
  });
  it("returns NaN for invalid input", () => {
    expect(Number.isNaN(fromZonedInput("not-a-date", "UTC").getTime())).toBe(true);
  });
});
