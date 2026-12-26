import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listClosedCommentsPageAction, listCommentsPageAction, resolveCommentAction } from "@/app/actions/comments";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { projectMembers } from "@/db/schema/projects";
import { ticketEvents } from "@/db/schema/tickets";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { create, remove, resolve } from "@/lib/comments/mutations";
import { listClosedForTicketPage, listForTicketPage } from "@/lib/comments/read-model";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx, ProjectRole } from "@/lib/permissions/can";
import { getWorkspaceFeed, recentProjectActivity } from "@/lib/reports/dashboard";
import { listEventsPage } from "@/lib/tickets/read-model";
import { formatTicketKey } from "@/lib/utils";
import { createComment } from "../factories/comments";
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
vi.mock("pg-boss", () => ({
  default: class {
    async start() {}
    async send() {}
  },
}));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const author = await createUser({ name: "Author" });
  const other = await createUser({ name: "Other" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  for (const user of [author, other]) await createMembership({ workspaceId: workspace.id, userId: user.id, role: "member" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ticket = await createTicket({ projectId: project.id, reporterId: owner.id });
  const ctx = (userId: string, role: "owner" | "member" = "member", ws = workspace.id): Ctx => ({
    userId,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  const inProject = (userId: string, role: ProjectRole): Ctx => ({
    ...ctx(userId),
    projectRoles: new Map([[project.id, role]]),
    restrictedProjects: new Set([project.id]),
  });
  const root = await createComment({ ticketId: ticket.id, authorId: author.id, body: "Ship on Friday" });
  return {
    owner,
    author,
    other,
    outsider,
    workspace,
    otherWorkspace,
    project,
    ticket,
    root,
    key: formatTicketKey(project.key, ticket.number),
    ctx,
    inProject,
  };
}

const events = (ticketId: string) =>
  db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, ticketId)).orderBy(asc(ticketEvents.id));
const eventTypes = async (ticketId: string) => (await events(ticketId)).map((event) => event.type);
const stored = async (id: string) => (await db.select().from(comments).where(eq(comments.id, id)))[0];

async function login(userId: string) {
  const { token } = await createSession(userId);
  state.jar.set(SESSION_COOKIE, token);
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("close and reopen ticket comment threads", () => {
  it("moves a thread between the open and closed lists and records who did it", async () => {
    const { workspace, key, ticket, root, author, ctx } = await setup();
    const closed = await resolve(ctx(author.id), workspace.id, key, root.id, true);
    expect(closed.resolvedAt).not.toBeNull();
    expect(closed.resolvedBy).toEqual({ id: author.id, name: "Author" });

    const open = await listForTicketPage(ctx(author.id), workspace.id, key);
    expect(open.roots).toHaveLength(0);
    expect(open.closedCount).toBe(1);
    const list = await listClosedForTicketPage(ctx(author.id), workspace.id, key);
    expect(list.roots.map((node) => [node.id, node.resolvedBy?.name])).toEqual([[root.id, "Author"]]);

    const reopened = await resolve(ctx(author.id), workspace.id, key, root.id, false);
    expect(reopened).toMatchObject({ resolvedAt: null, resolvedBy: null });
    expect((await listForTicketPage(ctx(author.id), workspace.id, key)).closedCount).toBe(0);
    expect((await events(ticket.id)).map((event) => [event.type, event.actorId, event.payload])).toEqual([
      ["comment_resolved", author.id, { commentId: root.id }],
      ["comment_reopened", author.id, { commentId: root.id }],
    ]);
  });

  it("ignores repeat and concurrent calls, keeping the first closer", async () => {
    const { workspace, key, ticket, root, author, other, ctx } = await setup();
    await resolve(ctx(author.id), workspace.id, key, root.id, false);
    expect(await eventTypes(ticket.id)).toEqual([]);
    await Promise.all([1, 2, 3].map(() => resolve(ctx(author.id), workspace.id, key, root.id, true)));
    await resolve(ctx(other.id), workspace.id, key, root.id, true);
    expect((await stored(root.id))?.resolvedBy).toBe(author.id);
    expect(await eventTypes(ticket.id)).toEqual(["comment_resolved"]);
  });

  it("rejects replies and deleted comments", async () => {
    const { workspace, key, ticket, root, author, ctx } = await setup();
    const reply = await createComment({ ticketId: ticket.id, authorId: author.id, parentId: root.id });
    await expect(resolve(ctx(author.id), workspace.id, key, reply.id, true)).rejects.toThrow(ValidationError);
    await remove(ctx(author.id), workspace.id, key, root.id);
    await expect(resolve(ctx(author.id), workspace.id, key, root.id, true)).rejects.toThrow(NotFoundError);
    expect(await eventTypes(ticket.id)).toEqual([]);
  });

  it("reopens a closed thread when someone replies", async () => {
    const { workspace, key, ticket, root, author, other, ctx } = await setup();
    await resolve(ctx(author.id), workspace.id, key, root.id, true);
    await create(ctx(other.id), workspace.id, key, { body: "Wait", parentId: root.id });
    expect(await stored(root.id)).toMatchObject({ resolvedAt: null, resolvedBy: null });
    expect((await events(ticket.id)).at(-1)).toMatchObject({ type: "comment_reopened", actorId: other.id });
    await create(ctx(other.id), workspace.id, key, { body: "Again", parentId: root.id });
    expect(await eventTypes(ticket.id)).toEqual(["comment_resolved", "comment_reopened"]);
  });

  it("applies the permission matrix", async () => {
    const { workspace, key, root, owner, author, other, ctx, inProject, project } = await setup();
    await db
      .insert(projectMembers)
      .values([author, other].map((user) => ({ projectId: project.id, userId: user.id, role: "member" as const })));
    await resolve(inProject(other.id, "member"), workspace.id, key, root.id, true);
    await resolve(ctx(owner.id, "owner"), workspace.id, key, root.id, false);
    // A project viewer cannot comment, so cannot close even their own thread.
    for (const userId of [author.id, other.id]) {
      await expect(resolve(inProject(userId, "viewer"), workspace.id, key, root.id, true)).rejects.toThrow(ForbiddenError);
    }
    const unlisted: Ctx = { ...ctx(other.id), restrictedProjects: new Set([project.id]) };
    await expect(resolve(unlisted, workspace.id, key, root.id, true)).rejects.toThrow(NotFoundError);
    expect((await stored(root.id))?.resolvedAt).toBeNull();
  });

  it("hides the thread from another workspace and refuses a read-scoped token", async () => {
    const { workspace, otherWorkspace, key, ticket, root, author, outsider, ctx } = await setup();
    await expect(resolve(ctx(outsider.id, "owner", otherWorkspace.id), workspace.id, key, root.id, true)).rejects.toThrow(NotFoundError);
    const readToken: Ctx = { ...ctx(author.id), apiTokenId: "token", apiWorkspaceId: workspace.id, apiScopes: ["read"] };
    await expect(resolve(readToken, workspace.id, key, root.id, true)).rejects.toThrow(ForbiddenError);
    expect((await stored(root.id))?.resolvedAt).toBeNull();
    expect(await eventTypes(ticket.id)).toEqual([]);
  });

  it("counts and pages more than 20 closed threads across the whole ticket", async () => {
    const { workspace, key, ticket, author, ctx } = await setup();
    const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, i));
    await db.insert(comments).values(
      Array.from({ length: 50 }, (_, i) => ({
        ticketId: ticket.id,
        authorId: author.id,
        bodyText: `c${i}`,
        bodyJson: {},
        createdAt: at(i),
        resolvedAt: i < 25 ? at(i) : null,
      })),
    );
    const open = await listForTicketPage(ctx(author.id), workspace.id, key);
    expect(open.closedCount).toBe(25);
    expect(open.roots).toHaveLength(20);
    expect(open.roots.every((node) => node.resolvedAt === null)).toBe(true);
    const first = await listClosedForTicketPage(ctx(author.id), workspace.id, key);
    const second = await listClosedForTicketPage(ctx(author.id), workspace.id, key, { cursor: first.nextCursor });
    expect([first.roots.length, second.roots.length, second.hasMore]).toEqual([20, 5, false]);
  });

  it("points a deep link at a closed thread into the closed list", async () => {
    const { workspace, key, ticket, root, author, ctx } = await setup();
    const reply = await createComment({ ticketId: ticket.id, authorId: author.id, parentId: root.id });
    await resolve(ctx(author.id), workspace.id, key, root.id, true);
    for (let i = 0; i < 3; i++) {
      const later = await createComment({ ticketId: ticket.id, authorId: author.id });
      await resolve(ctx(author.id), workspace.id, key, later.id, true);
    }
    const open = await listForTicketPage(ctx(author.id), workspace.id, key, { commentId: reply.id });
    expect(open.roots).toHaveLength(0);
    expect(open.focus).toEqual({ rootId: root.id, commentId: reply.id, closed: true });
    const closed = await listClosedForTicketPage(ctx(author.id), workspace.id, key, { commentId: reply.id, limit: 2 });
    expect(closed.roots).toHaveLength(3);
    expect(closed.roots.at(-1)?.replies.map((node) => node.id)).toContain(reply.id);
  });

  it("shows the events in ticket activity but not in the home or project feeds", async () => {
    const { workspace, key, root, author, ctx } = await setup();
    await resolve(ctx(author.id), workspace.id, key, root.id, true);
    const activity = async () => (await listEventsPage(ctx(author.id), workspace.id, key, "1000000000")).events;
    expect((await activity()).map((event) => [event.type, event.names?.[root.id]])).toEqual([["comment_resolved", "Ship on Friday"]]);
    expect((await getWorkspaceFeed(ctx(author.id), workspace.id)).recentActivity).toEqual([]);
    expect(await recentProjectActivity(ctx(author.id), workspace.id, "ENG")).toEqual([]);
    await remove(ctx(author.id), workspace.id, key, root.id);
    expect((await activity())[0]?.names?.[root.id]).toBeUndefined();
  });

  it("works through the server actions", async () => {
    const { workspace, key, root, author } = await setup();
    const input = { workspaceId: workspace.id, key, commentId: root.id, resolved: true };
    expect(await resolveCommentAction(input)).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    await login(author.id);
    expect(await resolveCommentAction(input)).toMatchObject({ ok: true, data: { id: root.id } });
    const scope = { workspaceId: workspace.id, key };
    expect(await listCommentsPageAction(scope)).toMatchObject({ ok: true, data: { roots: [], closedCount: 1 } });
    expect(await listClosedCommentsPageAction(scope)).toMatchObject({ ok: true, data: { roots: [{ resolvedBy: { name: "Author" } }] } });
  });
});
