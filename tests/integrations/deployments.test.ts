import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { db } from "@/db/index";
import { ticketDevLinks } from "@/db/schema/api";
import { cardStatusByTicket } from "@/lib/devlinks/card-status";
import { listCardGitStatus, removeDevLink } from "@/lib/devlinks/service";
import { createIntegrationEndpoint } from "@/lib/integrations/endpoints";
import { normalizeEvent } from "@/lib/integrations/normalize";
import type { IntegrationProvider } from "@/lib/integrations/providers";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { signPayload } from "@/lib/webhooks/service";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const SHA = "a".repeat(40);
const MERGE = "b".repeat(40);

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
  const secrets = new Map<IntegrationProvider, string>();
  for (const provider of ["github", "gitlab", "generic"] as const) {
    secrets.set(provider, (await createIntegrationEndpoint(ctx, workspace.id, { provider, name: provider })).secret);
  }
  const first = await create(ctx, workspace.id, { projectKey: "ENG", title: "First", type: "task" });
  const second = await create(ctx, workspace.id, { projectKey: "ENG", title: "Second", type: "task" });
  let delivery = 0;
  const send = async (provider: IntegrationProvider, payload: Record<string, unknown>, deliveryId: string | null = `d-${++delivery}`) => {
    const body = JSON.stringify(payload);
    const secret = secrets.get(provider) ?? "";
    const idHeader = { github: "x-github-delivery", gitlab: "x-gitlab-event-uuid", generic: "x-agile-delivery-id" }[provider];
    const headers: Record<string, string> =
      provider === "github"
        ? { "x-hub-signature-256": `sha256=${signPayload(secret, body)}` }
        : provider === "gitlab"
          ? { "x-gitlab-token": secret }
          : { "x-agile-signature": `sha256=${signPayload(secret, body)}` };
    if (deliveryId) headers[idHeader] = deliveryId;
    const request = new Request(`http://localhost/api/integrations/${provider}`, { method: "POST", headers, body });
    const response = await POST(request, { params: Promise.resolve({ provider }) });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  const deployments = async (ticketId: string) =>
    (await db.select().from(ticketDevLinks).where(eq(ticketDevLinks.ticketId, ticketId))).filter((link) => link.kind === "deployment");
  return { ctx, workspace, first, second, send, deployments };
}

const pr = (extra: Record<string, unknown> = {}, action = "opened") => ({
  action,
  pull_request: {
    id: 1,
    number: 1,
    title: "ENG-1 change",
    state: "open",
    head: { ref: "topic", sha: SHA },
    user: { login: "author" },
    merge_commit_sha: MERGE,
    ...extra,
  },
  repository: { full_name: "x/y" },
});

const githubDeploy = (state: string, sha = SHA, at = "2026-12-01T10:00:00Z", ref = sha) => ({
  action: "created",
  deployment_status: { state, environment: "production", updated_at: at, log_url: "https://ci.example.com/1" },
  deployment: { id: 7, sha, ref },
  repository: { full_name: "x/y" },
  check_run: { conclusion: null },
});

const generic = (extra: Record<string, unknown> = {}) => ({
  type: "deployment",
  environment: "staging",
  status: "success",
  sha: SHA,
  ...extra,
});

beforeEach(async () => {
  await resetTestDb();
});

