import { describe, expect, it } from "vitest";
import { hasTimelineFilters, type TimelineFilterState, timelineHref } from "@/components/projects/timeline/timeline-params";

const BASE = "/w/demo/p/ENG/calendar";
const EMPTY: TimelineFilterState = { category: "all", overdue: false, assignee: "", type: "", sprint: "" };

describe("timelineHref", () => {
  it("keeps the clean URL when nothing is filtered", () => {
    expect(timelineHref(BASE, EMPTY)).toBe(BASE);
  });

  it("writes only the filters that are set", () => {
    expect(timelineHref(BASE, { ...EMPTY, category: "doing" })).toBe(`${BASE}?category=doing`);
    expect(timelineHref(BASE, { ...EMPTY, overdue: true, type: "bug" })).toBe(`${BASE}?overdue=1&type=bug`);
    expect(timelineHref(BASE, { category: "done", overdue: true, assignee: "a", type: "t", sprint: "s" })).toBe(
      `${BASE}?category=done&overdue=1&assignee=a&type=t&sprint=s`,
    );
  });
});

describe("hasTimelineFilters", () => {
  it("is false for the defaults and true when any filter is set", () => {
    expect(hasTimelineFilters(EMPTY)).toBe(false);
    for (const patch of [{ category: "todo" }, { overdue: true }, { assignee: "a" }, { type: "t" }, { sprint: "s" }] as const) {
      expect(hasTimelineFilters({ ...EMPTY, ...patch })).toBe(true);
    }
  });
});
