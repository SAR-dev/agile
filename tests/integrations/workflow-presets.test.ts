import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { AUTOMATION_RECIPES } from "@/lib/automations/recipes";
import { createRule } from "@/lib/automations/service";
import { createIntegrationEndpoint } from "@/lib/integrations/endpoints";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { signPayload } from "@/lib/webhooks/service";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup(...recipeIds: string[]) {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: owner.id, role: "owner" }).catch(() => undefined);
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  for (const id of recipeIds) {
    const recipe = AUTOMATION_RECIPES.find((item) => item.id === id);
    if (!recipe) throw new Error(`no recipe ${id}`);
    await createRule(ctx, workspace.id, {
      name: id,
      trigger: recipe.trigger as never,
      conditions: recipe.conditions,
      actions: recipe.actions as never,
    });
  }
  const endpoint = await createIntegrationEndpoint(ctx, workspace.id, { provider: "github", name: "Repo" });
  const ticket = await create(ctx, workspace.id, { projectKey: "ENG", title: "Preset", type: "task" });
  let delivery = 0;
  const pr = async (number: number, action: string, extra: Record<string, unknown> = {}) => {
    const body = JSON.stringify({
      action,
      pull_request: {
        id: number,
        number,
        title: `${ticket.key} part ${number}`,
        state: "open",
        head: { ref: "topic" },
        user: { login: "dev" },
        ...extra,
      },
      repository: { full_name: "x/y" },
    });
    const headers = { "x-hub-signature-256": `sha256=${signPayload(endpoint.secret, body)}`, "x-github-delivery": `p-${++delivery}` };
    const request = new Request("http://localhost/api/integrations/github", { method: "POST", headers, body });
    expect((await POST(request, { params: Promise.resolve({ provider: "github" }) })).status).toBe(200);
  };
  const status = async () => (await getByKey(ctx, workspace.id, ticket.key)).status;
  return { pr, status };
}

const merged = { state: "closed", merged: true };

beforeEach(async () => {
  await resetTestDb();
});

describe("Git workflow presets", () => {
  it("skips drafts, then moves the ticket once the draft is ready", async () => {
    const s = await setup("pr-opened-progress", "pr-ready-progress");
    const before = await s.status();
    await s.pr(1, "opened", { draft: true });
    expect(await s.status()).toBe(before);
    await s.pr(1, "ready_for_review", { draft: false });
    expect(await s.status()).toBe("in_progress");
  });

  it("waits for the last open pull request before moving to Done, and does not move back", async () => {
    const s = await setup("pr-merged-done", "pr-opened-progress");
    await s.pr(1, "opened");
    await s.pr(2, "opened", { draft: true });
    await s.pr(1, "closed", merged);
    expect(await s.status()).toBe("in_progress");
    await s.pr(2, "closed", merged);
    expect(await s.status()).toBe("done");
    await s.pr(3, "opened");
    expect(await s.status()).toBe("done");
  });
});
