import { describe, expect, it } from "vitest";
import { matchStatusKey } from "@/lib/automations/recipes";
import { missingStatuses } from "@/lib/automations/status-refs";
import { appendParagraphs } from "@/lib/tickets/description";
import { canMove, missingTransitionFields } from "@/lib/workspaces/transition-rules";

describe("canMove", () => {
  const rules = [{ typeKey: "bug", fromKey: "todo", toKey: "done" }];

  it("limits only the types that have rules, and always allows staying put", () => {
    expect(canMove(rules, "task", "todo", "in_progress")).toBe(true);
    expect(canMove(rules, "bug", "todo", "done")).toBe(true);
    expect(canMove(rules, "bug", "todo", "in_progress")).toBe(false);
    expect(canMove(rules, "bug", "done", "todo")).toBe(false);
    expect(canMove(rules, "bug", "done", "done")).toBe(true);
  });

  it("reads the missing fields only from a required-fields refusal", () => {
    expect(missingTransitionFields({ status: "transition_requires_fields", dueDate: "required" })).toEqual(["dueDate"]);
    expect(missingTransitionFields({ status: "transition_not_allowed" })).toEqual([]);
    expect(missingTransitionFields(undefined)).toEqual([]);
  });
});

describe("rule statuses", () => {
  it("finds a recipe status under either key style, else leaves it to the person", () => {
    expect(matchStatusKey("in_review", ["todo", "in-review"])).toBe("in-review");
    expect(matchStatusKey("in_progress", ["in_progress"])).toBe("in_progress");
    expect(matchStatusKey("in_review", ["todo"])).toBe("");
  });

  it("lists missing statuses from conditions and nested actions", () => {
    const rule = {
      trigger: "ticket.status_changed",
      conditions: [{ field: "status", op: "eq" as const, value: "gone" }],
      actions: [{ type: "for_each", target: "subtasks", actions: [{ type: "set_status", status: "old" }] }],
    };
    expect(missingStatuses(rule, ["todo"]).sort()).toEqual(["gone", "old"]);
    expect(missingStatuses(rule, ["gone", "old"])).toEqual([]);
    expect(missingStatuses({ ...rule, trigger: "webhook.received", actions: [] }, ["todo"])).toEqual([]);
  });
});

describe("appendParagraphs", () => {
  it("keeps an image-only description", () => {
    const image = { type: "image", attrs: { src: "/x.png" } };
    expect(appendParagraphs({ type: "doc", content: [image] }, "Why").content).toEqual([
      image,
      { type: "paragraph", content: [{ type: "text", text: "Why" }] },
    ]);
  });
});
