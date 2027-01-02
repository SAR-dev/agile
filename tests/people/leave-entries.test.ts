import { describe, expect, it } from "vitest";
import { LEAVE_ID_PREFIX, leaveEntry, withLeave } from "@/lib/people/leave-entries";

describe("leave entries", () => {
  it("builds a muted calendar chip with a stable id prefix", () => {
    expect(leaveEntry("2027-02-01", "Away")).toEqual({
      id: `${LEAVE_ID_PREFIX}2027-02-01`,
      label: "Away",
      kind: "meeting",
      muted: true,
    });
  });

  it("prepends leave chips ahead of a day's meetings and leaves other days intact", () => {
    const days = [
      { date: "2027-02-01", entries: [{ id: "m1", label: "Standup", kind: "meeting" as const }] },
      { date: "2027-02-02", entries: [] },
    ];
    const result = withLeave(days, ["2027-02-02", "2027-02-01"], "Out of office");
    expect(result.map((day) => day.date)).toEqual(["2027-02-01", "2027-02-02"]);
    expect(result[0]?.entries?.[0]?.label).toBe("Out of office");
    expect(result[0]?.entries?.[1]?.id).toBe("m1");
    expect(result[1]?.entries?.map((entry) => entry.label)).toEqual(["Out of office"]);
    // Pure: does not mutate the input.
    expect(days[0]?.entries).toHaveLength(1);
    expect(days[1]?.entries).toEqual([]);
  });
});
