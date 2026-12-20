import { describe, expect, it } from "vitest";
import {
  ACTIVITY_INITIAL,
  ACTIVITY_STEP,
  type ActivityEvent,
  dayKey,
  GROUP_WINDOW_MS,
  groupActivity,
  groupByDay,
  pageEntries,
} from "@/components/issues/activity-groups";

const rafi = { id: "u-rafi", name: "Rafi" };
const ana = { id: "u-ana", name: "Ana" };

function event(id: string, at: string, overrides: Partial<ActivityEvent> = {}): ActivityEvent {
  return { id, actor: rafi, at, action: `changed ${id}`, ...overrides };
}

describe("groupActivity", () => {
  it("folds consecutive changes by one person within five minutes into one entry, oldest change first", () => {
    const entries = groupActivity([
      event("c", "2026-12-20T09:44:00Z"),
      event("b", "2026-12-20T09:42:00Z"),
      event("a", "2026-12-20T09:40:00Z"),
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).toBe("c");
    expect(entries[0]?.at).toBe("2026-12-20T09:44:00Z");
    expect(entries[0]?.changes.map((change) => change.id)).toEqual(["a", "b", "c"]);
  });

  it("keeps changes more than five minutes apart as separate entries", () => {
    const entries = groupActivity([event("b", "2026-12-20T09:46:00Z"), event("a", "2026-12-20T09:40:00Z")]);
    expect(entries.map((entry) => entry.id)).toEqual(["b", "a"]);
  });

  it("includes a change exactly at the window edge", () => {
    const newest = Date.parse("2026-12-20T09:45:00Z");
    const edge = new Date(newest - GROUP_WINDOW_MS).toISOString();
    expect(groupActivity([event("b", "2026-12-20T09:45:00Z"), event("a", edge)])).toHaveLength(1);
  });

  it("measures the window from the newest change so a long run cannot chain forever", () => {
    const entries = groupActivity([
      event("d", "2026-12-20T09:50:00Z"),
      event("c", "2026-12-20T09:47:00Z"),
      event("b", "2026-12-20T09:46:00Z"),
      event("a", "2026-12-20T09:44:00Z"),
    ]);
    expect(entries.map((entry) => entry.changes.map((change) => change.id))).toEqual([["b", "c", "d"], ["a"]]);
  });

  it("never merges two people, even when interleaved within the window", () => {
    const entries = groupActivity([
      event("c", "2026-12-20T09:44:00Z"),
      event("b", "2026-12-20T09:43:00Z", { actor: ana }),
      event("a", "2026-12-20T09:42:00Z"),
    ]);
    expect(entries).toHaveLength(3);
  });

  it("keeps created, deleted and restored on their own", () => {
    const entries = groupActivity([
      event("b", "2026-12-20T09:44:00Z"),
      event("a", "2026-12-20T09:43:00Z", { standalone: true }),
    ]);
    expect(entries).toHaveLength(2);
    const reversed = groupActivity([
      event("b", "2026-12-20T09:44:00Z", { standalone: true }),
      event("a", "2026-12-20T09:43:00Z"),
    ]);
    expect(reversed).toHaveLength(2);
  });

  it("returns no entries for no events", () => {
    expect(groupActivity([])).toEqual([]);
  });
});

describe("groupByDay", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  const entries = groupActivity([
    event("today-2", "2026-12-21T10:00:00Z", { actor: ana }),
    event("today-1", "2026-12-21T01:00:00Z"),
    event("yesterday", "2026-12-20T15:00:00Z", { actor: ana }),
    event("older", "2026-12-10T15:00:00Z"),
  ]);

  it("heads the days Today, Yesterday and then by date", () => {
    const days = groupByDay(entries, now, "UTC");
    expect(days.map((day) => day.kind)).toEqual(["today", "yesterday", "date"]);
    expect(days.map((day) => day.key)).toEqual(["2026-12-21", "2026-12-20", "2026-12-10"]);
    expect(days[0]?.entries.map((entry) => entry.id)).toEqual(["today-2", "today-1"]);
  });

  it("splits days in the viewer's time zone, not UTC", () => {
    // 2026-12-20T15:00Z is already the 21st in Tokyo.
    const days = groupByDay(entries, now, "Asia/Tokyo");
    expect(days[0]?.kind).toBe("today");
    expect(days[0]?.entries.map((entry) => entry.id)).toEqual(["today-2", "today-1", "yesterday"]);
  });

  it("finds yesterday across a month boundary", () => {
    const days = groupByDay(groupActivity([event("a", "2026-11-30T10:00:00Z")]), Date.parse("2026-12-01T09:00:00Z"), "UTC");
    expect(days[0]?.kind).toBe("yesterday");
  });

  it("returns nothing for no entries", () => {
    expect(groupByDay([], now, "UTC")).toEqual([]);
  });
});

describe("dayKey", () => {
  it("is the calendar date in the given zone", () => {
    expect(dayKey("2026-12-20T20:00:00Z", "UTC")).toBe("2026-12-20");
    expect(dayKey("2026-12-20T20:00:00Z", "Asia/Tokyo")).toBe("2026-12-21");
  });
});

describe("pageEntries", () => {
  const items = Array.from({ length: 45 }, (_, index) => index);

  it("shows the latest ten first and counts what is folded away", () => {
    const { visible, remaining } = pageEntries(items, ACTIVITY_INITIAL);
    expect(visible).toHaveLength(10);
    expect(visible[0]).toBe(0);
    expect(remaining).toBe(35);
  });

  it("adds twenty at a time", () => {
    const second = pageEntries(items, ACTIVITY_INITIAL + ACTIVITY_STEP);
    expect(second.visible).toHaveLength(30);
    expect(second.remaining).toBe(15);
    const third = pageEntries(items, ACTIVITY_INITIAL + 2 * ACTIVITY_STEP);
    expect(third.visible).toHaveLength(45);
    expect(third.remaining).toBe(0);
  });

  it("has nothing folded when ten or fewer exist", () => {
    expect(pageEntries([1, 2, 3], ACTIVITY_INITIAL)).toEqual({ visible: [1, 2, 3], remaining: 0 });
  });
});
