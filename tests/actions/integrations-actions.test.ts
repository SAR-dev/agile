import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  backfillGitConnectionAction,
  createGitConnectionAction,
  createIntegrationEndpointAction,
  createRepositoryMappingAction,
  createTicketBranchAction,
  deleteGitConnectionAction,
  deleteIntegrationEndpointAction,
  deleteRepositoryMappingAction,
  removeDevLinkAction,
  rotateIntegrationEndpointAction,
  setGitConnectionEnabledAction,
  setIntegrationEndpointEnabledAction,
} from "@/app/actions/integrations";
import { db } from "@/db/index";
import { gitConnections, integrationEndpoints, projectRepositories, ticketDevLinks } from "@/db/schema/api";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { upsertDevLink } from "@/lib/devlinks/service";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>(), bossSends: 0 }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/webhooks/url-guard", () => ({
  validateWebhookUrl: async (url: string) => ({ url, hostname: new URL(url).hostname, address: "93.184.216.34", family: 4 }),
}));
vi.mock("pg-boss", () => ({
  default: class {
    async start() {}
    async createQueue() {}
    async send() {
      state.bossSends += 1;
      return "job-1";
    }
  },
}));

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.clear();
  state.jar.set(SESSION_COOKIE, token);
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { owner, member, outsider, workspace, project, ownerCtx: ctxFor(owner.id, "owner"), ctxFor };
}

const connectionRows = () => db.select().from(gitConnections);
const endpointRows = () => db.select().from(integrationEndpoints);

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
  state.bossSends = 0;
});

describe("integration endpoint actions", () => {
  it("refuses signed-out, member and outsider callers; owner creates, rotates, toggles and deletes", async () => {
    const s = await setup();
    const input = { slug: s.workspace.slug, provider: "github", name: "Main" };

    expect((await createIntegrationEndpointAction(input)).ok).toBe(false);

    await signInAs(s.member.id);
    expect((await createIntegrationEndpointAction(input)).ok).toBe(false);

    await signInAs(s.outsider.id);
    expect((await createIntegrationEndpointAction(input)).ok).toBe(false);
    expect(await endpointRows()).toEqual([]);

    await signInAs(s.owner.id);
    const created = await createIntegrationEndpointAction(input);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.secret).toBeTruthy();

    const rotated = await rotateIntegrationEndpointAction({ slug: s.workspace.slug, id: created.data.id });
    expect(rotated.ok).toBe(true);

    const disabled = await setIntegrationEndpointEnabledAction({ slug: s.workspace.slug, id: created.data.id, enabled: false });
    expect(disabled.ok && disabled.data.enabled).toBe(false);

    expect((await deleteIntegrationEndpointAction({ slug: s.workspace.slug, id: created.data.id })).ok).toBe(true);
    expect(await endpointRows()).toEqual([]);
  });

  it("rejects invalid input without writing", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    expect((await createIntegrationEndpointAction({ slug: s.workspace.slug, provider: "svn", name: "X" })).ok).toBe(false);
    expect((await createIntegrationEndpointAction({ slug: s.workspace.slug, provider: "github", name: " " })).ok).toBe(false);
    expect(await endpointRows()).toEqual([]);
  });
});

