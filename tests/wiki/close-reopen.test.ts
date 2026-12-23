import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pageComments } from "@/db/schema/wiki";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { addPageComment, listClosedPageComments, listPageComments, resolvePageComment } from "@/lib/wiki/page-comments";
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

describe("close and reopen wiki comment threads", () => {
  it("separates closed threads, records the closer and ignores repeats", async () => {
    const { owner, author, scope, root, ctx } = await setup();
    await resolvePageComment(ctx(author.id), ...scope, root.id, true);
    const first = await stored(root.id);
    await resolvePageComment(ctx(owner.id, "owner"), ...scope, root.id, true);
    expect(await stored(root.id)).toMatchObject({ resolvedBy: author.id, resolvedAt: first?.resolvedAt });

    const open = await listPageComments(ctx(author.id), ...scope);
    expect([open.roots.length, open.closedCount]).toEqual([0, 1]);
    const closed = await listClosedPageComments(ctx(author.id), ...scope);
    expect(closed.roots[0]).toMatchObject({ resolved: true, resolvedBy: { id: author.id, name: "Author" } });
  });

  it("keeps the text anchors of closed threads for the page markers", async () => {
    const { author, scope, ctx } = await setup();
    const anchor = { from: 0, to: 3, quote: "Doc" };
    const anchored = await addPageComment(ctx(author.id), ...scope, { bodyText: "Here", anchor });
    expect((await listPageComments(ctx(author.id), ...scope)).closedAnchors).toEqual([]);
    await resolvePageComment(ctx(author.id), ...scope, anchored.id, true);
    expect((await listPageComments(ctx(author.id), ...scope)).closedAnchors).toEqual([{ id: anchored.id, anchor, resolved: true }]);
  });

  it("reopens a closed thread when someone replies", async () => {
    const { author, other, scope, root, ctx } = await setup();
    await resolvePageComment(ctx(author.id), ...scope, root.id, true);
    await addPageComment(ctx(other.id), ...scope, { bodyText: "Not yet", parentCommentId: root.id });
    expect(await stored(root.id)).toMatchObject({ resolvedAt: null, resolvedBy: null });
  });

  it("lets only the author or a space admin close, within the workspace, with a write scope", async () => {
    const { author, other, outsider, workspace, otherWorkspace, scope, root, ctx } = await setup();
    await expect(resolvePageComment(ctx(other.id), ...scope, root.id, true)).rejects.toThrow(ForbiddenError);
    await expect(resolvePageComment(ctx(outsider.id, "owner", otherWorkspace.id), ...scope, root.id, true)).rejects.toThrow(NotFoundError);
    const readToken: Ctx = { ...ctx(author.id), apiTokenId: "token", apiWorkspaceId: workspace.id, apiScopes: ["read"] };
    await expect(resolvePageComment(readToken, ...scope, root.id, true)).rejects.toThrow(ForbiddenError);
    await expect(addPageComment(readToken, ...scope, { bodyText: "no", parentCommentId: root.id })).rejects.toThrow(ForbiddenError);
    expect((await stored(root.id))?.resolvedAt).toBeNull();
  });

  it("counts more than 20 closed threads and reaches an old one by deep link", async () => {
    const { author, page, scope, root, ctx } = await setup();
    await resolvePageComment(ctx(author.id), ...scope, root.id, true);
    const at = (i: number) => new Date(Date.UTC(2030, 0, 1, 0, i));
    await db.insert(pageComments).values(
      Array.from({ length: 25 }, (_, i) => ({
        pageId: page.id,
        authorId: author.id,
        bodyText: `c${i}`,
        bodyJson: {},
        createdAt: at(i),
        resolvedAt: at(i),
      })),
    );
    const open = await listPageComments(ctx(author.id), ...scope, { commentId: root.id });
    expect([open.roots.length, open.closedCount]).toEqual([0, 26]);
    expect(open.focus).toEqual({ rootId: root.id, commentId: root.id, closed: true });
    const closed = await listClosedPageComments(ctx(author.id), ...scope, { commentId: root.id });
    expect(closed.roots).toHaveLength(21);
    expect(closed.roots.at(-1)?.id).toBe(root.id);
    const next = await listClosedPageComments(ctx(author.id), ...scope, { cursor: closed.nextCursor });
    expect(next.roots).toHaveLength(6);
  });
});
