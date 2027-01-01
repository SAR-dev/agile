import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { listRules, updateRule } from "@/lib/automations/service";
import { createGitConnection, createRepositoryMapping, listRepositoryMappings } from "@/lib/integrations/connections";
import { DELIVERIES_KEPT, listIntegrationDeliveries, recordDelivery } from "@/lib/integrations/delivery-log";
import type { GitHttpClient, GitHttpRequest } from "@/lib/integrations/http";
import { repoHealth } from "@/lib/integrations/repo-health";
import { preparePullRequestRules } from "@/lib/integrations/status-rules";
import {
  listConnectionRepositories,
  removeGitConnection,
  removeRepositoryMapping,
  setupRepositoryWebhook,
  testRepositoryWebhook,
} from "@/lib/integrations/webhook-setup";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("@/lib/webhooks/url-guard", () => ({
  validateWebhookUrl: async (url: string) => ({ url, hostname: new URL(url).hostname, address: "93.184.216.34", family: 4 }),
}));

beforeEach(async () => {
  await resetTestDb();
});

const APP = "https://agile.example.com";

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const connection = await createGitConnection(ctx, workspace.id, {
    provider: "gitlab",
    name: "GL",
    baseUrl: "https://gitlab.example.com",
    token: "glpat",
  });
  const map = (repoFullName: string) =>
    createRepositoryMapping(ctx, workspace.id, { projectKey: "ENG", connectionId: connection.id, repoFullName });
  return { ctx, workspace, connection, map };
}

/** A GitLab that remembers its hooks and every request. */
function fakeGitlab() {
  const hooks: { id: number; url: string; token: string }[] = [];
  const requests: GitHttpRequest[] = [];
  const http: GitHttpClient = async (request) => {
    requests.push(request);
    const path = new URL(request.url).pathname;
    let json: unknown = hooks;
    if (path === "/api/v4/projects") json = [{ path_with_namespace: "group/app", default_branch: "trunk" }];
    else if (request.method === "POST" && path.endsWith("/hooks"))
      hooks.push({ id: hooks.length + 1, ...JSON.parse(request.body ?? "{}") });
    else if (request.method === "DELETE")
      hooks.splice(
        hooks.findIndex((hook) => path.endsWith(`/${hook.id}`)),
        1,
      );
    return { status: 200, headers: {}, text: "", json };
  };
  return { hooks, requests, deps: { http, appUrl: APP } };
}

describe("repository list, webhook test and removal", () => {
  it("lists the repositories the token can reach", async () => {
    const { ctx, workspace, connection } = await setup();
    expect(await listConnectionRepositories(ctx, workspace.id, connection.id, fakeGitlab().deps)).toEqual({
      repositories: [{ fullName: "group/app", defaultBranch: "trunk" }],
      truncated: false,
    });
  });

  it("tests, then removes only the hook Agile made", async () => {
    const { ctx, workspace, map } = await setup();
    const mapping = await map("group/app");
    const gitlab = fakeGitlab();
    gitlab.hooks.push({ id: 99, url: "https://ci.example.com/hook", token: "" });

    expect(await testRepositoryWebhook(ctx, workspace.id, mapping.id, gitlab.deps)).toEqual({ status: "missing" });
    await setupRepositoryWebhook(ctx, workspace.id, mapping.id, gitlab.deps);
    expect(await testRepositoryWebhook(ctx, workspace.id, mapping.id, gitlab.deps)).toEqual({ status: "sent" });
    expect(gitlab.requests.at(-1)?.url).toMatch(/\/hooks\/2\/test\/push_events$/);

    expect(await removeRepositoryMapping(ctx, workspace.id, mapping.id, gitlab.deps)).toMatchObject({ webhook: "removed" });
    expect(gitlab.hooks.map((hook) => hook.id)).toEqual([99]);
  });

  it("removes the connection even when the Git host refuses", async () => {
    const { ctx, workspace, connection, map } = await setup();
    await map("group/app");
    const http: GitHttpClient = async () => ({ status: 403, headers: {}, text: "", json: null });
    expect(await removeGitConnection(ctx, workspace.id, connection.id, { http })).toMatchObject({ webhook: "failed" });
    expect(await listRepositoryMappings(ctx, workspace.id)).toEqual([]);
  });
});

