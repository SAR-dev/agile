import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCommentAction,
  deleteCommentAction,
  listCommentsPageAction,
  listRepliesPageAction,
  toggleReactionAction,
  updateCommentAction,
} from "@/app/actions/comments";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { commentReactions, comments } from "@/db/schema/comments";
import { notifications } from "@/db/schema/notifications";
import { projects } from "@/db/schema/projects";
import { instanceSettings } from "@/db/schema/settings";
import { ticketWatchers } from "@/db/schema/tickets";
import { linkToComment } from "@/lib/attachments/link";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { create, remove, toggleReaction, update } from "@/lib/comments/mutations";
import { listForTicket, listForTicketPage, listRepliesPage } from "@/lib/comments/read-model";
import { createCommentSchema } from "@/lib/comments/schemas";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { invalidateImagePolicyCache } from "@/lib/images/policy";
import type { Ctx } from "@/lib/permissions/can";
import { formatTicketKey } from "@/lib/utils";
import { mentionsFor, notificationsFor } from "../factories/comments";
import { resetTestDb } from "../factories/test-db";
import { createTicket, createWatcher } from "../factories/tickets";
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
  const member = await createUser({ name: "Member" });
  const alice = await createUser({ name: "Alice" });
  const bob = await createUser({ name: "Bob" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  for (const user of [member, alice, bob]) {
    await createMembership({ workspaceId: workspace.id, userId: user.id, role: "member" });
  }
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ticket = await createTicket({ projectId: project.id, reporterId: owner.id });
  const key = formatTicketKey(project.key, ticket.number);
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "ENG" });
  const otherTicket = await createTicket({ projectId: otherProject.id, reporterId: outsider.id });
  const ctx = (user: { id: string }, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId: user.id,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return {
    owner,
    member,
    alice,
    bob,
    outsider,
    workspace,
    ticket,
    otherTicket,
    key,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
  };
}

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

