import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pages as pageTable } from "@/db/schema/wiki";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { indexSpacePages, indexWorkspacePages, PAGE_INDEX_SIZE } from "@/lib/wiki/page-index";
import { createPage } from "@/lib/wiki/pages";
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

describe("indexSpacePages", () => {
  it("lists readable pages for owner, member and viewer; rejects an outsider and another workspace", async () => {
    const s = await setup();
    const page = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Handbook", parentId: null });
    for (const ctx of [s.ownerCtx, s.memberCtx, s.viewerCtx]) {
      const result = await indexSpacePages(ctx, s.workspace.id, s.space.key);
      expect(result.rows.map((row) => row.id)).toEqual([page.id]);
      expect(result.total).toBe(1);
    }
    await updateSpace(s.ownerCtx, s.workspace.id, s.space.key, { defaultAccess: "none" });
    await expect(indexSpacePages(s.memberCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(indexSpacePages(s.strangerCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("hides a restricted page without a grant, and flags archived pages", async () => {
    const s = await setup();
    const open = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Open", parentId: null });
    const secret = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Secret", parentId: null });
    const archived = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Archived", parentId: null });
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, secret.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    await db.update(pageTable).set({ archivedAt: new Date() }).where(eq(pageTable.id, archived.id));

    const memberRows = await indexSpacePages(s.memberCtx, s.workspace.id, s.space.key);
    expect(memberRows.rows.map((row) => row.id).sort()).toEqual([open.id, archived.id].sort());
    expect(memberRows.rows.find((row) => row.id === archived.id)?.archived).toBe(true);
    const grantedRows = await indexSpacePages(s.grantedCtx, s.workspace.id, s.space.key);
    expect(grantedRows.rows.map((row) => row.id)).toContain(secret.id);
    expect(grantedRows.rows.find((row) => row.id === secret.id)?.restricted).toBe(true);
  });

  it("searches title and body, sorts, and pages with stable totals", async () => {
    const s = await setup();
    const needle = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Alpha", parentId: null });
    await db.update(pageTable).set({ contentText: "the needle lives here" }).where(eq(pageTable.id, needle.id));
    const beta = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Beta", parentId: null });
    for (let index = 0; index < PAGE_INDEX_SIZE + 3; index += 1) {
      await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: `Bulk ${index}`, parentId: null });
    }

    const byTitle = await indexSpacePages(s.ownerCtx, s.workspace.id, s.space.key, { q: "needle" });
    expect(byTitle.rows.map((row) => row.id)).toEqual([needle.id]);
    const byName = await indexSpacePages(s.ownerCtx, s.workspace.id, s.space.key, { q: "Beta" });
    expect(byName.rows.map((row) => row.id)).toEqual([beta.id]);

    const sorted = await indexSpacePages(s.ownerCtx, s.workspace.id, s.space.key, { sort: "title" });
    expect(sorted.rows[0]?.title).toBe("Alpha");
    expect(sorted.rows[1]?.title).toBe("Beta");

    const first = await indexSpacePages(s.ownerCtx, s.workspace.id, s.space.key, { sort: "title" });
    expect(first.total).toBe(PAGE_INDEX_SIZE + 5);
    expect(first.pageCount).toBe(2);
    expect(first.rows).toHaveLength(PAGE_INDEX_SIZE);
    const second = await indexSpacePages(s.ownerCtx, s.workspace.id, s.space.key, { sort: "title", page: 2 });
    expect(second.rows).toHaveLength(5);
    // Out-of-range pages clamp to the last one.
    const clamped = await indexSpacePages(s.ownerCtx, s.workspace.id, s.space.key, { sort: "title", page: 99 });
    expect(clamped.page).toBe(2);
  });
});

describe("indexWorkspacePages", () => {
  it("lists every readable page across spaces and keeps the filters", async () => {
    const s = await setup();
    const otherSpace = await createSpace(s.ownerCtx, s.workspace.id, { key: "OPS", name: "Operations" });
    const eng = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Eng page", parentId: null });
    const ops = await createPage(s.ownerCtx, s.workspace.id, otherSpace.key, { title: "Ops page", parentId: null });

    const all = await indexWorkspacePages(s.memberCtx, s.workspace.id);
    expect(all.rows.map((row) => row.id).sort()).toEqual([eng.id, ops.id].sort());
    expect(new Set(all.rows.map((row) => row.spaceKey))).toEqual(new Set(["ENG", "OPS"]));

    const filtered = await indexWorkspacePages(s.memberCtx, s.workspace.id, { q: "Ops" });
    expect(filtered.rows.map((row) => row.id)).toEqual([ops.id]);
    await expect(indexWorkspacePages(s.strangerCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("index ordering and search details", () => {
  it("treats LIKE wildcards literally and walks the tree as an outline", async () => {
    const s = await setup();
    const parent = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Parent", parentId: null });
    const child = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Child", parentId: parent.id });
    const sibling = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Sibling", parentId: null });
    const percent = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "100% done", parentId: null });
    await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "100 things", parentId: null });

    const outline = await indexSpacePages(s.ownerCtx, s.workspace.id, s.space.key, { sort: "tree" });
    const ids = outline.rows.map((row) => row.id);
    expect(ids.indexOf(child.id)).toBe(ids.indexOf(parent.id) + 1);
    expect(ids.indexOf(sibling.id)).toBeGreaterThan(ids.indexOf(child.id));
    expect(outline.truncated).toBe(false);

    const wildcard = await indexSpacePages(s.ownerCtx, s.workspace.id, s.space.key, { q: "100%" });
    expect(wildcard.rows.map((row) => row.id)).toEqual([percent.id]);
  });
});
