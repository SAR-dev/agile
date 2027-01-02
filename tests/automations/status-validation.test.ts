import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRule, updateRule } from "@/lib/automations/service";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { archiveStatus, createStatus } from "@/lib/workspaces/statuses";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => ({ db: (await import("../factories/test-db")).testDb }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

beforeEach(async () => {
  await resetTestDb();
});

describe("statuses named by a rule", () => {
  it("refuses unknown and archived ones on save, but lets a broken rule be paused", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const ctx = await loadCtxForUser(owner.id);
    const review = await createStatus(ctx, workspace.id, { name: "In review", category: "doing" });
    const input = (status: string) => ({
      name: "Review",
      trigger: "manual",
      conditions: [],
      actions: [{ type: "set_status", status }],
    });

    await expect(createRule(ctx, workspace.id, input("in_review"))).rejects.toThrow("Unknown or archived status: in_review");
    await expect(
      createRule(ctx, workspace.id, { ...input("done"), conditions: [{ field: "status", op: "eq", value: "nope" }] }),
    ).rejects.toThrow("Unknown or archived status: nope");

    const rule = await createRule(ctx, workspace.id, input(review.key));
    await archiveStatus(ctx, workspace.id, review.id);
    await expect(updateRule(ctx, workspace.id, rule.id, { actions: rule.actions })).rejects.toThrow("Unknown or archived status");
    await expect(updateRule(ctx, workspace.id, rule.id, { enabled: false })).resolves.toMatchObject({ enabled: false });
  });
});
