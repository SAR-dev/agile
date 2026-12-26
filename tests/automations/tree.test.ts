import { describe, expect, it } from "vitest";
import { blockConditions, conditionLeaves, flattenActions, isGroup } from "@/lib/automations/tree";

describe("tree helpers", () => {
  it("isGroup detects any-groups", () => {
    expect(isGroup({ any: [] })).toBe(true);
    expect(isGroup({ field: "x", op: "eq", value: 1 } as any)).toBe(false);
  });

  it("conditionLeaves flattens groups", () => {
    const leaf = { field: "priority", op: "eq", value: "high" } as any;
    const group = { any: [leaf] };
    expect(conditionLeaves([group, leaf])).toEqual([leaf, leaf]);
  });

  it("flattenActions includes block contents", () => {
    const inner = { type: "add_comment", body: "hi" };
    const actions = [{ type: "if", conditions: [], then: [inner], else: [] }];
    expect(flattenActions(actions as any)).toEqual([{ type: "if", conditions: [], then: [inner], else: [] }, inner]);
  });

  it("blockConditions collects if conditions", () => {
    const cond = { field: "priority", op: "eq", value: "high" };
    const actions = [{ type: "if", conditions: [cond], then: [], else: [] }];
    expect(blockConditions(actions as any)).toEqual([cond]);
  });
});