async function commentCount(): Promise<number> {
  const rows = await db.select({ count: sql<number>`count(*)::int` }).from(comments);
  return rows[0]?.count ?? 0;
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("comment actions: five cases", () => {
  it("rejects an unauthenticated caller without writing", async () => {
    const { workspace, key } = await setup();
    const result = await createCommentAction({ workspaceId: workspace.id, key, body: "hello" });
    expect(result).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    expect(await commentCount()).toBe(0);
  });

  it("returns not found for another workspace and changes nothing", async () => {
    const { workspace, key, outsider } = await setup();
    await login(outsider);
    const result = await createCommentAction({ workspaceId: workspace.id, key, body: "cross" });
    expect(result).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await commentCount()).toBe(0);
    expect(await db.select().from(notifications)).toHaveLength(0);
  });

  it("lets members comment, edit own, react and delete own but not others' comments", async () => {
    const { workspace, key, member, ownerCtx, memberCtx } = await setup();
    await login(member);
    const created = await createCommentAction({ workspaceId: workspace.id, key, body: "member" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect((await updateCommentAction({ workspaceId: workspace.id, key, commentId: created.data.id, body: "edited" })).ok).toBe(true);
    const reaction = await toggleReactionAction({ workspaceId: workspace.id, key, commentId: created.data.id, emoji: "👍" });
    expect(reaction.ok && reaction.data.reactions["👍"]).toEqual([member.id]);
    const foreign = await create(ownerCtx, workspace.id, key, { body: "owner" });
    expect(await deleteCommentAction({ workspaceId: workspace.id, key, commentId: foreign.id })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    await expect(update(memberCtx, workspace.id, key, foreign.id, { body: "nope" })).rejects.toThrow("Forbidden");
    expect((await deleteCommentAction({ workspaceId: workspace.id, key, commentId: created.data.id })).ok).toBe(true);
  });

  it("lets an owner delete and edit any comment", async () => {
    const { workspace, key, memberCtx, ownerCtx } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: "from member" });
    expect((await update(ownerCtx, workspace.id, key, created.id, { body: "by owner" })).body).toBe("by owner");
    expect(await remove(ownerCtx, workspace.id, key, created.id)).toEqual({ id: created.id });
  });

  it("rejects invalid input without writing", async () => {
    const { workspace, key, owner } = await setup();
    expect(() => createCommentSchema.parse({ workspaceId: workspace.id, key, body: "" })).toThrow();
    expect(() => createCommentSchema.parse({ workspaceId: workspace.id, key: "bad", body: "x" })).toThrow();
    await login(owner);
    const result = await createCommentAction({ workspaceId: workspace.id, key, body: "" });
    expect(result).toMatchObject({ ok: false, error: { code: "validation" } });
    if (!result.ok) expect(result.error.fields?.body).toBeDefined();
    expect(await commentCount()).toBe(0);
  });

  it("accepts an image-only comment but not an empty document", async () => {
    const { workspace, key, owner } = await setup();
    await login(owner);
    const image = { type: "image", attrs: { src: "/api/attachments/00000000-0000-4000-8000-000000000001/download" } };
    const posted = await createCommentAction({ workspaceId: workspace.id, key, body: "", bodyJson: { type: "doc", content: [image] } });
    expect(posted.ok).toBe(true);
    const empty = { type: "doc", content: [{ type: "paragraph" }] };
    const rejected = await createCommentAction({ workspaceId: workspace.id, key, body: "", bodyJson: empty });
    expect(rejected).toMatchObject({ ok: false, error: { code: "validation" } });
    expect(await commentCount()).toBe(1);
  });
});

describe("comment invariants", () => {
  it("nests one level only and rejects foreign parents", async () => {
    const { workspace, key, ownerCtx, memberCtx, outsider, otherTicket } = await setup();
    const parent = await create(ownerCtx, workspace.id, key, { body: "parent" });
    const reply = await create(memberCtx, workspace.id, key, { body: "reply", parentId: parent.id });
    await expect(create(ownerCtx, workspace.id, key, { body: "third", parentId: reply.id })).rejects.toThrow(ValidationError);
    const foreign = await db
      .insert(comments)
      .values({ ticketId: otherTicket.id, authorId: outsider.id, bodyText: "foreign", bodyJson: {} })
      .returning();
    const foreignId = foreign[0]?.id;
    if (!foreignId) throw new Error("No foreign comment");
    await expect(create(ownerCtx, workspace.id, key, { body: "cross", parentId: foreignId })).rejects.toThrow(ValidationError);
    const list = await listForTicket(ownerCtx, workspace.id, key);
    expect(list).toHaveLength(1);
    expect(list[0]?.replies.map((item) => item.id)).toEqual([reply.id]);
    expect(list[0]?.replies[0]?.replies).toHaveLength(0);
  });

  it("rejects a comment id belonging to another ticket or workspace", async () => {
    const { workspace, key, otherTicket, outsider, memberCtx } = await setup();
    const foreign = await db
      .insert(comments)
      .values({ ticketId: otherTicket.id, authorId: outsider.id, bodyText: "foreign", bodyJson: {} })
      .returning();
    const foreignId = foreign[0]?.id;
    if (!foreignId) throw new Error("No foreign comment");
    await expect(update(memberCtx, workspace.id, key, foreignId, { body: "nope" })).rejects.toThrow(NotFoundError);
    await expect(remove(memberCtx, workspace.id, key, foreignId)).rejects.toThrow(NotFoundError);
    await expect(toggleReaction(memberCtx, workspace.id, key, foreignId, "👍")).rejects.toThrow(NotFoundError);
  });

  it("keeps an edited tombstone with its author and cleared body", async () => {
    const { workspace, key, memberCtx, ownerCtx, member } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: "original" });
    const edited = await update(memberCtx, workspace.id, key, created.id, { body: "revised" });
    expect(edited.body).toBe("revised");
    expect(edited.editedAt).not.toBeNull();
    await remove(ownerCtx, workspace.id, key, created.id);
    const [node] = await listForTicket(ownerCtx, workspace.id, key);
    expect(node).toMatchObject({ id: created.id, author: { id: member.id }, body: "", bodyJson: {} });
    expect(node?.deletedAt).toEqual(expect.any(String));
    await expect(update(memberCtx, workspace.id, key, created.id, { body: "again" })).rejects.toThrow(NotFoundError);
  });

  it("toggles a reaction on and off", async () => {
    const { workspace, key, memberCtx } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: "react" });
    const on = await toggleReaction(memberCtx, workspace.id, key, created.id, "👍");
    expect(on.reactions["👍"]).toEqual([memberCtx.userId]);
    const off = await toggleReaction(memberCtx, workspace.id, key, created.id, "👍");
    expect(off.reactions["👍"]).toBeUndefined();
  });

  it("rejects adding an emoji outside the project's configured set", async () => {
    const { workspace, key, memberCtx } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: "react" });
    // The factory project carries the default set, which has no 🔥.
    await expect(toggleReaction(memberCtx, workspace.id, key, created.id, "🔥")).rejects.toThrow(ValidationError);
    const [node] = await listForTicket(memberCtx, workspace.id, key);
    expect(node?.reactions["🔥"]).toBeUndefined();
  });

  it("allows the configured emojis after the set changes", async () => {
    const { workspace, key, ticket, memberCtx } = await setup();
    await db
      .update(projects)
      .set({ reactionEmojis: ["🔥", "👍"] })
      .where(eq(projects.id, ticket.projectId));
    const created = await create(memberCtx, workspace.id, key, { body: "react" });
    const on = await toggleReaction(memberCtx, workspace.id, key, created.id, "🔥");
    expect(on.reactions["🔥"]).toEqual([memberCtx.userId]);
    await expect(toggleReaction(memberCtx, workspace.id, key, created.id, "🎉")).rejects.toThrow(ValidationError);
  });

  it("still allows removing a reaction whose emoji left the set", async () => {
    const { workspace, key, memberCtx } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: "react" });
    await db.insert(commentReactions).values({ commentId: created.id, userId: memberCtx.userId, emoji: "🔥" });
    const off = await toggleReaction(memberCtx, workspace.id, key, created.id, "🔥");
    expect(off.reactions["🔥"]).toBeUndefined();
  });
});

