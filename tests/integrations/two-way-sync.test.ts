import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { gitConnections, ticketDevLinks } from "@/db/schema/api";
import { listDevLinks } from "@/lib/devlinks/service";
import { githubInstallations } from "@/lib/env";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { backfillConnection } from "@/lib/integrations/backfill";
import { createGitConnection, createRepositoryMapping, listGitConnections, listRepositoryMappings } from "@/lib/integrations/connections";
import type { GitHttpClient, GitHttpResponse } from "@/lib/integrations/http";
import { commentOnLinkedPullRequests, createTicketBranch, resolveRemote } from "@/lib/integrations/sync";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("@/lib/webhooks/url-guard", () => ({
  validateWebhookUrl: async (url: string) => ({ url, hostname: new URL(url).hostname, address: "93.184.216.34", family: 4 }),
}));
vi.mock("@/lib/env", async (original) => {
  const actual = await original<typeof import("@/lib/env")>();
  // Grants are `slug:id`; the factory slug is random, so tests push theirs in.
  return { ...actual, githubInstallations: [] as string[] };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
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
  return {
    owner,
    member,
    outsider,
    workspace,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    outsiderCtx: {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    } as Ctx,
  };
}

type RecordedCall = { method: string; url: string; headers?: Record<string, string>; body?: string };

function fakeHttp(handler: (call: RecordedCall) => GitHttpResponse, calls: RecordedCall[]): GitHttpClient {
  return async (request) => {
    const call: RecordedCall = { method: request.method, url: request.url, headers: request.headers, body: request.body };
    calls.push(call);
    return handler(call);
  };
}

const json = (status: number, body: unknown): GitHttpResponse => ({ status, headers: {}, text: JSON.stringify(body), json: body });

async function gitlabFixture(seed?: Awaited<ReturnType<typeof setup>>) {
  const s = seed ?? (await setup());
  const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Fix login bug", type: "task" });
  const connection = await createGitConnection(s.ownerCtx, s.workspace.id, {
    provider: "gitlab",
    name: "Self hosted",
    baseUrl: "https://gitlab.internal",
    token: "glpat-secret-token",
  });
  const mapping = await createRepositoryMapping(s.ownerCtx, s.workspace.id, {
    projectKey: "ENG",
    connectionId: connection.id,
    repoFullName: "group/project",
  });
  return { s, ticket, connection, mapping };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("git connections and mappings", () => {
  it("encrypts GitLab tokens, hides them in views, and is owner-only + workspace scoped", async () => {
    const s = await setup();
    const view = await createGitConnection(s.ownerCtx, s.workspace.id, {
      provider: "gitlab",
      name: "GitLab",
      baseUrl: "https://gitlab.com/api/v4",
      token: "glpat-secret-token",
    });
    expect(view).toMatchObject({ provider: "gitlab", baseUrl: "https://gitlab.com", installationId: null });
    expect(JSON.stringify(view)).not.toContain("glpat-secret-token");
    const [row] = await db.select().from(gitConnections).where(eq(gitConnections.id, view.id));
    expect(row?.encryptedToken).not.toContain("glpat-secret-token");
    expect(row?.encryptedToken).toBeTruthy();

    await expect(
      createGitConnection(s.memberCtx, s.workspace.id, { provider: "gitlab", name: "X", baseUrl: "https://gitlab.com", token: "12345678" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listGitConnections(s.outsiderCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createGitConnection(s.ownerCtx, s.workspace.id, {
        provider: "github",
        name: "GH",
        installationId: "",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("maps repositories to projects and rejects cross-workspace connections", async () => {
    const { s, connection } = await gitlabFixture();
    const mappings = await listRepositoryMappings(s.ownerCtx, s.workspace.id);
    expect(mappings).toEqual([expect.objectContaining({ projectKey: "ENG", repoFullName: "group/project", provider: "gitlab" })]);
    await expect(
      createRepositoryMapping(s.ownerCtx, s.workspace.id, { projectKey: "ENG", connectionId: connection.id, repoFullName: "noslash" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createRepositoryMapping(s.outsiderCtx, s.workspace.id, { projectKey: "ENG", connectionId: connection.id, repoFullName: "a/b" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("GitHub installation grants", () => {
  it("refuses another workspace's installation, and stops using a revoked one", async () => {
    const s = await setup();
    const input = { provider: "github" as const, name: "GH", installationId: "4242" };
    await expect(
      createGitConnection(s.ownerCtx, s.workspace.id, input, { githubInstallations: ["someone-else:4242"] }),
    ).rejects.toBeInstanceOf(ValidationError);
    const view = await createGitConnection(s.ownerCtx, s.workspace.id, input, {
      githubInstallations: [`${s.workspace.slug}:4242`],
    });
    const [row] = await db.select().from(gitConnections).where(eq(gitConnections.id, view.id));
    if (!row) throw new Error("no connection");
    await expect(resolveRemote(row, { githubInstallations: [], tokens: { token: "t" } })).rejects.toBeInstanceOf(ValidationError);
    // A base URL tampered with in the database is ignored.
    const remote = await resolveRemote(
      { ...row, baseUrl: "https://attacker.example" },
      { githubInstallations: [`${s.workspace.slug}:4242`], tokens: { token: "t" } },
    );
    expect(remote.apiBase).toBe("https://api.github.com");
  });
});

describe("create ticket branch", () => {
  it("creates the branch with the standard naming rule and links it; a second click finds it existing", async () => {
    const { s, ticket } = await gitlabFixture();
    const calls: RecordedCall[] = [];
    let created = false;
    const http = fakeHttp((call) => {
      if (call.method === "GET" && call.url.includes("/projects/")) return json(200, { default_branch: "main" });
      if (call.method === "POST" && call.url.includes("/repository/branches")) {
        if (created) return json(400, { message: "Branch already exists" });
        created = true;
        return json(201, { commit: { id: "abc123" } });
      }
      if (call.method === "GET" && call.url.includes("/repository/branches/ana-dev%2F")) return json(200, { commit: { id: "abc123" } });
      return json(404, { message: "unexpected" });
    }, calls);

    const key = `ENG-${ticket.number}`;
    const first = await createTicketBranch(
      s.ownerCtx,
      s.workspace.id,
      key,
      { person: { name: "Ana Dev", email: "ana@example.test" } },
      { http },
    );
    expect(first.branch).toBe(`ana-dev/${key}-fix-login-bug`);
    expect(first).toMatchObject({
      existed: false,
      repo: "group/project",
      provider: "gitlab",
      url: `https://gitlab.internal/group/project/-/tree/ana-dev/${key}-fix-login-bug`,
    });
    const post = calls.find((call) => call.method === "POST");
    expect(JSON.parse(post?.body ?? "{}")).toEqual({ branch: first.branch, ref: "main" });
    expect(post?.headers?.["PRIVATE-TOKEN"]).toBe("glpat-secret-token");

    const links = await listDevLinks(s.ownerCtx, s.workspace.id, key);
    expect(links).toEqual([
      expect.objectContaining({
        kind: "branch",
        state: "active",
        title: first.branch,
        detail: expect.objectContaining({ branch: first.branch, repository: "group/project" }),
      }),
    ]);

    const second = await createTicketBranch(s.ownerCtx, s.workspace.id, key, { person: { name: "Ana Dev" } }, { http });
    expect(second.existed).toBe(true);
  });

  it("does not report a branch that was never created, even if the error says 'exist'", async () => {
    const { s, ticket } = await gitlabFixture();
    const http: GitHttpClient = async (request) => {
      if (request.method === "POST") return json(400, { message: "Target branch does not exist" });
      if (request.url.includes("/repository/branches/")) return json(404, {});
      return json(200, { default_branch: "main" });
    };
    const key = `ENG-${ticket.number}`;
    await expect(createTicketBranch(s.ownerCtx, s.workspace.id, key, {}, { http })).rejects.toThrow(/HTTP 400/);
    expect(await listDevLinks(s.ownerCtx, s.workspace.id, key)).toEqual([]);
  });

  it("fails clearly without a mapping and hides other workspaces' tickets", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "No repo", type: "task" });
    const http: GitHttpClient = async () => json(200, {});
    await expect(createTicketBranch(s.ownerCtx, s.workspace.id, `ENG-${ticket.number}`, {}, { http })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(createTicketBranch(s.outsiderCtx, s.workspace.id, `ENG-${ticket.number}`, {}, { http })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("pull request link comments and backfill", () => {
  it("comments once per mapped PR with key and link only — never the ticket title", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Secret title words", type: "task" });
    githubInstallations.push(`${s.workspace.slug}:4242`);
    const connection = await createGitConnection(s.ownerCtx, s.workspace.id, {
      provider: "github",
      name: "Main",
      installationId: "4242",
    });
    await createRepositoryMapping(s.ownerCtx, s.workspace.id, { projectKey: "ENG", connectionId: connection.id, repoFullName: "x/y" });
    const { upsertDevLink } = await import("@/lib/devlinks/service");
    const key = `ENG-${ticket.number}`;
    await upsertDevLink({
      workspaceId: s.workspace.id,
      provider: "github",
      kind: "pr",
      externalId: "777",
      ticketKey: key,
      title: "Fix ENG thing",
      url: "https://github.com/x/y/pull/9",
      state: "open",
      detail: { number: 9, repository: "x/y" },
      actorId: s.owner.id,
    });
    const calls: RecordedCall[] = [];
    const http = fakeHttp(() => json(201, {}), calls);
    const event = {
      provider: "github" as const,
      action: "opened",
      ticketKeys: [key],
      devLinks: [
        {
          kind: "pr" as const,
          externalId: "777",
          ticketKey: key,
          title: "Fix ENG thing",
          url: "https://github.com/x/y/pull/9",
          state: "open" as const,
          detail: { number: 9, repository: "x/y" },
        },
      ],
    };
    // A failure before the POST (here: a revoked grant) must release the claim.
    const revoked = { http, tokens: { token: "installation-token" }, githubInstallations: [] };
    expect(await commentOnLinkedPullRequests({ workspaceId: s.workspace.id, provider: "github", event }, revoked)).toEqual({
      commented: 0,
      failed: 1,
    });
    const deps = { http, tokens: { token: "installation-token" } };
    // The same repository path and number on another host is a different PR.
    const elsewhere = { ...event, devLinks: event.devLinks.map((link) => ({ ...link, url: "https://other.example/x/y/pull/9" })) };
    expect(await commentOnLinkedPullRequests({ workspaceId: s.workspace.id, provider: "github", event: elsewhere }, deps)).toEqual({
      commented: 0,
      failed: 0,
    });
    expect(await commentOnLinkedPullRequests({ workspaceId: s.workspace.id, provider: "github", event }, deps)).toEqual({
      commented: 1,
      failed: 0,
    });
    expect(await commentOnLinkedPullRequests({ workspaceId: s.workspace.id, provider: "github", event }, deps)).toEqual({
      commented: 0,
      failed: 0,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.headers?.authorization).toBe("Bearer installation-token");
    const body = JSON.parse(calls[0]?.body ?? "{}") as { body?: string };
    expect(body.body).toContain(key);
    expect(body.body).toContain(`/w/${s.workspace.slug}/tickets/${key}`);
    expect(body.body).not.toContain("Secret title words");
    const [link] = await db.select().from(ticketDevLinks).where(eq(ticketDevLinks.externalId, "777"));
    expect(link?.syncCommentedAt).toBeTruthy();
  });

  it("backfills open MRs without firing automations", async () => {
    const { s, ticket, connection } = await gitlabFixture();
    const calls: RecordedCall[] = [];
    const http = fakeHttp((call) => {
      if (call.url.includes("state=opened")) {
        return json(200, [
          {
            iid: 5,
            title: `Repair ${`ENG-${ticket.number}`}`,
            description: "",
            state: "opened",
            draft: false,
            source_branch: `fix/eng-${ticket.number}`,
            sha: "deadbeef",
            web_url: "https://gitlab.internal/group/project/-/merge_requests/5",
            author: { username: "dev" },
            updated_at: "2026-01-01T00:00:00Z",
          },
        ]);
      }
      return json(200, []);
    }, calls);
    const result = await backfillConnection(connection.id, { http });
    expect(result).toMatchObject({ mappings: 1, failures: 0 });
    expect(result.linked).toBeGreaterThan(0);
    const links = await listDevLinks(s.ownerCtx, s.workspace.id, `ENG-${ticket.number}`);
    expect(links).toEqual([
      expect.objectContaining({
        kind: "mr",
        state: "open",
        detail: expect.objectContaining({ number: 5, repository: "group/project", branch: `fix/eng-${ticket.number}` }),
      }),
    ]);
    // No automation run rows were produced by the backfill.
    const { automationRuns } = await import("@/db/schema/api");
    expect(await db.select().from(automationRuns)).toEqual([]);
  });
});
