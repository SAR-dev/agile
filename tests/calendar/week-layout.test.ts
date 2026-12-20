import { describe, expect, it } from "vitest";
import { weekBounds, weekDates, weekStartISO } from "@/lib/calendar/model";
import { layoutDayBlocks, MIN_VISIBLE_MINUTES, visibleEnd } from "@/lib/calendar/week-layout";
import { zonedParts } from "@/lib/calendar/zoned";

const b = (id: string, startMinute: number, endMinute: number) => ({ id, startMinute, endMinute });
const place = (items: ReturnType<typeof b>[]) => layoutDayBlocks(items).map(({ item, column, columns }) => [item.id, column, columns]);

describe("layoutDayBlocks", () => {
  it("gives a lone block the full width", () => {
    expect(place([b("a", 600, 660)])).toEqual([["a", 0, 1]]);
  });

  it("keeps back-to-back blocks in one column each (touching is not overlapping)", () => {
    expect(place([b("a", 600, 660), b("b", 660, 720)])).toEqual([
      ["a", 0, 1],
      ["b", 0, 1],
    ]);
  });

  it("puts overlapping blocks side by side", () => {
    expect(place([b("a", 600, 700), b("b", 630, 720)])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
    ]);
  });

  it("reuses a freed column inside one cluster", () => {
    // a overlaps b and c; b ends before c starts, so c slides back under b's column.
    expect(place([b("a", 600, 780), b("b", 610, 640), b("c", 650, 700)])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
      ["c", 1, 2],
    ]);
  });

  it("starts a new cluster once everything before it has ended", () => {
    expect(place([b("a", 600, 660), b("b", 620, 680), b("c", 700, 760)])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
      ["c", 0, 1],
    ]);
  });

  it("lays identical times out in separate columns, in input order", () => {
    expect(place([b("a", 600, 660), b("b", 600, 660), b("c", 600, 660)])).toEqual([
      ["a", 0, 3],
      ["b", 1, 3],
      ["c", 2, 3],
    ]);
  });

  it("puts the longer of two blocks with the same start first", () => {
    expect(place([b("short", 600, 630), b("long", 600, 720)])).toEqual([
      ["long", 0, 2],
      ["short", 1, 2],
    ]);
  });

  it("judges overlap on the drawn height, so a 5-minute block does not hide the next one", () => {
    expect(place([b("a", 600, 605), b("b", 610, 640)])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
    ]);
  });

  it("returns nothing for no blocks", () => {
    expect(layoutDayBlocks([])).toEqual([]);
  });
});

describe("visibleEnd", () => {
  it("keeps the real end of a long block and the minimum height for a short one", () => {
    expect(visibleEnd(b("a", 600, 700))).toBe(700);
    expect(visibleEnd(b("a", 600, 605))).toBe(600 + MIN_VISIBLE_MINUTES);
  });

  it("never runs past the end of the day", () => {
    expect(visibleEnd(b("a", 1435, 1440))).toBe(1440);
  });
});

describe("week helpers", () => {
  it("finds the Monday of any day of the week, Sunday included", () => {
    expect(weekStartISO("2026-12-14")).toBe("2026-12-14");
    expect(weekStartISO("2026-12-16")).toBe("2026-12-14");
    expect(weekStartISO("2026-12-20")).toBe("2026-12-14");
    expect(weekStartISO("2026-12-21")).toBe("2026-12-21");
  });

  it("lists seven dates across a month and year boundary", () => {
    expect(weekDates("2026-12-30")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
    expect(weekBounds("2026-12-30")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
  });
});

describe("zonedParts", () => {
  it("reads the day and minute on the zone's wall clock", () => {
    const instant = new Date("2026-12-15T16:30:00Z");
    expect(zonedParts(instant, "Asia/Tokyo")).toEqual({ date: "2026-12-16", minute: 90 });
    expect(zonedParts(instant)).toEqual({ date: "2026-12-15", minute: 990 });
  });

  it("reads midnight as minute 0, not 1440", () => {
    expect(zonedParts(new Date("2026-12-15T15:00:00Z"), "Asia/Tokyo")).toEqual({ date: "2026-12-16", minute: 0 });
  });
});
