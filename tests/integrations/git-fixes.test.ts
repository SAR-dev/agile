import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { db } from "@/db/index";
import { ticketDevLinks } from "@/db/schema/api";
import { createRule } from "@/lib/automations/service";
import * as devLinks from "@/lib/devlinks/service";
import { listIntegrationDeliveries } from "@/lib/integrations/delivery-log";
import { createIntegrationEndpoint } from "@/lib/integrations/endpoints";
import { normalizeEvent } from "@/lib/integrations/normalize";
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

const pr = (action: string, extra: Record<string, unknown> = {}, sha = "aaa") => ({
  action,
  repository: { full_name: "x/y" },
  pull_request: { id: 1, number: 1, title: "Fix ENG-1", state: "open", head: { ref: "fix", sha }, ...extra },
});
const run = (name: string, conclusion: string, sha = "aaa") => ({
  action: "completed",
  repository: { full_name: "x/y" },
  check_run: {
    name,
    conclusion,
    head_sha: sha,
    check_suite: { id: 9, head_branch: "fix" },
    pull_requests: [{ id: 1, number: 1, head: { ref: "fix", sha } }],
  },
});
const mr = (action: string, state = "opened", extra: Record<string, unknown> = {}) => ({
  object_kind: "merge_request",
  project: { path_with_namespace: "x/y" },
  object_attributes: { iid: 2, title: "Fix ENG-1", state, action, source_branch: "fix", last_commit: { id: "aaa" }, ...extra },
});

async function setup() {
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
  const ticket = await create(ctx, workspace.id, { projectKey: "ENG", title: "T", type: "task", status: "in_progress" });
  const github = await createIntegrationEndpoint(ctx, workspace.id, { provider: "github", name: "GH" });
  const gitlab = await createIntegrationEndpoint(ctx, workspace.id, { provider: "gitlab", name: "GL" });
  let n = 0;
  const send = (provider: "github" | "gitlab", payload: unknown) => {
    const body = JSON.stringify(payload);
    n += 1;
    const headers: Record<string, string> =
      provider === "github"
        ? { "x-hub-signature-256": `sha256=${signPayload(github.secret, body)}`, "x-github-delivery": `d${n}` }
        : { "x-gitlab-token": gitlab.secret, "x-gitlab-event-uuid": `d${n}` };
    const request = new Request(`http://localhost/api/integrations/${provider}`, { method: "POST", headers, body });
    return POST(request, { params: Promise.resolve({ provider }) });
  };
  const links = () => devLinks.listDevLinks(ctx, workspace.id, ticket.key);
  const status = async () => (await getByKey(ctx, workspace.id, ticket.key)).status;
  return { ctx, workspace, ticket, github, send, links, status };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetTestDb();
});

describe("normalization fixes", () => {
  it("only the merge itself is merged, and GitLab reopen is opened", () => {
    expect(normalizeEvent("github", pr("closed", { merged: true, state: "closed" }))?.action).toBe("merged");
    expect(normalizeEvent("github", pr("labeled", { merged: true, state: "closed" }))?.action).toBe("synchronized");
    expect(normalizeEvent("gitlab", mr("merge", "merged"))?.action).toBe("merged");
    expect(normalizeEvent("gitlab", mr("update", "merged"))?.action).toBe("synchronized");
    expect(normalizeEvent("gitlab", mr("reopen"))?.action).toBe("opened");
  });
});

describe("receiver", () => {
  it("leaves a reopened ticket alone on later events of a merged PR", async () => {
    const s = await setup();
    await createRule(s.ctx, s.workspace.id, {
      name: "done",
      trigger: "pr.merged",
      conditions: [],
      actions: [{ type: "set_status", status: "done" }],
    });
    await s.send("github", pr("labeled", { merged: true, state: "closed" }));
    expect(await s.status()).toBe("in_progress");
  });

  it("keeps a failure until that check passes or new commits arrive", async () => {
    const s = await setup();
    const checks = async () => (await s.links())[0]?.detail?.checks;
    await s.send("github", pr("opened"));
    await s.send("github", run("test", "failure"));
    await s.send("github", run("lint", "success"));
    await s.send("github", pr("labeled"));
    expect(await checks()).toBe("failed");
    expect((await s.links())[0]?.title).toBe("Fix ENG-1");
    await s.send("github", run("test", "success"));
    expect(await checks()).toBe("passed");
    await s.send("github", pr("synchronize", {}, "bbb"));
    expect(await checks()).toBe("pending");
    await s.send("github", run("test", "failure", "aaa"));
    expect(await checks()).toBe("pending");
  });

  it("reads GitHub statuses and GitLab pipelines; commits have no result until then", async () => {
    const s = await setup();
    await s.send("github", { ref: "refs/heads/main", commits: [{ id: "c1", message: "ENG-1 x" }] });
    expect((await s.links())[0]?.state).toBe("unknown");
    await s.send("github", { sha: "c1", state: "success", context: "ci", branches: [] });
    expect((await s.links())[0]?.state).toBe("success");

    await createRule(s.ctx, s.workspace.id, {
      name: "failed",
      trigger: "pr.checks_failed",
      conditions: [],
      actions: [{ type: "set_status", status: "done" }],
    });
    await s.send("gitlab", mr("open"));
    const pipeline = (status: string) => ({
      object_kind: "pipeline",
      project: { path_with_namespace: "x/y" },
      object_attributes: { sha: "aaa", status, ref: "fix", source: "push" },
    });
    const gitlabLink = async () => (await s.links()).find((link) => link.provider === "gitlab");
    await s.send("gitlab", pipeline("failed"));
    expect((await gitlabLink())?.detail?.checks).toBe("failed");
    // Matched by commit sha even though nothing in the payload names the ticket.
    expect(await s.status()).toBe("done");
    await s.send("gitlab", pipeline("success"));
    expect((await gitlabLink())?.detail?.checks).toBe("passed");
  });

  it("answers with an error when saving fails and accepts the redelivery", async () => {
    const s = await setup();
    vi.spyOn(devLinks, "upsertDevLink").mockRejectedValueOnce(new Error("db down"));
    const request = () => {
      const body = JSON.stringify(pr("opened"));
      const headers = { "x-hub-signature-256": `sha256=${signPayload(s.github.secret, body)}`, "x-github-delivery": "same" };
      return POST(new Request("http://localhost/api/integrations/github", { method: "POST", headers, body }), {
        params: Promise.resolve({ provider: "github" }),
      });
    };
    await expect(request()).rejects.toThrow("db down");
    expect((await request()).status).toBe(200);
    expect(await s.links()).toHaveLength(1);
    const log = await listIntegrationDeliveries(s.ctx, s.workspace.id);
    expect(log.map((d) => d.outcome).sort()).toEqual(["failed", "processed"]);
  });

  it("keeps a removed link removed and stops its automations", async () => {
    const s = await setup();
    await s.send("github", pr("opened"));
    const [link] = await s.links();
    await devLinks.removeDevLink(s.ctx, s.workspace.id, s.ticket.key, link?.id ?? "");
    await createRule(s.ctx, s.workspace.id, {
      name: "done",
      trigger: "pr.merged",
      conditions: [],
      actions: [{ type: "set_status", status: "done" }],
    });
    await s.send("github", pr("closed", { merged: true, state: "closed" }));
    await s.send("github", run("test", "failure"));
    expect(await s.links()).toEqual([]);
    expect(await s.status()).toBe("in_progress");
    const rows = await db
      .select()
      .from(ticketDevLinks)
      .where(and(eq(ticketDevLinks.ticketId, s.ticket.id)));
    expect(rows).toHaveLength(1);
  });
});
