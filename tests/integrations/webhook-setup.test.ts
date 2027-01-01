import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { createGitConnection, createRepositoryMapping } from "@/lib/integrations/connections";
import type { GitHttpClient } from "@/lib/integrations/http";
import { setupRepositoryWebhook } from "@/lib/integrations/webhook-setup";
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
  const mapping = await createRepositoryMapping(ctx, workspace.id, {
    projectKey: "ENG",
    connectionId: connection.id,
    repoFullName: "group/app",
  });
  return { ctx, workspace, mapping };
}

describe("setupRepositoryWebhook", () => {
  it("creates a hook whose secret the receiver accepts, once", async () => {
    const { ctx, workspace, mapping } = await setup();
    const hooks: { url: string; token: string }[] = [];
    const http: GitHttpClient = async (request) => {
      if (request.method === "POST") hooks.push(JSON.parse(request.body ?? "{}"));
      return { status: request.method === "POST" ? 201 : 200, headers: {}, text: "", json: hooks };
    };
    const deps = { http, appUrl: "https://agile.example.com" };

    expect(await setupRepositoryWebhook(ctx, workspace.id, mapping.id, deps)).toEqual({ status: "created" });
    expect(await setupRepositoryWebhook(ctx, workspace.id, mapping.id, deps)).toEqual({ status: "exists" });
    expect(hooks).toHaveLength(1);

    const response = await POST(
      new Request(hooks[0]?.url ?? "", {
        method: "POST",
        headers: { "x-gitlab-token": hooks[0]?.token ?? "", "x-gitlab-event": "Push Hook", "content-type": "application/json" },
        body: JSON.stringify({ object_kind: "push" }),
      }),
      { params: Promise.resolve({ provider: "gitlab" }) },
    );
    expect(response.status).toBe(200);
  });

  it("reports a local server address and a refused token", async () => {
    const { ctx, workspace, mapping } = await setup();
    const http: GitHttpClient = async () => ({ status: 403, headers: {}, text: "", json: null });
    expect(await setupRepositoryWebhook(ctx, workspace.id, mapping.id, { http, appUrl: "http://localhost:4000" })).toEqual({
      status: "local",
    });
    expect(await setupRepositoryWebhook(ctx, workspace.id, mapping.id, { http, appUrl: "https://agile.example.com" })).toEqual({
      status: "forbidden",
    });
  });
});