describe("git connection and mapping actions", () => {
  it("owner manages a GitLab connection and mapping end to end; token stays encrypted", async () => {
    const s = await setup();
    await signInAs(s.owner.id);

    const created = await createGitConnectionAction({
      slug: s.workspace.slug,
      provider: "gitlab",
      name: "Self hosted",
      baseUrl: "https://gitlab.example.com",
      token: "glpat-secret-token",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(JSON.stringify(created.data)).not.toContain("glpat-secret-token");
    const [row] = await connectionRows();
    expect(row?.encryptedToken).not.toContain("glpat-secret-token");

    const mapping = await createRepositoryMappingAction({
      slug: s.workspace.slug,
      projectKey: "ENG",
      connectionId: created.data.id,
      repoFullName: "group/project",
    });
    expect(mapping.ok).toBe(true);

    const toggled = await setGitConnectionEnabledAction({ slug: s.workspace.slug, id: created.data.id, enabled: false });
    expect(toggled.ok && toggled.data.enabled).toBe(false);

    if (mapping.ok) {
      expect((await deleteRepositoryMappingAction({ slug: s.workspace.slug, id: mapping.data.id })).ok).toBe(true);
    }
    expect(await db.select().from(projectRepositories)).toEqual([]);

    expect((await deleteGitConnectionAction({ slug: s.workspace.slug, id: created.data.id })).ok).toBe(true);
    expect(await connectionRows()).toEqual([]);
  }, 30_000);

  it("refuses a GitHub installation the operator has not granted to this workspace", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    // The API URL is operator-only env and the installation must appear in
    // GITHUB_INSTALLATIONS as "<slug>:<id>"; ungranted ids are refused.
    const created = await createGitConnectionAction({
      slug: s.workspace.slug,
      provider: "github",
      name: "Main",
      installationId: "4242",
    });
    expect(created.ok).toBe(false);
    expect(await connectionRows()).toEqual([]);
  });

  it("refuses members and outsiders, and writes nothing for them", async () => {
    const s = await setup();
    const input = { slug: s.workspace.slug, provider: "gitlab", name: "X", baseUrl: "https://gitlab.example.com", token: "12345678token" };
    await signInAs(s.member.id);
    expect((await createGitConnectionAction(input)).ok).toBe(false);
    await signInAs(s.outsider.id);
    expect((await createGitConnectionAction(input)).ok).toBe(false);
    expect((await backfillGitConnectionAction({ slug: s.workspace.slug, id: crypto.randomUUID() })).ok).toBe(false);
    expect(await connectionRows()).toEqual([]);
    expect(state.bossSends).toBe(0);
  });

  it("queues a backfill for owners", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    const created = await createGitConnectionAction({
      slug: s.workspace.slug,
      provider: "gitlab",
      name: "GL",
      baseUrl: "https://gitlab.example.com",
      token: "glpat-secret-token",
    });
    if (!created.ok) throw new Error("setup failed");
    const result = await backfillGitConnectionAction({ slug: s.workspace.slug, id: created.data.id });
    expect(result.ok && result.data.queued).toBe(true);
    expect(state.bossSends).toBeGreaterThan(0);
  });

  it("rejects invalid connection input without writing", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    expect(
      (await createGitConnectionAction({ slug: s.workspace.slug, provider: "gitlab", name: "X", baseUrl: "not-a-url", token: "12345678" }))
        .ok,
    ).toBe(false);
    expect((await createGitConnectionAction({ slug: s.workspace.slug, provider: "github", name: "X", installationId: " " })).ok).toBe(
      false,
    );
    expect(await connectionRows()).toEqual([]);
  });
});

describe("ticket branch and dev-link actions", () => {
  it("refuses branch creation without a mapping or session, and outsider unlink", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Branch me", type: "task" });
    const key = `ENG-${ticket.number}`;

    expect((await createTicketBranchAction({ workspaceId: s.workspace.id, key })).ok).toBe(false);

    await signInAs(s.owner.id);
    expect((await createTicketBranchAction({ workspaceId: s.workspace.id, key })).ok).toBe(false);

    const linked = await upsertDevLink({
      workspaceId: s.workspace.id,
      provider: "github",
      kind: "pr",
      externalId: "777",
      ticketKey: key,
      title: "PR",
      state: "open",
      actorId: s.owner.id,
    });
    if (!linked) throw new Error("setup failed");

    await signInAs(s.outsider.id);
    expect((await removeDevLinkAction({ workspaceId: s.workspace.id, key, linkId: linked.link.id })).ok).toBe(false);
    const [row] = await db.select().from(ticketDevLinks).where(eq(ticketDevLinks.id, linked.link.id));
    expect(row?.removedAt).toBeNull();

    await signInAs(s.member.id);
    expect((await removeDevLinkAction({ workspaceId: s.workspace.id, key, linkId: linked.link.id })).ok).toBe(true);
    const [removed] = await db.select().from(ticketDevLinks).where(eq(ticketDevLinks.id, linked.link.id));
    expect(removed?.removedAt).toBeTruthy();
  });
});
