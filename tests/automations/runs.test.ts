import { beforeEach, describe, expect, it, vi } from "vitest";
import { dryRunConditions, listAutomationRuns } from "@/lib/automations/runs";
import { createRule } from "@/lib/automations/service";
import { ForbiddenError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { archiveStatus, createStatus } from "@/lib/workspaces/statuses";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { owner, member, workspace, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member") };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("automation runs + dry run (A11b)", () => {
  it("records successful and failed executions with the ticket key", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Bugs are high priority",
      trigger: "ticket.created",
      conditions: [{ field: "type", op: "eq", value: "bug" }],
      actions: [{ type: "set_field", field: "priority", value: "highest" }],
    });
    const gone = await createStatus(s.ownerCtx, s.workspace.id, { name: "Gone", category: "doing" });
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Broken status",
      trigger: "ticket.created",
      conditions: [{ field: "type", op: "eq", value: "bug" }],
      actions: [{ type: "set_status", status: gone.key }],
    });
    await archiveStatus(s.ownerCtx, s.workspace.id, gone.id);

    const bug = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Buggy", type: "bug" });
    expect(bug.priority).toBe("highest");

    const runs = await listAutomationRuns(s.ownerCtx, s.workspace.id);
    expect(runs).toHaveLength(2);
    const byName = new Map(runs.map((run) => [run.ruleName, run]));
    expect(byName.get("Bugs are high priority")).toMatchObject({ status: "succeeded", ticketKey: bug.key, trigger: "ticket.created" });
    expect(byName.get("Broken status")?.status).toBe("failed");
    const failedDetail = byName.get("Broken status")?.detail.actions as { ok: boolean }[] | undefined;
    expect(failedDetail?.[0]?.ok).toBe(false);

    await expect(listAutomationRuns(s.memberCtx, s.workspace.id)).resolves.toHaveLength(0);
  });

  it("dry-runs conditions against current tickets without executing", async () => {
    const s = await setup();
    await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Buggy", type: "bug" });
    await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Tasky", type: "task", dueDate: "2026-12-20" });
    await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Later task", type: "task", dueDate: "2027-01-10" });

    const byType = await dryRunConditions(s.ownerCtx, s.workspace.id, [{ field: "type", op: "eq", value: "bug" }]);
    expect(byType).toMatchObject({ matched: 1, total: 3, skippedCustom: false });
    expect(byType.sample[0]?.title).toBe("Buggy");

    const before = await dryRunConditions(s.ownerCtx, s.workspace.id, [{ field: "dueDate", op: "before", value: "2027-01-01" }]);
    expect(before.matched).toBe(1);
    expect(before.sample[0]?.title).toBe("Tasky");

    const custom = await dryRunConditions(s.ownerCtx, s.workspace.id, [{ field: "custom:severity", op: "eq", value: "High" }]);
    expect(custom.skippedCustom).toBe(true);

    await expect(dryRunConditions(s.memberCtx, s.workspace.id, [])).rejects.toBeInstanceOf(ForbiddenError);
  });
});
