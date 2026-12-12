import { describe, expect, it } from "vitest";
import {
  capacityState,
  checklistProgress,
  computeNextRuns,
  diffIssueSets,
  monthGrid,
  parseQueryTokens,
  toISODate,
  unmappedMappings,
} from "@/lib/wave0";

describe("computeNextRuns", () => {
  it("returns daily runs starting at the start date", () => {
    const runs = computeNextRuns(
      { cadence: "daily", weekdays: [], monthDay: 1, startDate: "2026-12-07" },
      new Date("2026-12-07T00:00:00Z"),
      3,
    );
    expect(runs.map(toISODate)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
  });

  it("returns weekly runs only on the chosen weekdays", () => {
    const runs = computeNextRuns(
      { cadence: "weekly", weekdays: [1, 3], monthDay: 1, startDate: "2026-12-07" },
      new Date("2026-12-07T00:00:00Z"),
      3,
    );
    // 2026-12-07 is a Monday, 12-09 a Wednesday, 12-14 a Monday.
    expect(runs.map(toISODate)).toEqual(["2026-12-07", "2026-12-09", "2026-12-14"]);
  });

  it("clamps a monthly day to shorter months", () => {
    const runs = computeNextRuns(
      { cadence: "monthly", weekdays: [], monthDay: 31, startDate: "2027-01-31" },
      new Date("2027-01-01T00:00:00Z"),
      3,
    );
    expect(runs.map(toISODate)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });

  it("returns nothing for an invalid start date or an empty weekly schedule", () => {
    expect(computeNextRuns({ cadence: "daily", weekdays: [], monthDay: 1, startDate: "nope" }, new Date(), 3)).toEqual([]);
    expect(
      computeNextRuns({ cadence: "weekly", weekdays: [], monthDay: 1, startDate: "2026-12-07" }, new Date("2026-12-07T00:00:00Z"), 3),
    ).toEqual([]);
  });
});

describe("capacityState", () => {
  it("marks over capacity only when velocity exists and is exceeded", () => {
    expect(capacityState(10, 20)).toEqual({ percent: 50, over: false, hasVelocity: true });
    expect(capacityState(25, 20)).toEqual({ percent: 100, over: true, hasVelocity: true });
    expect(capacityState(5, 0)).toEqual({ percent: 0, over: false, hasVelocity: false });
  });
});

describe("diffIssueSets", () => {
  it("splits added, removed and changed by id, title and status", () => {
    const diff = diffIssueSets(
      [
        { id: "1", title: "Same", status: "todo" },
        { id: "2", title: "Old title", status: "todo" },
        { id: "3", title: "Gone", status: "done" },
      ],
      [
        { id: "1", title: "Same", status: "todo" },
        { id: "2", title: "New title", status: "todo" },
        { id: "4", title: "Fresh", status: "todo" },
      ],
    );
    expect(diff.added.map((issue) => issue.id)).toEqual(["4"]);
    expect(diff.removed.map((issue) => issue.id)).toEqual(["3"]);
    expect(diff.changed.map((issue) => issue.id)).toEqual(["2"]);
  });
});

describe("unmappedMappings", () => {
  it("flags missing and blank targets only", () => {
    expect(unmappedMappings([{ id: "a", target: "X" }, { id: "b" }, { id: "c", target: "  " }])).toEqual(["b", "c"]);
  });
});

describe("parseQueryTokens", () => {
  it("parses key:value tokens, quoted values and bare words", () => {
    expect(parseQueryTokens('status:"In Progress" assignee:Ana login')).toEqual([
      { raw: 'status:"In Progress"', key: "status", value: "In Progress" },
      { raw: "assignee:Ana", key: "assignee", value: "Ana" },
      { raw: "login", key: null, value: "login" },
    ]);
    expect(parseQueryTokens("")).toEqual([]);
  });
});

describe("monthGrid", () => {
  it("covers the month in 6 Monday-start weeks", () => {
    const weeks = monthGrid(new Date(Date.UTC(2026, 11, 15)));
    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    const flat = weeks.flat();
    expect(flat[0]?.getUTCDay()).toBe(1);
    expect(flat.some((date) => toISODate(date) === "2026-12-01")).toBe(true);
    expect(flat.some((date) => toISODate(date) === "2026-12-31")).toBe(true);
  });
});

describe("checklistProgress", () => {
  it("rolls up done and total", () => {
    expect(checklistProgress([{ done: true }, { done: false }, { done: true }])).toEqual({ done: 2, total: 3, percent: 67 });
    expect(checklistProgress([])).toEqual({ done: 0, total: 0, percent: 0 });
  });
});
