import { describe, expect, it } from "vitest";
import { assignLanes, VISIBLE_LANES } from "@/lib/day-plan/lanes";

const block = (id: string, startMinute: number, endMinute: number, running = false) => ({ id, startMinute, endMinute, running });

describe("assignLanes", () => {
  it("reuses a free lane", () => {
    const lanes = assignLanes([block("a", 0, 60), block("b", 30, 90), block("c", 60, 120)]);
    expect([lanes.get("a"), lanes.get("b"), lanes.get("c")]).toEqual([0, 1, 0]);
  });

  it("packs by drawn width, so very short blocks never overlap", () => {
    const lanes = assignLanes([block("a", 100, 101), block("b", 102, 103)]);
    expect(lanes.get("a")).not.toBe(lanes.get("b"));
  });

  it("keeps running timers and longer blocks visible when there are too many", () => {
    const lanes = assignLanes([block("short", 0, 30), block("medium", 1, 200), block("long", 2, 600), block("running", 3, 20, true)]);
    expect(lanes.get("short")).toBeGreaterThanOrEqual(VISIBLE_LANES);
    for (const id of ["medium", "long", "running"]) expect(lanes.get(id)).toBeLessThan(VISIBLE_LANES);
  });
});
