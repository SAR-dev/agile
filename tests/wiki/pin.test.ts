import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pageComments } from "@/db/schema/wiki";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import {
  addPageComment,
  deletePageComment,
  listClosedPageComments,
  listPageComments,
  pinPageComment,
  resolvePageComment,
} from "@/lib/wiki/page-comments";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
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
  const ctx = (userId: string, role: "owner" | "member" = "member", ws = workspace.id): Ctx => ({
    userId,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  const space = await createSpace(ctx(owner.id, "owner"), workspace.id, { key: "ENG", name: "Engineering" });
  const page = await createPage(ctx(owner.id, "owner"), workspace.id, space.key, { title: "Doc" });
  const scope = [workspace.id, space.key, page.id] as const;
  const root = await addPageComment(ctx(author.id), ...scope, { bodyText: "Question" });
  return { owner, author, other, outsider, workspace, otherWorkspace, page, scope, root, ctx };
}

const stored = async (id: string) => (await db.select().from(pageComments).where(eq(pageComments.id, id)))[0];

beforeEach(resetTestDb);

describe("pinned summary on wiki comments", () => {
  it("lets only a space admin pin, within the workspace, with a write scope", async () => {
    const { author, outsider, workspace, otherWorkspace, scope, root, ctx } = await setup();
    // The thread's own author is not enough, unlike closing.
    await expect(pinPageComment(ctx(author.id), ...scope, root.id, true)).rejects.toThrow(ForbiddenError);
    await expect(pinPageComment(ctx(outsider.id, "owner", otherWorkspace.id), ...scope, root.id, true)).rejects.toThrow(NotFoundError);
    const owner = await createUser({ name: "Token owner" });
    await createMembership({ workspaceId: workspace.id, userId: owner.id, role: "owner" });
    const readToken: Ctx = { ...ctx(owner.id, "owner"), apiTokenId: "token", apiWorkspaceId: workspace.id, apiScopes: ["read"] };
    await expect(pinPageComment(readToken, ...scope, root.id, true)).rejects.toThrow(ForbiddenError);
    expect((await stored(root.id))?.pinnedAt).toBeNull();
  });

  it("moves the single pin and keeps the original pinner on a repeat", async () => {
    const { owner, author, scope, root, ctx } = await setup();
    const admin = ctx(owner.id, "owner");
    const second = await addPageComment(ctx(author.id), ...scope, { bodyText: "Decision" });
    await pinPageComment(admin, ...scope, root.id, true);
    const first = await stored(root.id);
    await pinPageComment(admin, ...scope, root.id, true);
    expect((await stored(root.id))?.pinnedAt).toEqual(first?.pinnedAt);
    await pinPageComment(admin, ...scope, second.id, true);
    expect(await stored(root.id)).toMatchObject({ pinnedAt: null, pinnedBy: null });
    expect((await stored(second.id))?.pinnedBy).toBe(owner.id);
    await pinPageComment(admin, ...scope, second.id, false);
    expect((await stored(second.id))?.pinnedAt).toBeNull();
  });

  it("keeps exactly one pin when two pins arrive at once", async () => {
    const { owner, author, scope, root, ctx } = await setup();
    const second = await addPageComment(ctx(author.id), ...scope, { bodyText: "Decision" });
    for (let i = 0; i < 5; i++) {
      await Promise.all([
        pinPageComment(ctx(owner.id, "owner"), ...scope, root.id, true),
        pinPageComment(ctx(owner.id, "owner"), ...scope, second.id, true),
      ]);
      const rows = [await stored(root.id), await stored(second.id)];
      expect(rows.filter((row) => row?.pinnedAt)).toHaveLength(1);
    }
  });

  it("rejects replies, closed and deleted comments, and unpins on close and delete", async () => {
    const { owner, author, scope, root, ctx } = await setup();
    const admin = ctx(owner.id, "owner");
    const reply = await addPageComment(ctx(author.id), ...scope, { bodyText: "Re", parentCommentId: root.id });
    await expect(pinPageComment(admin, ...scope, reply.id, true)).rejects.toThrow(ValidationError);

    await pinPageComment(admin, ...scope, root.id, true);
    await resolvePageComment(admin, ...scope, root.id, true);
    expect(await stored(root.id)).toMatchObject({ pinnedAt: null, pinnedBy: null });
    await expect(pinPageComment(admin, ...scope, root.id, true)).rejects.toMatchObject({ key: "commentClosedCannotPin" });

    await resolvePageComment(admin, ...scope, root.id, false);
    await pinPageComment(admin, ...scope, root.id, true);
    await deletePageComment(admin, ...scope, root.id);
    expect(await stored(root.id)).toMatchObject({ pinnedAt: null, pinnedBy: null });
    await expect(pinPageComment(admin, ...scope, root.id, true)).rejects.toThrow(NotFoundError);
  });

  it("returns an old pinned thread on page one only, outside both lists", async () => {
    const { owner, author, page, scope, root, ctx } = await setup();
    const reply = await addPageComment(ctx(author.id), ...scope, { bodyText: "Re", parentCommentId: root.id });
    await db.insert(pageComments).values(
      Array.from({ length: 25 }, (_, i) => ({
        pageId: page.id,
        authorId: author.id,
        bodyText: `c${i}`,
        bodyJson: {},
        createdAt: new Date(Date.UTC(2030, 0, 1, 0, i)),
      })),
    );
    await pinPageComment(ctx(owner.id, "owner"), ...scope, root.id, true);

    const first = await listPageComments(ctx(author.id), ...scope);
    expect(first.pinned).toMatchObject({ id: root.id, pinnedBy: { id: owner.id, name: "Owner" }, replies: [{ id: reply.id }] });
    expect(first.roots).toHaveLength(20);
    const next = await listPageComments(ctx(author.id), ...scope, { cursor: first.nextCursor });
    expect(next.pinned).toBeNull();
    expect(next.roots).toHaveLength(5);
    expect([...first.roots, ...next.roots].map((node) => node.id)).not.toContain(root.id);
    expect((await listClosedPageComments(ctx(author.id), ...scope)).roots).toHaveLength(0);

    const linked = await listPageComments(ctx(author.id), ...scope, { commentId: reply.id });
    expect(linked.focus).toEqual({ rootId: root.id, commentId: reply.id, pinned: true });
    expect(linked.roots.map((node) => node.id)).not.toContain(root.id);
  });
});
