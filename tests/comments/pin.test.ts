import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listCommentsPageAction, pinCommentAction } from "@/app/actions/comments";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { ticketEvents } from "@/db/schema/tickets";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { create, pin, remove, resolve } from "@/lib/comments/mutations";
import { listClosedForTicketPage, listForTicketPage } from "@/lib/comments/read-model";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx, ProjectRole } from "@/lib/permissions/can";
import { getWorkspaceFeed, recentProjectActivity } from "@/lib/reports/dashboard";
import { listEventsPage } from "@/lib/tickets/read-model";
import { formatTicketKey } from "@/lib/utils";
import { createComment } from "../factories/comments";
import { resetTestDb, testPool } from "../factories/test-db";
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
  const key = formatTicketKey(project.key, ticket.number);
  return { owner, author, other, outsider, workspace, otherWorkspace, ticket, root, key, ctx, inProject };
}

const stored = async (id: string) => (await db.select().from(comments).where(eq(comments.id, id)))[0];
const events = (ticketId: string) =>
  db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, ticketId)).orderBy(asc(ticketEvents.id));
const eventTypes = async (ticketId: string) => (await events(ticketId)).map((event) => event.type);

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("pinned summary on ticket comments", () => {
  it("moves the single pin, records who pinned and ignores repeats", async () => {
    const { workspace, key, ticket, root, author, other, ctx } = await setup();
    const second = await createComment({ ticketId: ticket.id, authorId: other.id });
    const pinned = await pin(ctx(author.id), workspace.id, key, root.id, true);
    expect(pinned.pinnedBy).toEqual({ id: author.id, name: "Author" });

    await pin(ctx(other.id), workspace.id, key, root.id, true);
    expect((await stored(root.id))?.pinnedBy).toBe(author.id);
    // Unpinning a comment that is not pinned leaves the current pin alone.
    await pin(ctx(other.id), workspace.id, key, second.id, false);
    expect((await stored(root.id))?.pinnedAt).not.toBeNull();

    await pin(ctx(other.id), workspace.id, key, second.id, true);
    expect(await stored(root.id)).toMatchObject({ pinnedAt: null, pinnedBy: null });
    expect((await stored(second.id))?.pinnedBy).toBe(other.id);
    await pin(ctx(other.id), workspace.id, key, second.id, false);
    await pin(ctx(other.id), workspace.id, key, second.id, false);
    expect((await events(ticket.id)).map((event) => [event.type, event.actorId, event.payload])).toEqual([
      ["comment_pinned", author.id, { commentId: root.id }],
      ["comment_pinned", other.id, { commentId: second.id }],
      ["comment_unpinned", other.id, { commentId: second.id }],
    ]);
  });

  it("keeps exactly one pin when two people pin at once", async () => {
    const { workspace, key, ticket, root, author, other, ctx } = await setup();
    const second = await createComment({ ticketId: ticket.id, authorId: other.id });
    for (let i = 0; i < 25; i++) {
      await Promise.all([pin(ctx(author.id), workspace.id, key, root.id, true), pin(ctx(other.id), workspace.id, key, second.id, true)]);
      const rows = [await stored(root.id), await stored(second.id)];
      expect(rows.filter((row) => row?.pinnedAt)).toHaveLength(1);
    }
  });

  it("waits for the ticket row lock, so pins run one at a time", async () => {
    const { workspace, key, ticket, root, author, ctx } = await setup();
    const holder = await testPool.connect();
    let done = false;
    let pending: Promise<unknown> = Promise.resolve();
    try {
      await holder.query("begin");
      await holder.query("select id from tickets where id = $1 for no key update", [ticket.id]);
      pending = pin(ctx(author.id), workspace.id, key, root.id, true).then(() => {
        done = true;
      });
      await new Promise((r) => setTimeout(r, 500));
      expect(done).toBe(false);
    } finally {
      await holder.query("rollback");
      holder.release();
    }
    await pending;
    expect((await stored(root.id))?.pinnedAt).not.toBeNull();
  });

  it("survives a pin racing a close of the pinned thread", async () => {
    const { workspace, key, ticket, root, author, ctx } = await setup();
    const second = await createComment({ ticketId: ticket.id, authorId: author.id });
    for (let i = 0; i < 5; i++) {
      await resolve(ctx(author.id), workspace.id, key, root.id, false);
      await pin(ctx(author.id), workspace.id, key, root.id, true);
      await Promise.all([
        resolve(ctx(author.id), workspace.id, key, root.id, true),
        pin(ctx(author.id), workspace.id, key, second.id, true),
      ]);
      expect((await stored(root.id))?.pinnedAt).toBeNull();
      expect((await stored(second.id))?.pinnedAt).not.toBeNull();
    }
  });

  it("rejects replies, closed, deleted and unknown comments", async () => {
    const { workspace, key, ticket, root, author, ctx } = await setup();
    const reply = await create(ctx(author.id), workspace.id, key, { body: "Agreed", parentId: root.id });
    await expect(pin(ctx(author.id), workspace.id, key, reply.id, true)).rejects.toThrow(ValidationError);
    await resolve(ctx(author.id), workspace.id, key, root.id, true);
    await expect(pin(ctx(author.id), workspace.id, key, root.id, true)).rejects.toMatchObject({ key: "commentClosedCannotPin" });
    const gone = await createComment({ ticketId: ticket.id, authorId: author.id });
    await remove(ctx(author.id), workspace.id, key, gone.id);
    await expect(pin(ctx(author.id), workspace.id, key, gone.id, true)).rejects.toThrow(NotFoundError);
    await expect(pin(ctx(author.id), workspace.id, key, crypto.randomUUID(), true)).rejects.toThrow(NotFoundError);
    expect(await eventTypes(ticket.id)).toEqual(["comment_resolved"]);
  });

  it("unpins on close (one event) and on delete", async () => {
    const { workspace, key, ticket, root, author, ctx } = await setup();
    await pin(ctx(author.id), workspace.id, key, root.id, true);
    await resolve(ctx(author.id), workspace.id, key, root.id, true);
    expect(await stored(root.id)).toMatchObject({ pinnedAt: null, pinnedBy: null });
    expect(await eventTypes(ticket.id)).toEqual(["comment_pinned", "comment_resolved"]);

    await resolve(ctx(author.id), workspace.id, key, root.id, false);
    await pin(ctx(author.id), workspace.id, key, root.id, true);
    await remove(ctx(author.id), workspace.id, key, root.id);
    expect(await stored(root.id)).toMatchObject({ pinnedAt: null, pinnedBy: null });
    expect((await listForTicketPage(ctx(author.id), workspace.id, key)).pinned).toBeNull();
  });

  it("allows any member who can edit, but not viewers, read tokens or other workspaces", async () => {
    const { workspace, otherWorkspace, key, root, author, other, outsider, ctx, inProject } = await setup();
    const denied = (who: Ctx) => expect(pin(who, workspace.id, key, root.id, true)).rejects;
    await denied(inProject(other.id, "viewer")).toThrow(ForbiddenError);
    await denied(ctx(outsider.id, "owner", otherWorkspace.id)).toThrow(NotFoundError);
    await denied({ ...ctx(author.id), apiTokenId: "token", apiWorkspaceId: workspace.id, apiScopes: ["read"] }).toThrow(ForbiddenError);
    expect((await stored(root.id))?.pinnedAt).toBeNull();
    await pin(inProject(other.id, "member"), workspace.id, key, root.id, true);
    expect((await stored(root.id))?.pinnedBy).toBe(other.id);
  });

  it("returns an old pinned thread on page one only, outside both lists", async () => {
    const { workspace, key, ticket, root, author, ctx } = await setup();
    const reply = await create(ctx(author.id), workspace.id, key, { body: "Agreed", parentId: root.id });
    for (let i = 0; i < 2; i++) await create(ctx(author.id), workspace.id, key, { body: `later ${i}`, parentId: root.id });
    for (let i = 0; i < 25; i++) await createComment({ ticketId: ticket.id, authorId: author.id });
    await pin(ctx(author.id), workspace.id, key, root.id, true);

    const first = await listForTicketPage(ctx(author.id), workspace.id, key);
    expect(first.pinned).toMatchObject({ id: root.id, replyCount: 3, pinnedBy: { name: "Author" } });
    expect(first.pinned?.replies).toHaveLength(2);
    expect(first.roots).toHaveLength(20);
    const next = await listForTicketPage(ctx(author.id), workspace.id, key, { cursor: first.nextCursor });
    expect(next.pinned).toBeNull();
    expect(next.roots).toHaveLength(5);
    expect([...first.roots, ...next.roots].map((node) => node.id)).not.toContain(root.id);
    expect((await listClosedForTicketPage(ctx(author.id), workspace.id, key)).roots).toHaveLength(0);
    expect(first.closedCount).toBe(0);

    // A link to a reply outside the preview loads it into the pinned thread.
    const linked = await listForTicketPage(ctx(author.id), workspace.id, key, { commentId: reply.id });
    expect(linked.focus).toEqual({ rootId: root.id, commentId: reply.id, pinned: true });
    expect(linked.pinned?.replies.map((node) => node.id)).toContain(reply.id);
    expect(linked.roots.map((node) => node.id)).not.toContain(root.id);
  });

  it("shows the events in ticket activity but not in the home or project feeds", async () => {
    const { workspace, key, root, author, ctx } = await setup();
    await pin(ctx(author.id), workspace.id, key, root.id, true);
    await pin(ctx(author.id), workspace.id, key, root.id, false);
    const activity = (await listEventsPage(ctx(author.id), workspace.id, key, "1000000000")).events;
    expect(activity.map((event) => event.type).sort()).toEqual(["comment_pinned", "comment_unpinned"]);
    expect((await getWorkspaceFeed(ctx(author.id), workspace.id)).recentActivity).toEqual([]);
    expect(await recentProjectActivity(ctx(author.id), workspace.id, "ENG")).toEqual([]);
  });

  it("works through the server actions", async () => {
    const { workspace, key, root, author } = await setup();
    const input = { workspaceId: workspace.id, key, commentId: root.id, pinned: true };
    expect(await pinCommentAction(input)).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    await login(author.id);
    expect(await pinCommentAction(input)).toMatchObject({ ok: true, data: { id: root.id } });
    expect(await listCommentsPageAction({ workspaceId: workspace.id, key })).toMatchObject({
      ok: true,
      data: { roots: [], pinned: { id: root.id, pinnedBy: { name: "Author" } } },
    });
  });
});

async function login(userId: string) {
  const { token } = await createSession(userId);
  state.jar.set(SESSION_COOKIE, token);
}