describe("deployments", () => {
  it("links by PR head and by merge commit, and keeps one link per deployment", async () => {
    const { first, send, deployments } = await setup();
    await send("github", pr());
    await send("github", githubDeploy("in_progress"));
    await send("github", githubDeploy("success", SHA, "2026-12-01T10:05:00Z"));
    // Late delivery of an older status.
    await send("github", githubDeploy("in_progress", SHA, "2026-12-01T10:01:00Z"));
    expect(await deployments(first.id)).toMatchObject([{ state: "success", title: "production", url: "https://ci.example.com/1" }]);
  });

  it("ignores the test merge commit of an open PR but matches the real one", async () => {
    const { first, send, deployments } = await setup();
    await send("github", pr());
    await send("github", githubDeploy("success", MERGE));
    expect(await deployments(first.id)).toHaveLength(0);
    await send("github", pr({ merged: true, state: "closed" }, "closed"));
    await send("github", githubDeploy("success", MERGE));
    expect(await deployments(first.id)).toHaveLength(1);
  });

  it("matches a GitLab deployment by short sha and by branch", async () => {
    const { first, send, deployments } = await setup();
    await send("gitlab", {
      object_kind: "push",
      ref: "refs/heads/release",
      after: SHA,
      project: { path_with_namespace: "x/y" },
      commits: [{ id: SHA, message: "ENG-1 fix" }],
    });
    await send("gitlab", {
      object_kind: "deployment",
      status: "failed",
      status_changed_at: "2026-12-01 10:00:00 +0200",
      deployment_id: 3,
      environment: "staging",
      short_sha: SHA.slice(0, 8),
      project: { path_with_namespace: "x/y" },
    });
    expect(await deployments(first.id)).toMatchObject([{ state: "failed", detail: { environment: "staging" } }]);
  });

  it("accepts a generic deployment once, matching named keys and commits", async () => {
    const { first, second, send, deployments } = await setup();
    await send("github", pr());
    const payload = generic({ ticketKeys: ["eng-2", "ENG-99"] });
    expect((await send("generic", payload, "run-1")).body).toMatchObject({ linked: 2, skipped: 1 });
    expect((await send("generic", payload, "run-1")).body).toMatchObject({ deduplicated: true });
    expect(await deployments(first.id)).toHaveLength(1);
    expect(await deployments(second.id)).toHaveLength(1);
  });

  it("rejects a generic deployment without a delivery ID or full sha, and lets the fix through", async () => {
    const { send } = await setup();
    expect((await send("generic", generic(), null)).status).toBe(400);
    expect((await send("generic", generic({ sha: "abc1234" }), "run-2")).status).toBe(400);
    expect((await send("generic", generic(), "run-2")).body).not.toHaveProperty("deduplicated");
    expect((await send("generic", { hello: "world" })).body).toMatchObject({ matched: 0 });
  });

  it("does not match through an unlinked PR or bring back an unlinked deployment", async () => {
    const { ctx, workspace, first, send, deployments } = await setup();
    await send("github", pr());
    await send("github", githubDeploy("in_progress"));
    const [link] = await deployments(first.id);
    await removeDevLink(ctx, workspace.id, "ENG-1", link?.id ?? "");
    await send("github", githubDeploy("success", SHA, "2026-12-01T11:00:00Z"));
    expect(await deployments(first.id)).toMatchObject([{ state: "active" }]);
    expect((await deployments(first.id))[0]?.removedAt).not.toBeNull();
  });

  it("ignores inactive statuses and non-web URLs", () => {
    expect(normalizeEvent("github", githubDeploy("inactive"))).toBeNull();
    const payload = githubDeploy("success");
    payload.deployment_status.log_url = "javascript:alert(1)";
    expect(normalizeEvent("github", payload)?.deployment?.url).toBeNull();
  });
});

describe("board card status", () => {
  const row = (state: string, checks: string | null = null, review: string | null = null) => ({
    ticketId: "t",
    kind: "pr",
    state,
    checks,
    review,
  });
  const pick = (...rows: ReturnType<typeof row>[]) => cardStatusByTicket(rows).get("t");

  it("prefers failed checks, then requested changes, open, draft, merged", () => {
    expect(pick(row("merged"), row("draft"), row("open"))).toMatchObject({ state: "open", alert: null });
    expect(pick(row("open"), row("draft", null, "changes_requested"))).toMatchObject({ alert: "changes_requested" });
    expect(pick(row("open", null, "changes_requested"), row("draft", "failed"))).toMatchObject({ alert: "checks_failed" });
    expect(pick(row("merged", "failed"))).toMatchObject({ state: "merged", alert: null });
    expect(pick(row("closed", "failed"))).toBeUndefined();
  });

  it("loads only live PR links of the asked tickets", async () => {
    const { workspace, first, second, send } = await setup();
    await send("github", pr());
    const status = await listCardGitStatus(workspace.id, [first.id, second.id]);
    expect([...status]).toEqual([[first.id, { kind: "pr", state: "open", alert: null }]]);
  });
});
