import { describe, expect, it } from "vitest";
import { buildGanttRows, findOutsideEpic, findViolations, type GanttTicketInput } from "@/components/projects/gantt/gantt-model";
import { parseRoadmapView } from "@/components/projects/gantt/use-roadmap-view";

const ticket = (id: string, overrides: Partial<GanttTicketInput> = {}): GanttTicketInput => ({
  id,
  key: `ENG-${id}`,
  title: id,
  category: "todo",
  typeParentRule: "epic_child",
  parentId: null,
  startDate: null,
  dueDate: null,
  releaseId: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});
const dates = (startDate: string | null, dueDate: string | null) => ({ startDate, dueDate });

describe("findViolations", () => {
  const rowsFor = (tickets: GanttTicketInput[]) =>
    buildGanttRows({ tickets, releases: [], sprints: [], links: [{ sourceId: "a", targetId: "b" }], todayIso: "2026-01-12" }).rows;

  it("reports a successor that starts before its blocker ends, not on the same day", () => {
    const a = ticket("a", dates("2026-01-05", "2026-01-09"));
    expect(findViolations(rowsFor([a, ticket("b", dates("2026-01-08", "2026-01-12"))]))).toEqual([{ sourceId: "a", targetId: "b" }]);
    expect(findViolations(rowsFor([a, ticket("b", dates("2026-01-09", "2026-01-12"))]))).toEqual([]);
  });

  it("ignores links with an undated end", () => {
    expect(findViolations(rowsFor([ticket("a", dates("2026-01-05", "2026-01-09")), ticket("b")]))).toEqual([]);
  });
});

describe("findOutsideEpic", () => {
  const epic = (startDate: string | null, dueDate: string | null) => ticket("e", { typeParentRule: "none", ...dates(startDate, dueDate) });
  const story = ticket("s", { parentId: "e", ...dates("2026-01-05", "2026-01-09") });

  it("flags work that starts early or ends late, at any depth", () => {
    const sub = ticket("t", { parentId: "s", ...dates(null, "2026-01-30") });
    expect(findOutsideEpic([epic("2026-01-06", "2026-01-31"), story, sub])).toEqual([{ id: "s", epicId: "e" }]);
    expect(findOutsideEpic([epic("2026-01-01", "2026-01-20"), story, sub])).toEqual([{ id: "t", epicId: "e" }]);
  });

  it("checks only the dates the epic has", () => {
    expect(findOutsideEpic([epic(null, null), story])).toEqual([]);
    expect(findOutsideEpic([epic(null, "2026-01-09"), story])).toEqual([]);
    expect(findOutsideEpic([epic("2026-01-05", null), story])).toEqual([]);
  });
});

describe("parseRoadmapView", () => {
  it("restores a stored view and falls back field by field", () => {
    expect(parseRoadmapView('{"zoom":"week","collapsed":["a",3]}')).toEqual({ zoom: "week", collapsed: new Set(["a"]) });
    expect(parseRoadmapView('{"zoom":"day"}')).toEqual({ zoom: "month", collapsed: new Set() });
    expect(parseRoadmapView("not json")).toEqual({ zoom: "month", collapsed: new Set() });
    expect(parseRoadmapView(null).zoom).toBe("month");
  });
});