describe("rich-text comments", () => {
  const richDoc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "bold ", marks: [{ type: "bold" }] },
          { type: "text", text: "plain" },
        ],
      },
    ],
  };

  it("stores derived text and the document, ignoring the client's body copy", async () => {
    const { workspace, key, memberCtx } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: "client copy must not win", bodyJson: richDoc });
    expect(created.body).toBe("bold plain");
    expect(created.bodyJson).toEqual(richDoc);
    const [node] = await listForTicket(memberCtx, workspace.id, key);
    expect(node?.body).toBe("bold plain");
  });

  it("rejects documents outside the comment subset without writing", async () => {
    const { workspace, key, memberCtx } = await setup();
    const headingDoc = { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "h" }] }] };
    await expect(create(memberCtx, workspace.id, key, { body: "h", bodyJson: headingDoc })).rejects.toThrow(ValidationError);
    const [stored] = await db.select().from(comments);
    expect(stored).toBeUndefined();
  });

  it("updates bodyJson on edit and derives the new text", async () => {
    const { workspace, key, memberCtx } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: "before" });
    const updated = await update(memberCtx, workspace.id, key, created.id, { body: "ignored", bodyJson: richDoc });
    expect(updated.body).toBe("bold plain");
    expect(updated.bodyJson).toEqual(richDoc);
  });

  it("keeps plain-text writes working when no document is sent", async () => {
    const { workspace, key, memberCtx } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: "legacy plain" });
    expect(created.body).toBe("legacy plain");
    expect(created.bodyJson).toEqual({});
  });
});

