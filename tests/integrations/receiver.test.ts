import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/integrations/[provider]/route";
import { db } from "@/db/index";
import { ticketDevLinks } from "@/db/schema/api";
import { ForbiddenError } from "@/lib/errors";
import { createIntegrationEndpoint, listIntegrationEndpoints, setIntegrationEndpointEnabled } from "@/lib/integrations/endpoints";
import { normalizeEvent } from "@/lib/integrations/normalize";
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

function githubRequest(secret: string, delivery: string, payload: Record<string, unknown>) {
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

const prPayload = (ticketKey: string) => ({
  action: "opened",
  pull_request: {
    id: 777,
    number: 9,
    title: `Fix ${ticketKey} paste handling`,
    body: "Refs ENG-9999 too",
    html_url: "https://github.com/x/y/pull/9",
    draft: false,
    merged: false,
    state: "open",
    head: { ref: `feature/${ticketKey.toLowerCase()}-paste` },
    user: { login: "dev" },
  },
  repository: { full_name: "x/y" },
});

beforeEach(async () => {
  await resetTestDb();
});

describe("payload normalization (pure)", () => {
  it("maps GitHub PRs, pushes, GitLab MRs, Gitea PRs and check failures", () => {
    const gh = normalizeEvent("github", prPayload("ENG-42"));
    expect(gh).toMatchObject({ action: "opened" });
    expect(gh?.devLinks).toEqual([
      expect.objectContaining({ kind: "pr", externalId: "777", ticketKey: "ENG-42", state: "open" }),
      expect.objectContaining({ ticketKey: "ENG-9999" }),
    ]);

    const push = normalizeEvent("github", {
      ref: "refs/heads/main",
      commits: [{ id: "abc1234", message: "Fix ENG-7 crash", url: "https://x/c/abc1234", author: { username: "dev" } }],
    });
    expect(push?.devLinks).toEqual([expect.objectContaining({ kind: "commit", externalId: "abc1234", ticketKey: "ENG-7" })]);

    const mr = normalizeEvent("gitlab", {
      object_kind: "merge_request",
      project: { path_with_namespace: "x/y", web_url: "https://gitlab.example/x/y" },
      user: { username: "dev" },
      object_attributes: {
        iid: 5,
        title: "Repair ENG-3",
        description: "",
        state: "opened",
        draft: true,
        action: "open",
        source_branch: "fix/eng-3",
        url: null,
      },
    });
    expect(mr?.devLinks).toEqual([expect.objectContaining({ kind: "mr", externalId: "x/y:5", ticketKey: "ENG-3", state: "draft" })]);
    expect(mr?.devLinks[0]?.url).toBe("https://gitlab.example/x/y/-/merge_requests/5");

    const gitea = normalizeEvent("gitea", {
      action: "closed",
      pull_request: {
        id: 31,
        number: 4,
        title: "Ship ENG-9",
        body: "",
        html_url: "https://gitea.example/x/y/pulls/4",
        draft: false,
        merged: true,
        state: "closed",
        head: { ref: "eng-9" },
        user: { login: "dev" },
      },
      repository: { full_name: "x/y" },
    });
    expect(gitea).toMatchObject({ action: "merged" });
    expect(gitea?.devLinks[0]).toMatchObject({ externalId: "31", state: "merged" });

    const checks = normalizeEvent("github", {
      action: "completed",
      check_run: {
        conclusion: "failure",
        pull_requests: [{ title: "WIP ENG-12", body: "", head: { ref: "wip" } }],
      },
    });
    expect(checks).toMatchObject({ action: "checks_failed", ticketKeys: ["ENG-12"] });
    expect(normalizeEvent("github", { zen: "hi" })).toBeNull();
  });
});

describe("inbound receiver (G2)", () => {
  it("verifies signatures, dedupes redeliveries, and links known keys only", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Target", type: "task" });
    const endpoint = await createIntegrationEndpoint(s.ownerCtx, s.workspace.id, { provider: "github", name: "Main repo" });
    expect(endpoint.secret).toBeTruthy();

    const ok = await POST(githubRequest(endpoint.secret, "d-1", prPayload(ticket.key)), {
      params: Promise.resolve({ provider: "github" }),
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, linked: 1, skipped: 1 });
    expect(await db.select().from(ticketDevLinks)).toEqual([
      expect.objectContaining({ provider: "github", externalId: "777", ticketId: ticket.id, state: "open" }),
    ]);

    const dup = await POST(githubRequest(endpoint.secret, "d-1", prPayload(ticket.key)), {
      params: Promise.resolve({ provider: "github" }),
    });
    expect(await dup.json()).toMatchObject({ deduplicated: true });
    expect(await db.select().from(ticketDevLinks)).toHaveLength(1);

    const bad = await POST(githubRequest("wrong-secret", "d-2", prPayload(ticket.key)), {
      params: Promise.resolve({ provider: "github" }),
    });
    expect(bad.status).toBe(401);

    await setIntegrationEndpointEnabled(s.ownerCtx, s.workspace.id, endpoint.id, false);
    const disabled = await POST(githubRequest(endpoint.secret, "d-3", prPayload(ticket.key)), {
      params: Promise.resolve({ provider: "github" }),
    });
    expect(disabled.status).toBe(401);
  });

  it("authenticates GitLab by token", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Target", type: "task" });
    const endpoint = await createIntegrationEndpoint(s.ownerCtx, s.workspace.id, { provider: "gitlab", name: "GL" });
    const body = JSON.stringify({
      object_kind: "merge_request",
      project: { path_with_namespace: "x/y", web_url: "https://gitlab.example/x/y" },
      user: { username: "dev" },
      object_attributes: {
        iid: 5,
        title: `Repair ${ticket.key}`,
        description: "",
        state: "opened",
        draft: false,
        action: "open",
        source_branch: "fix",
        url: null,
      },
    });
    const request = new Request("http://localhost/api/integrations/gitlab", {
      method: "POST",
      headers: { "content-type": "application/json", "x-gitlab-token": endpoint.secret, "x-gitlab-event-uuid": "gl-1" },
      body,
    });
    const res = await POST(request, { params: Promise.resolve({ provider: "gitlab" }) });
    expect(res.status).toBe(200);
    expect(await db.select().from(ticketDevLinks)).toEqual([expect.objectContaining({ provider: "gitlab", kind: "mr" })]);
  });

  it("endpoint management is owner-only and never lists secrets", async () => {
    const s = await setup();
    await expect(createIntegrationEndpoint(s.memberCtx, s.workspace.id, { provider: "github", name: "Nope" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const created = await createIntegrationEndpoint(s.ownerCtx, s.workspace.id, { provider: "github", name: "Main" });
    const listed = await listIntegrationEndpoints(s.ownerCtx, s.workspace.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).not.toHaveProperty("secret");
    expect(created.secret).toBeTruthy();
    expect(await db.select().from(ticketDevLinks)).toEqual([]);
  });
});
