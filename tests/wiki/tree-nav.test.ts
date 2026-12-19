import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pages as pageTable } from "@/db/schema/wiki";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import {
  archivePage,
  createPage,
  listMoveTargets,
  listTreeNav,
  listTreeNavBranch,
  listTreeNavChildren,
  TREE_NAV_LAZY_THRESHOLD,
} from "@/lib/wiki/pages";
import { createSpace, setSpaceMember, updateSpace } from "@/lib/wiki/spaces";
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

describe("listTreeNav", () => {
  it("returns the whole small tree with correct parents and hasChildren", async () => {
    const s = await setup();
    const root = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Root", parentId: null });
    const child = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Child", parentId: root.id });
    await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Grandchild", parentId: child.id });
    await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Second root", parentId: null });

    const tree = await listTreeNav(s.ownerCtx, s.workspace.id, s.space.key);
    expect(tree.lazy).toBe(false);
    const byTitle = new Map(tree.nodes.map((node) => [node.title, node]));
    expect(byTitle.get("Root")).toMatchObject({ parentId: null, hasChildren: true, archived: false, restricted: false });
    expect(byTitle.get("Child")).toMatchObject({ parentId: root.id, hasChildren: true });
    expect(byTitle.get("Grandchild")).toMatchObject({ parentId: child.id, hasChildren: false });
    expect(byTitle.get("Second root")).toMatchObject({ parentId: null, hasChildren: false });
  });

  it("follows the space ACL for owner, member, viewer, outsider and other workspaces", async () => {
    const s = await setup();
    await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Visible", parentId: null });

    // Default space access: every workspace member reads the tree.
    await expect(listTreeNav(s.ownerCtx, s.workspace.id, s.space.key)).resolves.toMatchObject({ lazy: false });
    await expect(listTreeNav(s.memberCtx, s.workspace.id, s.space.key)).resolves.toMatchObject({ lazy: false });
    await expect(listTreeNav(s.viewerCtx, s.workspace.id, s.space.key)).resolves.toMatchObject({ lazy: false });

    // Locking the space down leaves only explicit space members (and the owner).
    await updateSpace(s.ownerCtx, s.workspace.id, s.space.key, { defaultAccess: "none" });
    await expect(listTreeNav(s.memberCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listTreeNav(s.viewerCtx, s.workspace.id, s.space.key)).resolves.toMatchObject({ lazy: false });
    await expect(listTreeNav(s.ownerCtx, s.workspace.id, s.space.key)).resolves.toMatchObject({ lazy: false });

    // A member of another workspace gets "not found", never "forbidden".
    await expect(listTreeNav(s.strangerCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("hides restricted pages from non-granted members and flags them for granted ones", async () => {
    const s = await setup();
    const page = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Secret", parentId: null });
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });

    const grantedTree = await listTreeNav(s.grantedCtx, s.workspace.id, s.space.key);
    expect(grantedTree.nodes.find((node) => node.id === page.id)).toMatchObject({ title: "Secret", restricted: true });
    const memberTree = await listTreeNav(s.memberCtx, s.workspace.id, s.space.key);
    expect(memberTree.nodes.map((node) => node.id)).not.toContain(page.id);
    // The owner always sees it, flagged with the lock.
    const ownerTree = await listTreeNav(s.ownerCtx, s.workspace.id, s.space.key);
    expect(ownerTree.nodes.find((node) => node.id === page.id)).toMatchObject({ restricted: true });
  });

  it("excludes deleted pages and keeps archived ones flagged", async () => {
    const s = await setup();
    const kept = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Kept", parentId: null });
    const deleted = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Deleted", parentId: null });
    const archived = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Archived", parentId: null });
    await db.update(pageTable).set({ deletedAt: new Date() }).where(eq(pageTable.id, deleted.id));
    await archivePage(s.ownerCtx, s.workspace.id, s.space.key, archived.id);

    const tree = await listTreeNav(s.ownerCtx, s.workspace.id, s.space.key);
    const ids = tree.nodes.map((node) => node.id);
    expect(ids).toContain(kept.id);
    expect(ids).not.toContain(deleted.id);
    expect(tree.nodes.find((node) => node.id === archived.id)?.archived).toBe(true);
  });

  it("stays within the 250 B/node budget for 300 pages", async () => {
    const s = await setup();
    await db.insert(pageTable).values(
      Array.from({ length: 300 }, (_, index) => ({
        spaceId: s.space.id,
        title: `Page ${index}`,
        rank: `a${index.toString().padStart(4, "0")}`,
        createdBy: s.ownerCtx.userId,
      })),
    );
    const tree = await listTreeNav(s.ownerCtx, s.workspace.id, s.space.key);
    expect(tree.lazy).toBe(false);
    expect(tree.nodes).toHaveLength(300);
    const bytesPerNode = Buffer.byteLength(JSON.stringify(tree)) / tree.nodes.length;
    expect(bytesPerNode).toBeLessThanOrEqual(250);
  });
});

describe("lazy tree for large spaces", () => {
  async function seedDeepSpace(s: Awaited<ReturnType<typeof setup>>) {
    const [root] = await db
      .insert(pageTable)
      .values({ spaceId: s.space.id, title: "Root", rank: "a0", createdBy: s.ownerCtx.userId })
      .returning({ id: pageTable.id });
    const [child] = await db
      .insert(pageTable)
      .values({ spaceId: s.space.id, title: "Child", rank: "a0", parentId: root?.id, createdBy: s.ownerCtx.userId })
      .returning({ id: pageTable.id });
    const grandchildren = await db
      .insert(pageTable)
      .values(
        Array.from({ length: TREE_NAV_LAZY_THRESHOLD }, (_, index) => ({
          spaceId: s.space.id,
          title: `Grandchild ${index}`,
          rank: `a${index.toString().padStart(4, "0")}`,
          parentId: child?.id,
          createdBy: s.ownerCtx.userId,
        })),
      )
      .returning({ id: pageTable.id });
    if (!root || !child) throw new Error("Could not seed the deep space");
    return { rootId: root.id, childId: child.id, grandchildIds: grandchildren.map((row) => row.id) };
  }

  it("returns only two levels and loads deeper children on demand", async () => {
    const s = await setup();
    const { rootId, childId, grandchildIds } = await seedDeepSpace(s);

    const tree = await listTreeNav(s.ownerCtx, s.workspace.id, s.space.key);
    expect(tree.lazy).toBe(true);
    expect(tree.nodes.map((node) => node.id).sort()).toEqual([rootId, childId].sort());
    expect(tree.nodes.find((node) => node.id === rootId)?.hasChildren).toBe(true);

    const children = await listTreeNavChildren(s.ownerCtx, s.workspace.id, s.space.key, childId);
    expect(children.map((node) => node.id).sort()).toEqual(grandchildIds.sort());
  });

  it("loads the branch of a deep current page", async () => {
    const s = await setup();
    const { rootId, childId, grandchildIds } = await seedDeepSpace(s);
    const target = grandchildIds[0];
    if (!target) throw new Error("No grandchild seeded");

    const branch = await listTreeNavBranch(s.ownerCtx, s.workspace.id, s.space.key, target);
    const ids = branch.map((node) => node.id);
    // Children of the root (the child), of the child (every grandchild) and of the target (none).
    expect(ids).toContain(childId);
    expect(ids).toContain(target);
    expect(ids).not.toContain(rootId);
    expect(ids).toHaveLength(TREE_NAV_LAZY_THRESHOLD + 1);
  });

  it("ACL-filters lazy children and rejects ids from another space or workspace", async () => {
    const s = await setup();
    const { childId, grandchildIds } = await seedDeepSpace(s);
    const secret = grandchildIds[0];
    if (!secret) throw new Error("No grandchild seeded");
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, secret, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    const children = await listTreeNavChildren(s.grantedCtx, s.workspace.id, s.space.key, childId);
    expect(children.find((node) => node.id === secret)?.restricted).toBe(true);
    const memberChildren = await listTreeNavChildren(s.memberCtx, s.workspace.id, s.space.key, childId);
    expect(memberChildren.map((node) => node.id)).not.toContain(secret);

    const otherSpace = await createSpace(s.ownerCtx, s.workspace.id, { key: "OPS", name: "Operations" });
    const foreign = await createPage(s.ownerCtx, s.workspace.id, otherSpace.key, { title: "Other space page", parentId: null });
    await expect(listTreeNavChildren(s.ownerCtx, s.workspace.id, s.space.key, foreign.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listTreeNavBranch(s.ownerCtx, s.workspace.id, s.space.key, foreign.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listTreeNavChildren(s.strangerCtx, s.workspace.id, s.space.key, childId)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("listMoveTargets", () => {
  it("needs edit access and excludes the moved page and archived pages", async () => {
    const s = await setup();
    const root = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Root", parentId: null });
    const child = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Child", parentId: root.id });
    const archived = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Archived", parentId: null });
    await archivePage(s.ownerCtx, s.workspace.id, s.space.key, archived.id);

    const targets = await listMoveTargets(s.ownerCtx, s.workspace.id, s.space.key, root.id);
    const ids = targets.map((target) => target.id);
    expect(ids).toContain(child.id);
    expect(ids).not.toContain(root.id);
    expect(ids).not.toContain(archived.id);

    // A view-only space member cannot move pages.
    await updateSpace(s.ownerCtx, s.workspace.id, s.space.key, { defaultAccess: "none" });
    await expect(listMoveTargets(s.viewerCtx, s.workspace.id, s.space.key, root.id)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
