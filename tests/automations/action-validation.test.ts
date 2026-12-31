import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkActionValues, validateActionRefs } from "@/lib/automations/action-validation";
import { AUTOMATION_ACTION_TYPES } from "@/lib/automations/normalize";
import type { AutomationAction } from "@/lib/automations/service";
import { ValidationError } from "@/lib/errors";
import { ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => ({ db: (await import("../factories/test-db")).testDb }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const UUID = "123e4567-e89b-42d3-a456-426614174000";
const bad = (action: Record<string, unknown>, field: string) =>
  expect(() => checkActionValues(action as AutomationAction, 0)).toThrow(`Action 1 (${action.type}) has a missing or invalid ${field}`);
const ok = (action: Record<string, unknown>) => expect(() => checkActionValues(action as AutomationAction, 0)).not.toThrow();

beforeEach(async () => {
  await resetTestDb();
});

describe("checkActionValues", () => {
  it("accepts every valid action shape without throwing", () => {
    for (const type of AUTOMATION_ACTION_TYPES) {
      const action: Record<string, unknown> = { type };
      if (type === "set_field") Object.assign(action, { field: "title", value: "Valid title" });
      if (type === "add_label" || type === "remove_label") action.label = "regression";
      if (type === "notify") Object.assign(action, { to: "assignee", message: "Please review" });
      if (type === "send_chat_message") Object.assign(action, { subscriptionId: UUID, message: "Shipped" });
      if (type === "link_ticket") Object.assign(action, { targetKey: "ENG-12", source: "trigger", relation: "relates to" });
      if (type === "create_ticket")
        Object.assign(action, {
          ticketType: "task",
          title: "Follow up",
          description: "Details",
          priority: "medium",
          assigneeId: "reporter",
          asSubtask: false,
        });
      ok(action);
    }
  });

  it("reports the exact invalid setting for every set_field value rule", () => {
    bad({ type: "set_field", field: "title", value: "" }, "value");
    bad({ type: "set_field", field: "title", value: "t".repeat(256) }, "value");
    ok({ type: "set_field", field: "title", value: "Valid" });
    bad({ type: "set_field", field: "description", value: "x".repeat(20001) }, "value");
    ok({ type: "set_field", field: "description", value: null });
    bad({ type: "set_field", field: "startDate", value: "2026-99-99" }, "value");
    ok({ type: "set_field", field: "startDate", value: "2026-12-29" });
    bad({ type: "set_field", field: "estimate", value: -1 }, "value");
    bad({ type: "set_field", field: "estimate", value: Number.NaN }, "value");
    bad({ type: "set_field", field: "estimate", value: 100000 }, "value");
    ok({ type: "set_field", field: "estimate", value: 5 });
  });

  it("checks label, notify, chat and link_ticket value limits", () => {
    bad({ type: "add_label", label: "" }, "label");
    bad({ type: "remove_label", label: "x".repeat(256) }, "label");
    bad({ type: "notify", to: "not-a-target", message: "hi" }, "to");
    bad({ type: "notify", to: "assignee", message: "x".repeat(2001) }, "message");
    bad({ type: "send_chat_message", subscriptionId: "bad", message: "hi" }, "subscriptionId");
    bad({ type: "send_chat_message", subscriptionId: UUID, message: "" }, "message");
    bad({ type: "link_ticket", targetKey: "bad-key" }, "targetKey");
    bad({ type: "link_ticket", targetKey: "ENG-1", source: "unknown" }, "source");
    bad({ type: "link_ticket", targetKey: "ENG-1", relation: "unknown" }, "relation");
  });

  it("checks every create_ticket field limit", () => {
    const base = { type: "create_ticket", ticketType: "task", title: "Follow up" };
    bad({ ...base, ticketType: "" }, "ticketType");
    bad({ ...base, title: "" }, "title");
    bad({ ...base, description: "x".repeat(20001) }, "description");
    bad({ ...base, priority: "urgent" }, "priority");
    bad({ ...base, assigneeId: "someone" }, "assigneeId");
    bad({ ...base, asSubtask: "yes" }, "asSubtask");
    ok({ ...base, priority: "high", assigneeId: UUID, asSubtask: true });
    ok({ ...base, assigneeId: "assignee" });
  });
});

describe("validateActionRefs", () => {
  it("rejects create_ticket whose ticket type parentRule conflicts with asSubtask", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createProject({ workspaceId: workspace.id, key: "ENG" });
    await ensureDefaultTypes(workspace.id);
    await expect(validateActionRefs(workspace.id, [{ type: "create_ticket", ticketType: "subtask", title: "Child" }])).rejects.toThrow(
      "Subtask tickets must be created under the trigger ticket",
    );
    await expect(
      validateActionRefs(workspace.id, [{ type: "create_ticket", ticketType: "epic", title: "Epic", asSubtask: true }]),
    ).rejects.toThrow("Epic tickets cannot be created under another ticket");
  });

  it("rejects chat messages for non-owners", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });
    await expect(
      validateActionRefs(workspace.id, [{ type: "send_chat_message", subscriptionId: UUID, message: "hi" }], false),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
