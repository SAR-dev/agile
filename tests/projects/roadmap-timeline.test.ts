import { describe, expect, it } from "vitest";
import {
  buildGanttRows,
  computeShifts,
  type GanttTicketInput,
  headerSegments,
  isoAtOffset,
  isoDayMs,
  packLanes,
  resizeSpan,
} from "@/components/projects/gantt/gantt-model";
import {
  creatableTypes,
  filterRows,
  parseRoadmapFilters,
  UNASSIGNED,
  writeRoadmapFilters,
} from "@/components/projects/gantt/roadmap-filters";
import type { RoadmapTicket } from "@/lib/roadmap/read-model";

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
const dates = (startDate: string, dueDate: string) => ({ startDate, dueDate });
const build = (tickets: GanttTicketInput[], extra: Partial<Parameters<typeof buildGanttRows>[0]> = {}) =>
  buildGanttRows({ tickets, releases: [], sprints: [], links: [], todayIso: "2026-01-12", ...extra });

describe("roadmap tree", () => {
  const built = build([
    ticket("story", { parentId: "epic" }),
    ticket("sub", { parentId: "story", category: "done", ...dates("2026-01-05", "2026-01-09") }),
    ticket("epic", { typeParentRule: "none" }),
    ticket("orphan", { parentId: "not-loaded" }),
  ]);

  it("nests subtasks under tickets under epics, epics first", () => {
    expect(built.rows.map((row) => [row.id, row.ancestors])).toEqual([
      ["epic", []],
      ["story", ["epic"]],
      ["sub", ["epic", "story"]],
      ["orphan", []],
    ]);
  });

  it("derives an epic span from any depth and leaves other undated rows empty", () => {
    const [epic, story] = built.rows;
    const anchor = isoDayMs(built.anchorIso) as number;
    expect(isoAtOffset(anchor, epic?.start ?? -1)).toBe("2026-01-05");
    expect(isoAtOffset(anchor, epic?.end ?? -1)).toBe("2026-01-09");
    expect(story?.dated).toBe(false);
    expect([story?.childDone, story?.childTotal]).toEqual([1, 1]);
  });
});

describe("roadmap dependencies", () => {
  it("does not preview a shift for a successor the server cannot move", () => {
    const built = build([ticket("a", dates("2026-01-05", "2026-01-09")), ticket("b", { dueDate: "2026-01-10" })], {
      links: [{ sourceId: "a", targetId: "b" }],
    });
    const a = built.rows[0];
    expect(computeShifts(built.rows, "a", { start: (a?.start ?? 0) + 10, end: (a?.end ?? 0) + 10 }).shifts).toEqual([]);
  });

  it("lets a bar shrink to a single day", () => {
    expect(resizeSpan({ start: 3, end: 8 }, "right", -20)).toEqual({ start: 3, end: 3 });
    expect(resizeSpan({ start: 3, end: 8 }, "left", 20)).toEqual({ start: 8, end: 8 });
  });
});

describe("roadmap lanes and header", () => {
  it("places sprints and counts release tickets", () => {
    const built = build([ticket("a", { releaseId: "r", category: "done" }), ticket("b", { releaseId: "r" })], {
      sprints: [{ id: "s", name: "Sprint 1", state: "active", startDate: "2026-01-05", endDate: "2026-01-18" }],
      releases: [{ id: "r", name: "v1", state: "planned", startDate: null, releaseDate: "2026-02-01" }],
    });
    expect((built.sprints[0]?.end ?? 0) - (built.sprints[0]?.start ?? 0)).toBe(13);
    expect([built.releases[0]?.done, built.releases[0]?.total]).toEqual([1, 2]);
    expect(built.anchorIso.endsWith("-01")).toBe(true);
  });

  it("separates overlapping items and reuses a free lane", () => {
    const lanes = packLanes(
      [
        { start: 0, end: 10 },
        { start: 5, end: 8 },
        { start: 11, end: 12 },
      ],
      1,
    );
    expect(lanes.map((item) => item.lane)).toEqual([0, 1, 0]);
  });

  it("splits quarter and year headers", () => {
    expect(headerSegments("quarter", "2026-11-01", 200).map((s) => s.date.getUTCMonth())).toEqual([10, 0, 3]);
    expect(headerSegments("year", "2026-11-01", 200).map((s) => s.date.getUTCFullYear())).toEqual([2026, 2027]);
  });
});

describe("roadmap filters", () => {
  const work = (id: string, overrides: Partial<RoadmapTicket> = {}): RoadmapTicket => ({
    ...ticket(id),
    status: "todo",
    statusName: "To do",
    typeKey: "story",
    typeName: "Story",
    typeColor: "story",
    assignee: null,
    ...overrides,
  });
  const tickets = [
    work("epic", { typeParentRule: "none", typeKey: "epic" }),
    work("child", { parentId: "epic", status: "done", assignee: { id: "u1", name: "Aki", avatarUrl: null } }),
    work("other"),
  ];
  const rows = build(tickets).rows;
  const ids = (query: string) =>
    filterRows(rows, new Map(tickets.map((entry) => [entry.id, entry])), parseRoadmapFilters(new URLSearchParams(query))).map((r) => r.id);

  it("keeps the parents of a match and combines filters", () => {
    expect(ids("status=done")).toEqual(["epic", "child"]);
    expect(ids("assignee=u1&q=eng-child")).toEqual(["epic", "child"]);
    expect(ids(`assignee=${UNASSIGNED}&type=story`)).toEqual(["other"]);
    expect(ids("epic=epic")).toEqual(["epic", "child"]);
    expect(ids("")).toEqual(["epic", "child", "other"]);
  });

  it("round-trips the URL without dropping other parameters", () => {
    const params = writeRoadmapFilters(
      new URLSearchParams("selected=ENG-1&type=bug"),
      parseRoadmapFilters(new URLSearchParams("status=a,b")),
    );
    expect(params.toString()).toBe("selected=ENG-1&status=a%2Cb");
  });

  it("offers only child types the server accepts", () => {
    const types = ["none", "epic_child", "subtask", "any"].map((rule) => ({ key: rule, name: rule, parentRule: rule }));
    const keys = (rule: string | null) => creatableTypes(rule, types).map((type) => type.key);
    expect(keys(null)).toEqual(["none"]);
    expect(keys("none")).toEqual(["epic_child", "any"]);
    expect(keys("epic_child")).toEqual(["subtask", "any"]);
    expect(keys("subtask")).toEqual(["any"]);
  });
});

describe("roadmap scheduling an undated ticket", () => {
  it("previews the successors the server will shift", () => {
    const built = build([ticket("a"), ticket("b", dates("2026-01-05", "2026-01-09"))], { links: [{ sourceId: "a", targetId: "b" }] });
    const b = built.rows.find((row) => row.id === "b");
    const start = b?.start ?? 0;
    const { rows, shifts } = computeShifts(built.rows, "a", { start, end: start + 6 });
    expect(rows.find((row) => row.id === "a")?.dated).toBe(true);
    expect(shifts).toEqual([expect.objectContaining({ id: "b", to: { start: start + 6, end: start + 10 } })]);
  });
});
