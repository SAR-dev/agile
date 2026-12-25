// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type ContextTicket, extractMentionedKeys, formatProjectContext } from "@/lib/ai/project-context";

function makeTicket(overrides: Partial<ContextTicket> & { key: string }): ContextTicket {
  return {
    title: `Title for ${overrides.key}`,
    type: "task",
    status: "open",
    priority: "medium",
    assigneeName: "Alice",
    points: 2,
    blocked: false,
    sprintId: null,
    ...overrides,
  };
}

describe("extractMentionedKeys", () => {
  it("extracts up to 3 unique keys belonging only to the target project", () => {
    const keys = extractMentionedKeys("Check eng-1, ENG-1, OTHER-9, ENG-2, ENG-3, and ENG-4.", "ENG");
    expect(keys).toEqual(["ENG-1", "ENG-2", "ENG-3"]);
  });

  it("escapes regex metacharacters in project keys", () => {
    expect(extractMentionedKeys("See A.B-12 and AXB-12", "A.B")).toEqual(["A.B-12"]);
  });
});

describe("formatProjectContext", () => {
  it("orders mentioned, comments, blocked, active sprint, priority, done, and wiki within the cap", () => {
    const result = formatProjectContext({
      project: { key: "ENG", name: "Engineering", description: "Core platform" },
      activeSprint: {
        id: "s1",
        name: "Sprint 1",
        startDate: null,
        endDate: "2026-12-31",
        goal: "Ship chat",
        completedPoints: 5,
        totalPoints: 10,
        incompleteCount: 2,
      },
      totalOpen: 4,
      openTickets: [
        makeTicket({ key: "ENG-4", priority: "low" }),
        makeTicket({ key: "ENG-3", priority: "high" }),
        makeTicket({ key: "ENG-2", priority: "low", sprintId: "s1" }),
        makeTicket({ key: "ENG-1", priority: "lowest", blocked: true }),
      ],
      doneSprintTickets: [{ key: "ENG-10", title: "Finished task" }],
      mentioned: [makeTicket({ key: "ENG-1", description: "Detailed context" })],
      commentsByTicket: {
        "ENG-1": [{ authorName: "Bob", createdAt: "2026-12-20T10:00:00Z", body: "Pinned note", pinned: true }],
      },
      wikiPages: [{ title: "Runbook", spaceKey: "OPS", excerpt: "How to deploy" }],
    });

    expect(result.omitted).toBe(0);
    expect(result.context).toContain("ends 2026-12-31");
    expect(result.context).not.toContain("null");
    expect(result.context).toContain("Detailed context");
    expect(result.context).toContain("Bob (2026-12-20) [pinned]: Pinned note");
    expect(result.context).toContain("Recent accessible workspace wiki pages");
    expect(result.context).toContain("[OPS] Runbook — How to deploy");

    const openIdx = result.context.indexOf("Open tickets (key");
    const list = result.context.slice(openIdx);
    const pos = (k: string) => list.indexOf(`- ${k}:`);
    expect(pos("ENG-1")).toBeLessThan(pos("ENG-2"));
    expect(pos("ENG-2")).toBeLessThan(pos("ENG-3"));
    expect(pos("ENG-3")).toBeLessThan(pos("ENG-4"));
  });

  it("reports omitted count and per-assignee totals matching only the tickets kept under the cap", () => {
    const openTickets = Array.from({ length: 40 }, (_, i) =>
      makeTicket({
        key: `ENG-${i + 1}`,
        title: `Long ticket title ${i + 1} ${"x".repeat(40)}`,
        assigneeName: i < 3 ? "Alice" : "Bob",
        points: 3,
      }),
    );

    const result = formatProjectContext({
      project: { key: "ENG", name: "Engineering", description: null },
      activeSprint: null,
      totalOpen: 40,
      openTickets,
      doneSprintTickets: [],
      mentioned: [],
      commentsByTicket: {},
      wikiPages: [],
      cap: 900,
    });

    expect(result.context.length).toBeLessThanOrEqual(900);
    expect(result.omitted).toBeGreaterThan(0);
    const shown = 40 - result.omitted;
    expect(result.context).toContain(`Note: showing ${shown} of 40 open tickets; per-assignee figures cover only those shown.`);
  });
});
