import { desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { db } from "@/db/index";
import { automationRuns } from "@/db/schema/api";
import { comments } from "@/db/schema/comments";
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

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: owner.id, role: "owner" }).catch(() => undefined);
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const endpoint = await createIntegrationEndpoint(ownerCtx, workspace.id, { provider: "github", name: "Main repo" });
  return { owner, workspace, ownerCtx, endpoint };
}

function signedRequest(secret: string, delivery: string, payload: Record<string, unknown>) {
  const body = JSON.stringify(payload);
  return new Request("http://localhost/api/integrations/github", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-hub-signature-256": `sha256=${signPayload(secret, body)}`,
      "x-github-delivery": delivery,
      "x-github-event": "pull_request",
    },
    body,
  });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("PR automation triggers (G6)", () => {
  it("moving a merged PR to Done via rule, recorded in the run log", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "PR merged → Done",
      trigger: "pr.merged",
      conditions: [],
      actions: [{ type: "set_status", status: "done" }],
    });
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Ship it", type: "task", status: "in_progress" });

    const payload = {
      action: "closed",
      pull_request: {
        id: 555,
        number: 3,
        title: `Ship ${ticket.key} now`,
        body: "",
        html_url: "https://github.com/x/y/pull/3",
        draft: false,
        merged: true,
        state: "closed",
        head: { ref: "ship" },
        user: { login: "dev" },
      },
      repository: { full_name: "x/y" },
    };
    const res = await POST(signedRequest(s.endpoint.secret, "g6-merged-1", payload), { params: Promise.resolve({ provider: "github" }) });
    expect(res.status).toBe(200);
    expect((await getByKey(s.ownerCtx, s.workspace.id, ticket.key)).status).toBe("done");

    const runs = await db
      .select()
      .from(automationRuns)
      .where(eq(automationRuns.trigger, "pr.merged"))
      .orderBy(desc(automationRuns.createdAt));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ ruleName: "PR merged → Done", status: "succeeded", ticketKey: ticket.key });
  });

  it("comments on checks_failed via rule actions as the rule creator", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Checks failed → comment",
      trigger: "pr.checks_failed",
      conditions: [],
      actions: [{ type: "add_comment", body: "Checks failed on the linked pull request — please take a look." }],
    });
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Flaky build", type: "task" });

    const payload = {
      action: "completed",
      check_run: {
        conclusion: "failure",
        pull_requests: [{ title: `Fix ${ticket.key}`, body: "", head: { ref: "fix" } }],
      },
    };
    const res = await POST(signedRequest(s.endpoint.secret, "g6-checks-1", payload), { params: Promise.resolve({ provider: "github" }) });
    expect(res.status).toBe(200);

    const rows = await db.select().from(comments).where(eq(comments.ticketId, ticket.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.bodyText).toContain("Checks failed");
    expect(rows[0]?.authorId).toBe(s.owner.id);
    const runs = await db.select().from(automationRuns).where(eq(automationRuns.trigger, "pr.checks_failed"));
    expect(runs).toHaveLength(1);
  });
});