describe("comment pagination", () => {
  async function insertComment(
    ticketId: string,
    authorId: string,
    body: string,
    createdAt: Date,
    parentCommentId: string | null = null,
    deletedAt: Date | null = null,
  ) {
    const [row] = await db
      .insert(comments)
      .values({ ticketId, authorId, parentCommentId, bodyText: body, bodyJson: { type: "doc", content: [] }, createdAt, deletedAt })
      .returning();
    return row;
  }

  it("pages roots newest-first with a stable cursor and no overlap", async () => {
    const { workspace, key, ticket, member } = await setup();
    const base = Date.now();
    const ids: string[] = [];
    for (let i = 0; i < 25; i += 1) {
      const row = await insertComment(ticket.id, member.id, `root ${i}`, new Date(base + i * 1000));
      ids.push(row.id);
    }
    const page1 = await listForTicketPage(memberCtxFor(member.id, workspace.id), workspace.id, key);
    expect(page1.roots).toHaveLength(20);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBeTruthy();
    expect(page1.roots.map((root) => root.body)).toEqual(Array.from({ length: 20 }, (_, i) => `root ${24 - i}`));

    const ctx = memberCtxFor(member.id, workspace.id);
    const page2 = await listForTicketPage(ctx, workspace.id, key, { cursor: page1.nextCursor });
    expect(page2.roots.map((root) => root.body)).toEqual(["root 4", "root 3", "root 2", "root 1", "root 0"]);
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();
    const overlap = page2.roots.filter((root) => page1.roots.some((known) => known.id === root.id));
    expect(overlap).toHaveLength(0);
  });

  function memberCtxFor(userId: string, wsId: string) {
    return { userId, memberships: new Map([[wsId, "member" as const]]), projectRoles: new Map(), restrictedProjects: new Set() } as Ctx;
  }

  it("previews the latest two replies per root and pages older replies", async () => {
    const { workspace, key, ticket, member } = await setup();
    const base = Date.now();
    const root = await insertComment(ticket.id, member.id, "thread", new Date(base));
    for (let i = 0; i < 5; i += 1) {
      await insertComment(ticket.id, member.id, `reply ${i}`, new Date(base + (i + 1) * 1000), root.id);
    }
    const ctx = memberCtxFor(member.id, workspace.id);
    const page = await listForTicketPage(ctx, workspace.id, key);
    const node = page.roots.find((candidate) => candidate.id === root.id);
    expect(node?.replyCount).toBe(5);
    expect(node?.replies.map((reply) => reply.body)).toEqual(["reply 3", "reply 4"]);
    expect(node?.repliesNextCursor).toBeTruthy();

    const older = await listRepliesPage(ctx, workspace.id, key, root.id, { cursor: node?.repliesNextCursor });
    expect(older.replies.map((reply) => reply.body)).toEqual(["reply 0", "reply 1", "reply 2"]);
    expect(older.hasMore).toBe(false);
    expect(older.nextCursor).toBeNull();
  });

  it("includes the deep-linked root outside the first page in chronological position", async () => {
    const { workspace, key, ticket, member } = await setup();
    const base = Date.now();
    let oldestId = "";
    for (let i = 0; i < 25; i += 1) {
      const row = await insertComment(ticket.id, member.id, `root ${i}`, new Date(base + i * 1000));
      if (i === 0) oldestId = row.id;
    }
    const ctx = memberCtxFor(member.id, workspace.id);
    const page = await listForTicketPage(ctx, workspace.id, key, { commentId: oldestId });
    expect(page.roots).toHaveLength(21);
    expect(page.roots.at(-1)?.id).toBe(oldestId);
    expect(page.focus).toEqual({ rootId: oldestId, commentId: oldestId });
    const stamps = page.roots.map((root) => root.createdAt);
    expect([...stamps].sort((a, b) => b.localeCompare(a))).toEqual(stamps);
  });

  it("includes a deep-linked reply outside the preview without breaking older pages", async () => {
    const { workspace, key, ticket, member } = await setup();
    const base = Date.now();
    const root = await insertComment(ticket.id, member.id, "thread", new Date(base));
    const replies = [];
    for (let i = 0; i < 25; i += 1) {
      replies.push(await insertComment(ticket.id, member.id, `reply ${i}`, new Date(base + (i + 1) * 1000), root.id));
    }
    const ctx = memberCtxFor(member.id, workspace.id);
    const target = replies[0];
    const page = await listForTicketPage(ctx, workspace.id, key, { commentId: target.id });
    const node = page.roots.find((candidate) => candidate.id === root.id);
    expect(page.focus).toEqual({ rootId: root.id, commentId: target.id });
    expect(node?.replies.map((reply) => reply.body)).toEqual(["reply 0", "reply 23", "reply 24"]);

    // The cursor still points at the preview boundary, so paging fills the gap.
    const older = await listRepliesPage(ctx, workspace.id, key, root.id, { cursor: node?.repliesNextCursor });
    expect(older.replies.map((reply) => reply.body)).toEqual(Array.from({ length: 20 }, (_, i) => `reply ${3 + i}`));
    expect(older.hasMore).toBe(true);
    const last = await listRepliesPage(ctx, workspace.id, key, root.id, { cursor: older.nextCursor });
    expect(last.replies.map((reply) => reply.body)).toEqual(["reply 0", "reply 1", "reply 2"]);
    expect(last.hasMore).toBe(false);
  });

  it("does not skip roots that share a microsecond timestamp", async () => {
    const { workspace, key, ticket, member } = await setup();
    // JS Dates only carry milliseconds; seed the microseconds Postgres stores.
    await db.execute(sql`insert into comments (ticket_id, author_id, body_text, body_json, created_at)
      select ${ticket.id}, ${member.id}, 'tie ' || g, '{}'::jsonb, '2026-01-01 00:00:00.123456+00'::timestamptz
      from generate_series(0, 24) g`);
    const ctx = memberCtxFor(member.id, workspace.id);
    const page1 = await listForTicketPage(ctx, workspace.id, key);
    expect(page1.roots).toHaveLength(20);
    expect(page1.hasMore).toBe(true);
    const page2 = await listForTicketPage(ctx, workspace.id, key, { cursor: page1.nextCursor });
    expect(page2.roots).toHaveLength(5);
    const bodies = [...page1.roots, ...page2.roots].map((root) => root.body).sort();
    expect(bodies).toEqual(Array.from({ length: 25 }, (_, i) => `tie ${i}`).sort());
    expect(page2.hasMore).toBe(false);
  });

  it("rejects a tampered cursor as a validation error, not an internal error", async () => {
    const { workspace, key, ticket, member } = await setup();
    await login(member);
    const root = await insertComment(ticket.id, member.id, "root", new Date());
    const cursor = (id: string) => Buffer.from(JSON.stringify({ at: "2026-01-01T00:00:00.123456Z", id })).toString("base64url");
    await expect(
      listForTicketPage(memberCtxFor(member.id, workspace.id), workspace.id, key, { cursor: cursor("not-a-uuid") }),
    ).rejects.toThrow(ValidationError);
    const result = await listCommentsPageAction({ workspaceId: workspace.id, key, cursor: cursor("not-a-uuid") });
    expect(result).toMatchObject({ ok: false, error: { code: "validation" } });
    const badReplies = await listRepliesPageAction({ workspaceId: workspace.id, key, rootId: root.id, cursor: cursor("not-a-uuid") });
    expect(badReplies).toMatchObject({ ok: false, error: { code: "validation" } });
  });

  it("keeps keyset indexes that match the tombstone-inclusive read paths", async () => {
    const result = await db.execute<{ indexname: string; indexdef: string }>(
      sql`select indexname, indexdef from pg_indexes where tablename = 'comments'`,
    );
    const defs = new Map(result.rows.map((row) => [row.indexname, row.indexdef]));
    const roots = defs.get("comments_root_page_idx") ?? "";
    expect(roots).toContain("created_at DESC");
    expect(roots).toContain("WHERE (parent_comment_id IS NULL)");
    // Tombstones stay visible, so a deleted_at partial index cannot serve the page.
    expect(roots).not.toContain("deleted_at");
    expect(defs.get("comments_parent_page_idx") ?? "").toContain("created_at DESC");
    expect(defs.has("comments_ticket_created_idx")).toBe(false);
  });

  it("authorizes both paging actions through the workspace scope", async () => {
    const { workspace, key, member, outsider } = await setup();
    const input = { workspaceId: workspace.id, key };
    expect(await listCommentsPageAction(input)).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    expect(await listRepliesPageAction({ ...input, rootId: crypto.randomUUID() })).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    await login(outsider);
    expect(await listCommentsPageAction(input)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await listRepliesPageAction({ ...input, rootId: crypto.randomUUID() })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    await login(member);
    const result = await listCommentsPageAction(input);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.roots).toEqual([]);
    expect(await listRepliesPageAction({ ...input, rootId: crypto.randomUUID() })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });
});

describe("mentions and notifications", () => {
  it("stores a mention row and an in-app notification, never for non-members", async () => {
    const { workspace, key, ticket, alice, outsider, memberCtx } = await setup();
    const created = await create(memberCtx, workspace.id, key, {
      body: `hi @${alice.name} and @${alice.email} plus @${outsider.name}`,
    });
    expect((await mentionsFor(created.id)).map((row) => row.userId)).toEqual([alice.id]);
    const notes = await notificationsFor(alice.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      type: "mentioned",
      actorId: memberCtx.userId,
      commentId: created.id,
      ticketId: ticket.id,
      workspaceId: workspace.id,
      emailPending: true,
    });
    expect(await notificationsFor(outsider.id)).toHaveLength(0);
  });

  it("notifies a parent author on reply and ticket watchers on new comments", async () => {
    const { workspace, key, ticket, owner, bob, ownerCtx, memberCtx } = await setup();
    await createWatcher({ ticketId: ticket.id, userId: bob.id });
    const parent = await create(ownerCtx, workspace.id, key, { body: "question" });
    const reply = await create(memberCtx, workspace.id, key, { body: "answer", parentId: parent.id });
    expect((await notificationsFor(owner.id)).map((row) => row.type)).toEqual(["replied"]);
    expect((await notificationsFor(owner.id))[0]).toMatchObject({ commentId: reply.id, type: "replied" });
    expect((await notificationsFor(bob.id)).map((row) => row.type)).toEqual(["commented", "commented"]);
  });

  it("auto-watches the commenter and mentioned users (F1)", async () => {
    const { workspace, key, ticket, alice, bob, memberCtx } = await setup();
    const watcherIds = async () =>
      (await db.select({ userId: ticketWatchers.userId }).from(ticketWatchers).where(eq(ticketWatchers.ticketId, ticket.id))).map(
        (row) => row.userId,
      );

    const created = await create(memberCtx, workspace.id, key, { body: `hi @${alice.name}` });
    expect(await watcherIds()).toEqual(expect.arrayContaining([memberCtx.userId, alice.id]));

    // Editing to mention someone new subscribes them too; unmentioning keeps the watch.
    await update(memberCtx, workspace.id, key, created.id, { body: `hi @${bob.name}` });
    expect(await watcherIds()).toEqual(expect.arrayContaining([memberCtx.userId, alice.id, bob.id]));
  });

  it("re-diffs mentions on edit and notifies only newly mentioned users", async () => {
    const { workspace, key, alice, bob, memberCtx } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: `ping @${alice.name}` });
    await update(memberCtx, workspace.id, key, created.id, { body: `ping @${bob.name}` });
    expect((await mentionsFor(created.id)).map((row) => row.userId)).toEqual([bob.id]);
    expect((await notificationsFor(bob.id)).map((row) => row.type)).toEqual(["mentioned"]);
    expect(await notificationsFor(alice.id)).toHaveLength(1);
  });
});

