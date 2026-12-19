import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pages as pageTable } from "@/db/schema/wiki";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { createPage } from "@/lib/wiki/pages";
import { createSpace, setSpaceMember, updateSpace } from "@/lib/wiki/spaces";
import { listStarredPages, pageStarred, togglePageStar } from "@/lib/wiki/stars";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

function ctxFor(userId: string, workspaceId: string, role: "owner" | "member"): Ctx {
  return {
    userId,
    memberships: new Map([[workspaceId, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const viewer = await createUser({ name: "Viewer" });
  const granted = await createUser({ name: "Granted" });
  const stranger = await createUser({ name: "Stranger" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const otherWorkspace = await createWorkspace({ ownerId: stranger.id });
  for (const user of [member, viewer, granted]) {
    await createMembership({ workspaceId: workspace.id, userId: user.id, role: "member" });
  }
  const ownerCtx = ctxFor(owner.id, workspace.id, "owner");
  const memberCtx = ctxFor(member.id, workspace.id, "member");
  const viewerCtx = ctxFor(viewer.id, workspace.id, "member");
  const grantedCtx = ctxFor(granted.id, workspace.id, "member");
  const strangerCtx = ctxFor(stranger.id, otherWorkspace.id, "owner");
  const space = await createSpace(ownerCtx, workspace.id, { key: "ENG", name: "Engineering" });
  await setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
  return { workspace, otherWorkspace, space, ownerCtx, memberCtx, viewerCtx, grantedCtx, strangerCtx };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("togglePageStar", () => {
  it("is a toggle per user and page", async () => {
    const s = await setup();
    const page = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Page", parentId: null });
    await expect(togglePageStar(s.ownerCtx, s.workspace.id, page.id)).resolves.toEqual({ starred: true });
    await expect(pageStarred(s.ownerCtx, s.workspace.id, page.id)).resolves.toBe(true);
    await expect(togglePageStar(s.ownerCtx, s.workspace.id, page.id)).resolves.toEqual({ starred: false });
    await expect(pageStarred(s.ownerCtx, s.workspace.id, page.id)).resolves.toBe(false);
    // Another user's star is their own.
    await expect(togglePageStar(s.memberCtx, s.workspace.id, page.id)).resolves.toEqual({ starred: true });
    await expect(pageStarred(s.ownerCtx, s.workspace.id, page.id)).resolves.toBe(false);
  });

  it("needs page view access and rejects foreign workspaces", async () => {
    const s = await setup();
    const page = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Page", parentId: null });
    await expect(togglePageStar(s.viewerCtx, s.workspace.id, page.id)).resolves.toEqual({ starred: true });

    await updateSpace(s.ownerCtx, s.workspace.id, s.space.key, { defaultAccess: "none" });
    await expect(togglePageStar(s.memberCtx, s.workspace.id, page.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(togglePageStar(s.ownerCtx, s.workspace.id, page.id)).resolves.toEqual({ starred: true });
    await expect(togglePageStar(s.strangerCtx, s.workspace.id, page.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("cannot star a restricted page without a grant", async () => {
    const s = await setup();
    const page = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Secret", parentId: null });
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    await expect(togglePageStar(s.memberCtx, s.workspace.id, page.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(togglePageStar(s.grantedCtx, s.workspace.id, page.id)).resolves.toEqual({ starred: true });
  });
});

describe("listStarredPages", () => {
  it("returns the caller's readable, live pages, newest first, and drops orphans", async () => {
    const s = await setup();
    const first = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "First", parentId: null });
    const second = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Second", parentId: null });
    await togglePageStar(s.ownerCtx, s.workspace.id, first.id);
    await togglePageStar(s.ownerCtx, s.workspace.id, second.id);
    await togglePageStar(s.memberCtx, s.workspace.id, first.id);

    const mine = await listStarredPages(s.ownerCtx, s.workspace.id);
    expect(mine.map((page) => page.id)).toEqual([second.id, first.id]);
    expect(mine[1]).toMatchObject({ title: "First", spaceKey: "ENG" });
    expect((await listStarredPages(s.memberCtx, s.workspace.id)).map((page) => page.id)).toEqual([first.id]);
    // Stars never leak across workspaces.
    expect(await listStarredPages(s.strangerCtx, s.workspace.id)).toEqual([]);

    // A hard-deleted page leaves an orphan star row behind; reads tolerate it.
    await db.delete(pageTable).where(eq(pageTable.id, second.id));
    expect((await listStarredPages(s.ownerCtx, s.workspace.id)).map((page) => page.id)).toEqual([first.id]);
    await expect(pageStarred(s.ownerCtx, s.workspace.id, second.id)).resolves.toBe(false);
  });

  it("hides starred pages that became restricted, archived or deleted", async () => {
    const s = await setup();
    const open = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Open", parentId: null });
    const secret = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Secret", parentId: null });
    const archived = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Archived", parentId: null });
    const deleted = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Deleted", parentId: null });
    for (const page of [open, secret, archived, deleted]) await togglePageStar(s.memberCtx, s.workspace.id, page.id);
    expect(await listStarredPages(s.memberCtx, s.workspace.id)).toHaveLength(4);

    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, secret.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    await db.update(pageTable).set({ archivedAt: new Date() }).where(eq(pageTable.id, archived.id));
    await db.update(pageTable).set({ deletedAt: new Date() }).where(eq(pageTable.id, deleted.id));

    const remaining = await listStarredPages(s.memberCtx, s.workspace.id);
    expect(remaining.map((page) => page.id)).toEqual([open.id]);
  });
});
