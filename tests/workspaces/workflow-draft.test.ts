import { describe, expect, it } from "vitest";
import { boardColumns } from "@/lib/workspaces/board-columns";
import { mergeStatusOrders } from "@/lib/workspaces/merge-status-orders";
import { addStatus, hasEdge, moveStatus, removeStatus, setConditions, setEdge, tidyConditions } from "@/lib/workspaces/workflow-draft";

const empty = { name: "Flow", statusIds: ["a"], transitions: [] };

describe("workflow draft", () => {
  it("adds, limits and removes statuses and moves", () => {
    let draft = addStatus(empty, "b");
    expect(hasEdge(draft, null, "b")).toBe(true);
    draft = setEdge(draft, "b", "a", true);
    draft = setConditions(draft, "b", "a", { who: ["owner"] });
    expect(draft.transitions.find((edge) => edge.fromStatusId === "b")?.conditions).toEqual({ who: ["owner"] });
    expect(moveStatus(draft, "b", -1, new Set(["a", "b"])).statusIds).toEqual(["b", "a"]);
    expect(moveStatus(draft, "a", -1, new Set(["a", "b"]))).toBe(draft);
    expect(removeStatus(draft, "b")).toEqual(empty);
  });

  it("stores no empty condition groups", () => {
    expect(tidyConditions({ who: [], must: { requiredFields: [], subtasksDone: false }, after: [] })).toEqual({});
  });
});

describe("board columns", () => {
  it("merges orders and never hides a held status", () => {
    expect(mergeStatusOrders([["a", "c"], ["a", "b", "c"], ["d"]])).toEqual(["d", "a", "b", "c"]);
    const statuses = ["a", "b", "c"].map((id) => ({ id, key: id }));
    expect(boardColumns(statuses, ["a", "c"], [{ status: "b" }]).map((status) => status.id)).toEqual(["a", "b", "c"]);
    expect(boardColumns(statuses, [], []).map((status) => status.id)).toEqual(["a", "b", "c"]);
  });
});