describe("comment files", () => {
  const readyFile = (workspaceId: string, uploaderId: string, name: string, parent: { ticketId: string } | { commentId: string }) => ({
    workspaceId,
    uploaderId,
    filename: name,
    mimeType: "image/png",
    sizeBytes: 100,
    storageKey: `${workspaceId}/test/${name}`,
    status: "ready" as const,
    ...parent,
  });

  it("drops a deleted comment's files from reads and soft-deletes them", async () => {
    const { workspace, key, memberCtx, member } = await setup();
    const created = await create(memberCtx, workspace.id, key, { body: "with a file" });
    const [file] = await db
      .insert(attachments)
      .values(readyFile(workspace.id, member.id, "shot.png", { commentId: created.id }))
      .returning();
    const [before] = await listForTicket(memberCtx, workspace.id, key);
    expect(before?.attachments?.map((row) => row.id)).toEqual([file?.id]);

    await remove(memberCtx, workspace.id, key, created.id);

    const [after] = await listForTicket(memberCtx, workspace.id, key);
    expect(after).toMatchObject({ id: created.id, body: "" });
    expect(after?.attachments).toEqual([]);
    const [row] = await db
      .select()
      .from(attachments)
      .where(eq(attachments.id, file?.id ?? ""));
    expect(row?.deletedAt).not.toBeNull();
  });

  it("never lets concurrent links exceed the per-comment file limit", async () => {
    const { workspace, ticket, key, memberCtx, member } = await setup();
    const limits = { comment: { maxFiles: 1 } };
    await db
      .insert(instanceSettings)
      .values({ key: "image_processing", value: { contexts: limits } })
      .onConflictDoUpdate({ target: instanceSettings.key, set: { value: { contexts: limits } } });
    invalidateImagePolicyCache();
    try {
      const comment = await create(memberCtx, workspace.id, key, { body: "two files, room for one" });
      const files = await db
        .insert(attachments)
        .values([
          readyFile(workspace.id, member.id, "a.png", { ticketId: ticket.id }),
          readyFile(workspace.id, member.id, "b.png", { ticketId: ticket.id }),
        ])
        .returning();
      const [first, second] = files;
      const results = await Promise.allSettled([
        linkToComment(memberCtx, comment.id, [first?.id ?? ""]),
        linkToComment(memberCtx, comment.id, [second?.id ?? ""]),
      ]);
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      const rejected = results.find((result) => result.status === "rejected");
      expect(rejected && "reason" in rejected ? rejected.reason : null).toBeInstanceOf(ValidationError);
      const linked = await db.select().from(attachments).where(eq(attachments.commentId, comment.id));
      expect(linked).toHaveLength(1);
    } finally {
      invalidateImagePolicyCache();
    }
  });
});