describe("repository health", () => {
  it("attributes a delivery to its repository and keeps it past a busier neighbour", async () => {
    const { ctx, workspace, map } = await setup();
    const quiet = await map("group/app");
    await map("group/busy");
    const gitlab = fakeGitlab();
    await setupRepositoryWebhook(ctx, workspace.id, quiet.id, gitlab.deps);
    const hook = gitlab.hooks[0] as { url: string; token: string };
    const response = await POST(
      new Request(hook.url, {
        method: "POST",
        headers: { "x-gitlab-token": hook.token, "x-gitlab-event": "Push Hook", "content-type": "application/json" },
        body: JSON.stringify({ object_kind: "push", project: { path_with_namespace: "Group/App" } }),
      }),
      { params: Promise.resolve({ provider: "gitlab" }) },
    );
    expect(response.status).toBe(200);
    const [first] = await listIntegrationDeliveries(ctx, workspace.id);
    expect(first).toMatchObject({ repoFullName: "group/app", provider: "gitlab" });

    for (let i = 0; i < DELIVERIES_KEPT + 2; i += 1) {
      await recordDelivery({ endpointId: first?.endpointId ?? "", event: "Push Hook", outcome: "failed", repoFullName: "group/busy" });
    }
    const rows = await listIntegrationDeliveries(ctx, workspace.id);
    expect(rows).toHaveLength(DELIVERIES_KEPT + 1);
    expect(repoHealth(quiet, true, rows).last?.id).toBe(first?.id);
    expect(repoHealth({ provider: "gitlab", repoFullName: "group/busy" }, true, rows).state).toBe("error");
    expect(repoHealth({ provider: "gitlab", repoFullName: "group/none" }, true, rows).state).toBe("waiting");
    expect(repoHealth(quiet, false, rows).state).toBe("off");
  });
});

describe("pull request status rules", () => {
  const names = { "pr.opened": "Opened", "pr.ready": "Ready", "pr.merged": "Merged" };

  it("creates the rules once and updates them on the next connect", async () => {
    const { ctx, workspace } = await setup();
    const apply = async (opened: string | null, merged: string | null) =>
      (await preparePullRequestRules(ctx, workspace.id, "ENG", { opened, merged }, names))();

    await apply("in_progress", "done");
    let rules = await listRules(ctx, workspace.id);
    expect(rules.map((rule) => rule.trigger).sort()).toEqual(["pr.merged", "pr.opened", "pr.ready"]);
    expect(rules.find((rule) => rule.trigger === "pr.opened")?.conditions).toContainEqual({ field: "category", op: "eq", value: "todo" });

    const merged = rules.find((rule) => rule.trigger === "pr.merged");
    await updateRule(ctx, workspace.id, merged?.id ?? "", { conditions: [{ field: "type", op: "eq", value: "bug" }] });
    await apply("done", "in_progress");
    rules = await listRules(ctx, workspace.id);
    expect(rules).toHaveLength(3);
    expect(rules.find((rule) => rule.trigger === "pr.opened")).toMatchObject({
      actions: [{ type: "set_status", status: "done" }],
      conditions: [
        { field: "category", op: "neq", value: "done" },
        { field: "prDraft", op: "eq", value: false },
      ],
    });
    // A condition written by hand survives.
    expect(rules.find((rule) => rule.trigger === "pr.merged")?.conditions).toEqual([{ field: "type", op: "eq", value: "bug" }]);

    await apply(null, null);
    expect(await listRules(ctx, workspace.id)).toHaveLength(3);
  });

  it("refuses an unknown status before writing anything", async () => {
    const { ctx, workspace } = await setup();
    await expect(preparePullRequestRules(ctx, workspace.id, "ENG", { opened: "in_progress", merged: "nope" }, names)).rejects.toThrow();
    expect(await listRules(ctx, workspace.id)).toEqual([]);
  });
});
