import { describe, expect, it } from "vitest";
import {
  computeShifts,
  formatIsoDate,
  formatOffset,
  type GanttRow,
  headerSegments,
  quarterOf,
  RANGE_DAYS,
  resizeSpan,
  shiftSpan,
  startAfterDue,
} from "@/app/showcase/gantt-model";

const row = (id: string, start: number, end: number, deps: string[] = []): GanttRow => ({
  id,
  key: id.toUpperCase(),
  label: `Row ${id}`,
  start,
  end,
  progress: 0,
  deps,
});

describe("shiftSpan / resizeSpan", () => {
  it("keeps the length when a move is clamped at day 0", () => {
    expect(shiftSpan({ start: 2, end: 20 }, -10)).toEqual({ start: 0, end: 18 });
  });
  it("never shrinks below one day or starts before day 0", () => {
    expect(resizeSpan({ start: 5, end: 8 }, "left", 10)).toEqual({ start: 7, end: 8 });
    expect(resizeSpan({ start: 5, end: 8 }, "right", -10)).toEqual({ start: 5, end: 6 });
    expect(resizeSpan({ start: 1, end: 8 }, "left", -10)).toEqual({ start: 0, end: 8 });
  });
});

describe("computeShifts", () => {
  const chain = [row("a", 0, 10), row("b", 10, 20, ["a"]), row("c", 20, 30, ["b"])];

  it("pushes successors transitively and reports each original and new span", () => {
    const { rows, shifts } = computeShifts(chain, "a", { start: 5, end: 15 });
    expect(rows.find((r) => r.id === "b")).toMatchObject({ start: 15, end: 25 });
    expect(rows.find((r) => r.id === "c")).toMatchObject({ start: 25, end: 35 });
    expect(shifts.map((s) => [s.id, s.from, s.to])).toEqual([
      ["b", { start: 10, end: 20 }, { start: 15, end: 25 }],
      ["c", { start: 20, end: 30 }, { start: 25, end: 35 }],
    ]);
  });

  it("reports a successor once even when it is pushed in several passes", () => {
    const rows = [row("a", 0, 10), row("b", 0, 5), row("c", 10, 20, ["b", "a"])];
    const { shifts } = computeShifts(rows, "b", { start: 20, end: 25 });
    expect(shifts).toHaveLength(1);
    expect(shifts[0]).toMatchObject({ id: "c", from: { start: 10, end: 20 }, to: { start: 25, end: 35 } });
  });

  it("does not shift anything when the move leaves every successor intact", () => {
    expect(computeShifts(chain, "a", { start: 0, end: 8 }).shifts).toEqual([]);
  });

  it("leaves the moved row where it was placed even when it now precedes its own predecessor", () => {
    const { rows, shifts } = computeShifts(chain, "b", { start: 2, end: 12 });
    expect(rows.find((r) => r.id === "b")).toMatchObject({ start: 2, end: 12 });
    // Moving earlier never pulls successors along; only a later end pushes them.
    expect(shifts).toEqual([]);
  });

  it("ignores violations that already exist outside the moved row's successors", () => {
    const rows = [row("a", 0, 10), row("b", 10, 20, ["a"]), row("x", 0, 10), row("y", 5, 15, ["x"])];
    const { rows: next, shifts } = computeShifts(rows, "a", { start: 0, end: 12 });
    expect(shifts.map((s) => s.id)).toEqual(["b"]);
    expect(next.find((r) => r.id === "y")).toMatchObject({ start: 5, end: 15 });
  });

  it("terminates on a dependency cycle", () => {
    const cyclic = [row("a", 0, 10, ["b"]), row("b", 10, 20, ["a"])];
    expect(() => computeShifts(cyclic, "a", { start: 5, end: 15 })).not.toThrow();
  });

  it("does not mutate its input", () => {
    const before = JSON.stringify(chain);
    computeShifts(chain, "a", { start: 5, end: 15 });
    expect(JSON.stringify(chain)).toBe(before);
  });
});

describe("headerSegments", () => {
  it("tiles the range exactly at every zoom level", () => {
    for (const zoom of ["day", "week", "month", "quarter"] as const) {
      const segments = headerSegments(zoom);
      expect(segments[0].offset).toBe(0);
      expect(segments.reduce((sum, segment) => sum + segment.days, 0)).toBe(RANGE_DAYS);
    }
  });
  it("starts week cells on Mondays, month cells on the 1st and quarter cells on quarter starts", () => {
    expect(headerSegments("week").every((s) => s.date.getUTCDay() === 1)).toBe(true);
    expect(
      headerSegments("month")
        .slice(1)
        .every((s) => s.date.getUTCDate() === 1),
    ).toBe(true);
    const quarters = headerSegments("quarter");
    expect(quarters.map((s) => quarterOf(s.date))).toEqual([1, 2]);
    expect(quarters[1].date.getUTCMonth()).toBe(3);
  });
  it("labels the first, partial month and quarter instead of dropping them", () => {
    expect(headerSegments("month")[0]).toMatchObject({ offset: 0, days: 27 });
    expect(headerSegments("quarter")[0].days).toBe(86);
  });
});

describe("date formatting is timezone independent", () => {
  it("formats day offsets and ISO dates in UTC", () => {
    expect(formatOffset("en", 0, { month: "short", day: "numeric", year: "numeric" })).toBe("Jan 5, 2026");
    expect(formatIsoDate("en", "2026-01-12")).toBe("Jan 12, 2026");
    expect(formatIsoDate("ja", "2026-01-12")).toBe("2026年1月12日");
  });
  it("returns an empty string for empty or invalid ISO input", () => {
    expect(formatIsoDate("en", "")).toBe("");
    expect(formatIsoDate("en", "not-a-date")).toBe("");
  });
});

describe("startAfterDue", () => {
  it("only flags a start strictly after a set due date", () => {
    expect(startAfterDue("2026-02-01", "2026-01-30")).toBe(true);
    expect(startAfterDue("2026-01-30", "2026-01-30")).toBe(false);
    expect(startAfterDue("", "2026-01-30")).toBe(false);
    expect(startAfterDue("2026-02-01", "")).toBe(false);
  });
});
