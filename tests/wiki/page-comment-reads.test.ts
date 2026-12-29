import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pageCommentReactions, pageComments } from "@/db/schema/wiki";
import type { Ctx } from "@/lib/permissions/can";
import { listClosedPageComments, listPageComments } from "@/lib/wiki/page-comment-reads";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => ({ db: (await import("../factories/test-db")).testDb }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/jobs/boss", () => ({ sendJob: vi.fn() }));

const DOC = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hello" }] }] };
const base = new Date("2026-12-01T10:00:00.000Z");
const at = (minutes: number) => new Date(base.getTime() + minutes * 60_000);

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const ctx = (user: typeof owner, role: "owner" | "member" = "owner"): Ctx => ({
    userId: user.id,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const ownerCtx = ctx(owner, "owner");
  const space = await createSpace(ownerCtx, workspace.id, { key: "ENG", name: "Engineering" });
  const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Guide", parentId: null });
  const add = async (input: {
    authorId: string;
    bodyText?: string;
    parentCommentId?: string | null;
    createdAt?: Date;
    anchorJson?: Record<string, unknown> | null;
    resolvedAt?: Date | null;
    resolvedBy?: string | null;
    pinnedAt?: Date | null;
    pinnedBy?: string | null;
    deletedAt?: Date | null;
  }) => {
    const [row] = await db
      .insert(pageComments)
      .values({
        pageId: page.id,
        authorId: input.authorId,
        bodyText: input.bodyText ?? "a comment",
        bodyJson: DOC,
        parentCommentId: input.parentCommentId ?? null,
        anchorJson: input.anchorJson ?? null,
        resolvedAt: input.resolvedAt ?? null,
        resolvedBy: input.resolvedBy ?? null,
        pinnedAt: input.pinnedAt ?? null,
        pinnedBy: input.pinnedBy ?? null,
        deletedAt: input.deletedAt ?? null,
        createdAt: input.createdAt ?? at(0),
      })
      .returning();
    return row!;
  };
  return { owner, member, workspace, space, page, ownerCtx, memberCtx: ctx(member, "member"), add };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("page comment reads", () => {
  it("ignores malformed cursors and clamps the page limit", async () => {
    const s = await setup();
    for (let i = 0; i < 21; i++) await s.add({ authorId: s.owner.id, bodyText: `c${i}`, createdAt: at(i) });
    const badCursors = [
      Buffer.from("not-json").toString("base64url"),
      Buffer.from(JSON.stringify({ c: at(1).toISOString(), i: "not-a-uuid" })).toString("base64url"),
      Buffer.from(JSON.stringify({ i: "123e4567-e89b-42d3-a456-426614174000" })).toString("base64url"),
    ];
    for (const cursor of badCursors) {
      const page = await listPageComments(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { cursor });
      expect(page.roots).toHaveLength(20);
      expect(page.nextCursor).toBeTruthy();
    }
    const one = await listPageComments(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { limit: 0 });
    expect(one.roots).toHaveLength(1);
    expect((await listPageComments(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { limit: 1.9 })).roots).toHaveLength(1);
    expect((await listPageComments(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { limit: 500 })).roots.length).toBeLessThanOrEqual(
      100,
    );
  });

  it("ignores deep links to non-UUID, foreign-page and deleted comments", async () => {
    const s = await setup();
    const root = await s.add({ authorId: s.owner.id, bodyText: "visible", createdAt: at(0) });
    const otherSpace = await createSpace(s.ownerCtx, s.workspace.id, { key: "OPS", name: "Ops" });
    const otherPage = await createPage(s.ownerCtx, s.workspace.id, otherSpace.key, { title: "Other", parentId: null });
    const [foreign] = await db
      .insert(pageComments)
      .values({ pageId: otherPage.id, authorId: s.owner.id, bodyText: "foreign", bodyJson: DOC })
      .returning();
    const deleted = await s.add({ authorId: s.owner.id, bodyText: "gone", deletedAt: at(1) });

    for (const commentId of ["not-a-uuid", foreign!.id, deleted.id]) {
      const result = await listPageComments(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { commentId });
      expect(result.focus).toBeNull();
      expect(result.roots.map((row) => row.id)).toEqual([root.id]);
    }
  });

  it("only lists closed anchors whose anchor has numeric from and to", async () => {
    const s = await setup();
    const closed = at(5);
    await s.add({ authorId: s.owner.id, resolvedAt: closed, anchorJson: {} });
    await s.add({ authorId: s.owner.id, resolvedAt: closed, anchorJson: { from: "0", to: 3 } });
    await s.add({ authorId: s.owner.id, resolvedAt: closed, anchorJson: { from: 0, to: 3 } });
    await s.add({ authorId: s.owner.id, resolvedAt: closed, anchorJson: { from: 10, to: 20, quote: "Doc" } });
    const page = await listPageComments(s.ownerCtx, s.workspace.id, s.space.key, s.page.id);
    expect(page.closedCount).toBe(4);
    expect(page.closedAnchors).toHaveLength(2);
    expect(page.closedAnchors.map((entry) => entry.anchor).sort((a, b) => a.from - b.from)).toEqual([
      { from: 0, to: 3, quote: "" },
      { from: 10, to: 20, quote: "Doc" },
    ]);
  });

  it("orders reactions by count then emoji and marks only the viewer's", async () => {
    const s = await setup();
    const root = await s.add({ authorId: s.owner.id });
    await db.insert(pageCommentReactions).values([
      { commentId: root.id, userId: s.owner.id, emoji: "😀" },
      { commentId: root.id, userId: s.member.id, emoji: "👍" },
      { commentId: root.id, userId: s.owner.id, emoji: "👍" },
      { commentId: root.id, userId: s.member.id, emoji: "❤️" },
    ]);
    const page = await listPageComments(s.memberCtx, s.workspace.id, s.space.key, s.page.id);
    expect(page.roots[0]?.reactions.map((r) => [r.emoji, r.count, r.reacted ?? false])).toEqual([
      ["👍", 2, true],
      ["❤️", 1, true],
      ["😀", 1, false],
    ]);
    expect(await db.select().from(pageCommentReactions).where(eq(pageCommentReactions.commentId, root.id))).toHaveLength(4);
  });

  it("includes a deep-linked open thread outside the first page without shifting nextCursor", async () => {
    const s = await setup();
    for (let i = 0; i < 25; i++) await s.add({ authorId: s.owner.id, bodyText: `c${i}`, createdAt: at(i) });
    const oldest = await db.select().from(pageComments).where(eq(pageComments.bodyText, "c0"));
    const reply = await s.add({ authorId: s.member.id, parentCommentId: oldest[0]!.id, bodyText: "deep reply", createdAt: at(30) });
    const page = await listPageComments(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { limit: 5, commentId: reply.id });
    expect(page.roots).toHaveLength(6);
    expect(page.roots.some((row) => row.id === oldest[0]!.id && row.replies.some((r) => r.id === reply.id))).toBe(true);
    expect(page.nextCursor).toBeTruthy();
    const next = await listPageComments(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { limit: 5, cursor: page.nextCursor });
    expect(next.roots.every((row) => row.id !== oldest[0]!.id)).toBe(true);
    expect(await listClosedPageComments(s.ownerCtx, s.workspace.id, s.space.key, s.page.id)).toMatchObject({ roots: [] });
  });
});
