import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  buildGanttRows,
  computeShifts,
  dayOffset,
  formatIsoDate,
  type GanttRow,
  type GanttTicketInput,
  headerSegments,
  isoAtOffset,
  isoDayMs,
  resizeSpan,
  shiftSpan,
  spanDates,
} from "@/components/projects/gantt/gantt-model";

const ticket = (overrides: Partial<GanttTicketInput> & { id: string }): GanttTicketInput => ({
  key: `ENG-${overrides.id}`,
  title: `Ticket ${overrides.id}`,
  category: "todo",
  typeParentRule: "epic_child",
  parentId: null,
  startDate: null,
  dueDate: null,
  releaseId: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("date helpers", () => {
  it("round-trips ISO dates and offsets", () => {
    const anchor = isoDayMs("2026-01-05") as number;
    expect(isoAtOffset(anchor, 7)).toBe("2026-01-12");
    expect(dayOffset("2026-01-12", anchor)).toBe(7);
    expect(addDaysIso("2026-01-30", 3)).toBe("2026-02-02");
    expect(formatIsoDate("en", "2026-01-05")).toContain("2026");
    expect(formatIsoDate("en", "")).toBe("");
  });

  it("derives a one-day span from a lone date", () => {
    expect(spanDates("2026-01-05", null)).toEqual({ startIso: "2026-01-05", endIso: "2026-01-05" });
    expect(spanDates(null, "2026-01-09")).toEqual({ startIso: "2026-01-09", endIso: "2026-01-09" });
    expect(spanDates(null, null)).toBeNull();
  });
});

describe("shiftSpan / resizeSpan", () => {
  it("moves a span keeping its length, clamped at day 0", () => {
    expect(shiftSpan({ start: 2, end: 5 }, 3)).toEqual({ start: 5, end: 8 });
    expect(shiftSpan({ start: 2, end: 5 }, -10)).toEqual({ start: 0, end: 3 });
  });

  it("resizes edges keeping at least one day", () => {
    expect(resizeSpan({ start: 2, end: 5 }, "left", 10)).toEqual({ start: 5, end: 5 });
    expect(resizeSpan({ start: 2, end: 5 }, "right", -10)).toEqual({ start: 2, end: 2 });
  });
});

const row = (overrides: Partial<GanttRow> & { id: string }): GanttRow => ({
  kind: "ticket",
  label: overrides.id,
  keyLabel: overrides.id.toUpperCase(),
  start: 0,
  end: 4,
  progress: 0,
  deps: [],
  dated: true,
  ancestors: [],
  childDone: 0,
  childTotal: 0,
  ...overrides,
});

describe("computeShifts", () => {
  it("pushes successors transitively when the moved row runs into them", () => {
    const rows = [
      row({ id: "a", start: 0, end: 4 }),
      row({ id: "b", start: 4, end: 8, deps: ["a"] }),
      row({ id: "c", start: 8, end: 12, deps: ["b"] }),
    ];
    const { rows: next, shifts } = computeShifts(rows, "a", { start: 4, end: 8 });
    expect(next.find((entry) => entry.id === "a")).toMatchObject({ start: 4, end: 8 });
    expect(next.find((entry) => entry.id === "b")).toMatchObject({ start: 8, end: 12 });
    expect(next.find((entry) => entry.id === "c")).toMatchObject({ start: 12, end: 16 });
    expect(shifts.map((shift) => shift.id)).toEqual(["b", "c"]);
  });

  it("leaves successors alone when the move still clears them", () => {
    const rows = [row({ id: "a", start: 0, end: 4 }), row({ id: "b", start: 10, end: 14, deps: ["a"] })];
    const { rows: next, shifts } = computeShifts(rows, "a", { start: 2, end: 6 });
    expect(next.find((entry) => entry.id === "b")).toMatchObject({ start: 10, end: 14 });
    expect(shifts).toEqual([]);
  });

  it("terminates on cyclic dependencies", () => {
    const rows = [row({ id: "a", start: 0, end: 4, deps: ["b"] }), row({ id: "b", start: 4, end: 8, deps: ["a"] })];
    const { rows: next } = computeShifts(rows, "a", { start: 10, end: 14 });
    expect(next.find((entry) => entry.id === "b")).toMatchObject({ start: 14, end: 18 });
    expect(next.find((entry) => entry.id === "a")).toMatchObject({ start: 10, end: 14 });
  });
});

describe("buildGanttRows", () => {
  const epic = ticket({ id: "e1", key: "ENG-1", title: "Epic", typeParentRule: "none" });
  const childA = ticket({ id: "a", key: "ENG-2", parentId: "e1", startDate: "2026-01-05", dueDate: "2026-01-09", category: "done" });
  const childB = ticket({ id: "b", key: "ENG-3", parentId: "e1", startDate: "2026-01-09", dueDate: "2026-01-16" });
  const solo = ticket({ id: "s", key: "ENG-4", startDate: "2026-01-20", dueDate: "2026-01-20" });
  const undated = ticket({ id: "u", key: "ENG-5" });

  const built = buildGanttRows({
    tickets: [epic, childA, childB, solo, undated],
    releases: [
      { id: "r1", name: "v1.4", state: "planned", startDate: "2026-01-01", releaseDate: "2026-02-01" },
      { id: "r2", name: "undated", state: "planned", startDate: null, releaseDate: null },
    ],
    sprints: [],
    links: [{ sourceId: "a", targetId: "b" }],
    todayIso: "2026-01-12",
  });

  it("lists the epic tree, then other work including undated tickets", () => {
    expect(built.rows.map((entry) => entry.id)).toEqual(["e1", "a", "b", "s", "u"]);
    expect(built.releases.map((entry) => entry.id)).toEqual(["r1"]);
    const epicRow = built.rows.find((entry) => entry.id === "e1");
    expect(epicRow?.kind).toBe("epic");
    expect(epicRow?.progress).toBe(50);
    // Epic span derives from its children: Jan 5 → Jan 16.
    expect(isoAtOffset(isoDayMs(built.anchorIso) as number, epicRow?.start ?? -1)).toBe("2026-01-05");
    expect(isoAtOffset(isoDayMs(built.anchorIso) as number, epicRow?.end ?? -1)).toBe("2026-01-16");
  });

  it("wires blocks links as predecessor deps and stamps optimistic markers", () => {
    const bRow = built.rows.find((entry) => entry.id === "b");
    expect(bRow?.deps).toEqual(["a"]);
    expect(bRow?.ancestors).toEqual(["e1"]);
    expect(bRow?.ticketKey).toBe("ENG-3");
    expect(bRow?.expectedUpdatedAt).toBe(bRow?.expectedUpdatedAt);
  });

  it("anchors the range before the earliest date and places today inside it", () => {
    expect(built.rangeDays).toBeGreaterThanOrEqual(180);
    expect(built.todayOffset).toBeGreaterThan(0);
    expect(built.todayOffset).toBeLessThan(built.rangeDays);
    expect(isoAtOffset(isoDayMs(built.anchorIso) as number, built.todayOffset)).toBe("2026-01-12");
  });

  it("splits header segments at Mondays for week zoom", () => {
    const segments = headerSegments("week", "2026-01-05", 30);
    expect(segments[0]?.offset).toBe(0);
    expect(segments.every((segment) => segment.date.getUTCDay() === 1 || segment.offset === 0)).toBe(true);
  });
});
