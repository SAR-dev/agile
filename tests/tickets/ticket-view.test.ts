import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTicketAction, createTicketOptionsAction, getTicketViewAction, updateTicketAction } from "@/app/actions/tickets";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { update } from "@/lib/tickets/update";
import { getTicketViewData } from "@/lib/tickets/view-data";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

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

const RICH_DESCRIPTION = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "bold bit", marks: [{ type: "bold" }] },
        { type: "text", text: " and a " },
        { type: "text", text: "link", marks: [{ type: "link", attrs: { href: "https://example.test" } }] },
      ],
    },
  ],
};

async function setup() {
  const owner = await createUser({ name: "Ada Owner" });
  const member = await createUser({ name: "Mo Member" });
  const outsider = await createUser({ name: "Ot Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "acme" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id, slug: "other" });
  await createProject({ workspaceId: otherWorkspace.id, key: "EXT" });

  const ctx = (user: typeof owner, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId: user.id,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return {
    owner,
    member,
    outsider,
    workspace,
    project,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
    strangerCtx: { userId: outsider.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() } as Ctx,
  };
}

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("getTicketViewData: one loader for the page and the sheet", () => {
  it("returns everything the view renders, including the breadcrumb and options", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const ticket = await create(ownerCtx, workspace.id, {
      projectKey: project.key,
      title: "View me",
      descriptionJson: RICH_DESCRIPTION,
    });

    const data = await getTicketViewData(ownerCtx, workspace.id, ticket.key);
    expect(data.ticket.key).toBe(ticket.key);
    expect(data.descriptionContent).toEqual(RICH_DESCRIPTION);
    expect(data.breadcrumb).toEqual(["Test Workspace", "ENG", "Ticket", ticket.key]);
    expect(data.people.map((person) => person.name)).toContain("Ada Owner");
    expect(data.labels).toEqual([]);
    expect(data.parents).toEqual([]);
    expect(data.discussion.comments).toEqual([]);
    expect(data.discussion.canModerate).toBe(true);
    expect(data.attachments).toEqual([]);
  });

  it("refuses a caller outside the workspace", async () => {
    const { strangerCtx, workspace, project } = await setup();
    const ticket = await createTicket({ projectId: project.id, title: "Hidden" });
    await expect(getTicketViewData(strangerCtx, workspace.id, ticket.id)).rejects.toThrow();
    expect(ticket.id).toBeTruthy();
  });
});

describe("getTicketViewAction", () => {
  it("hands the sheet the same data the page gets", async () => {
    const { owner, workspace, project } = await setup();
    await login(owner);
    const ticket = await createTicket({ projectId: project.id, title: "From the board" });

    const result = await getTicketViewAction({ workspaceId: workspace.id, key: `ENG-${ticket.number}` });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.ticket.title).toBe("From the board");
    expect(result.data.ws).toBe(workspace.slug);
    expect(result.data.discussion.viewerId).toBe(owner.id);
  });

  it("rejects an unauthenticated caller and a malformed key", async () => {
    const { owner, workspace, project } = await setup();
    const ticket = await createTicket({ projectId: project.id });
    expect(await getTicketViewAction({ workspaceId: workspace.id, key: `ENG-${ticket.number}` })).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    await login(owner);
    const bad = await getTicketViewAction({ workspaceId: workspace.id, key: "not-a-key" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe("validation");
  });
});

describe("createTicketOptionsAction", () => {
  it("returns the projects, members, sprints, labels and parents for the dialog", async () => {
    const { owner, workspace, project } = await setup();
    await login(owner);
    await createTicket({ projectId: project.id, title: "Parent epic", type: "epic" });

    const result = await createTicketOptionsAction({ workspaceId: workspace.id, projectKey: project.key });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.projects).toEqual([{ key: "ENG", name: "Test Project" }]);
    expect(result.data.people.map((person) => person.name).sort()).toEqual(["Ada Owner", "Mo Member"]);
    expect(result.data.labels).toEqual([]);
    expect(result.data.sprints).toEqual([]);
    expect(result.data.parents).toHaveLength(1);
    expect(result.data.parents[0]?.title).toBe("Parent epic");
  });

  it("is closed to non-members", async () => {
    const { outsider, workspace } = await setup();
    await login(outsider);
    const result = await createTicketOptionsAction({ workspaceId: workspace.id, projectKey: "ENG" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("not_found");
  });
});

describe("description saves are conflict-checked", () => {
  it("refuses a save based on a stale copy and keeps the newer one", async () => {
    const { ownerCtx, owner, workspace, project } = await setup();
    const created = await create(ownerCtx, workspace.id, {
      projectKey: project.key,
      title: "Concurrent",
      descriptionJson: RICH_DESCRIPTION,
    });
    const stale = created.updatedAt;

    // Somebody else edits first.
    await update(ownerCtx, workspace.id, created.key, { title: "Changed by someone else" });

    const conflicted = await update(ownerCtx, workspace.id, created.key, {
      description: "my wording",
      descriptionJson: { type: "doc", content: [{ type: "paragraph" }] },
      expectedUpdatedAt: stale,
    }).catch((error: unknown) => error);
    expect(conflicted).toBeInstanceOf(Error);
    expect((conflicted as Error).message).toMatch(/changed while you were editing/i);

    // A save based on the current copy goes through.
    const fresh = await getByKey(ownerCtx, workspace.id, created.key);
    const saved = await update(ownerCtx, workspace.id, created.key, {
      description: "my wording",
      descriptionJson: { type: "doc", content: [{ type: "paragraph" }] },
      expectedUpdatedAt: fresh.updatedAt,
    });
    expect(saved.description).toBe("my wording");
    expect(owner.id).toBeTruthy();
  });

  it("surfaces the conflict as an error code through the action", async () => {
    const { owner, workspace, project } = await setup();
    await login(owner);
    const created = await createTicketAction({ workspaceId: workspace.id, projectKey: project.key, title: "Action conflict" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    await updateTicketAction({ workspaceId: workspace.id, key: created.data.key, title: "First write" });
    const stale = await updateTicketAction({
      workspaceId: workspace.id,
      key: created.data.key,
      title: "Second write",
      expectedUpdatedAt: "2000-01-01T00:00:00.000Z",
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.error.code).toBe("conflict");
  });
});
