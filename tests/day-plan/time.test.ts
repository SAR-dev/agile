import { describe, expect, it } from "vitest";
import {
  addDays,
  coveredSeconds,
  daysBetween,
  fromZonedInput,
  roundEndUp,
  roundSpan,
  roundStartDown,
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

describe("half-hour rounding", () => {
  it("rounds the start down and the end up to the nearest half hour", () => {
    expect(roundStartDown(new Date("2026-12-23T09:17:00Z")).toISOString()).toBe("2026-12-23T09:00:00.000Z");
    expect(roundEndUp(new Date("2026-12-23T09:43:00Z")).toISOString()).toBe("2026-12-23T10:00:00.000Z");
    // Already on a boundary stays put.
    expect(roundStartDown(new Date("2026-12-23T09:30:00Z")).toISOString()).toBe("2026-12-23T09:30:00.000Z");
    expect(roundEndUp(new Date("2026-12-23T09:30:00Z")).toISOString()).toBe("2026-12-23T09:30:00.000Z");
  });

  it("keeps a short session to one displayed slot", () => {
    const span = roundSpan(new Date("2026-12-23T09:44:00Z"), new Date("2026-12-23T09:46:00Z"));
    expect(span.start.toISOString()).toBe("2026-12-23T09:30:00.000Z");
    expect(span.end.toISOString()).toBe("2026-12-23T10:00:00.000Z");
    const across = roundSpan(new Date("2026-12-23T09:29:00Z"), new Date("2026-12-23T09:31:00Z"));
    expect(across.start.toISOString()).toBe("2026-12-23T09:00:00.000Z");
    expect(across.end.toISOString()).toBe("2026-12-23T10:00:00.000Z");
  });

  it("rounds on the viewer's wall clock, not UTC", () => {
    // 04:17Z is 10:02 in Kathmandu (+05:45): down is 10:00 local = 04:15Z.
    expect(roundStartDown(new Date("2026-12-23T04:17:00Z"), "Asia/Kathmandu").toISOString()).toBe("2026-12-23T04:15:00.000Z");
    // 04:43Z is 10:28 local: up is 10:30 local = 04:45Z.
    expect(roundEndUp(new Date("2026-12-23T04:43:00Z"), "Asia/Kathmandu").toISOString()).toBe("2026-12-23T04:45:00.000Z");
    // 15:17Z is next-day 00:17 in Tokyo: down is local midnight = 15:00Z.
    expect(roundStartDown(new Date("2026-12-23T15:17:00Z"), "Asia/Tokyo").toISOString()).toBe("2026-12-23T15:00:00.000Z");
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
