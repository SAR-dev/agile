import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pageDailyViews } from "@/db/schema/wiki";
import { ForbiddenError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { createPage } from "@/lib/wiki/pages";
import { togglePageReaction } from "@/lib/wiki/reactions";
import { getPage } from "@/lib/wiki/read-model";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const member = await createUser({ name: "Reactor" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const ownerCtx = ctxFor(owner.id, "owner");
  const space = await createSpace(ownerCtx, workspace.id, { key: "ENG", name: "Engineering" });
  const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Reacted page", parentId: null });
  return { workspace, space, page, ownerCtx, memberCtx: ctxFor(member.id, "member"), memberId: member.id };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("page reactions", () => {
  it("toggles the caller's reaction and reports counts per viewer", async () => {
    const s = await setup();
    expect(await togglePageReaction(s.memberCtx, s.workspace.id, s.space.key, s.page.id, "👍")).toEqual([
      { emoji: "👍", count: 1, reacted: true },
    ]);
    await togglePageReaction(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, "👍");
    const memberView = await getPage(s.memberCtx, s.workspace.id, s.space.key, s.page.id);
    expect(memberView.reactions).toEqual([{ emoji: "👍", count: 2, reacted: true }]);

    expect(await togglePageReaction(s.memberCtx, s.workspace.id, s.space.key, s.page.id, "👍")).toEqual([
      { emoji: "👍", count: 1, reacted: false },
    ]);
  });

  it("rejects reactions from members without page access", async () => {
    const s = await setup();
    const third = await createUser({ name: "Third" });
    await createMembership({ workspaceId: s.workspace.id, userId: third.id, role: "member" });
    const thirdCtx: Ctx = {
      userId: third.id,
      memberships: new Map([[s.workspace.id, "member"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.memberId, access: "view" }],
    });

    await expect(togglePageReaction(thirdCtx, s.workspace.id, s.space.key, s.page.id, "🎉")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(togglePageReaction(s.memberCtx, s.workspace.id, s.space.key, s.page.id, "🎉")).resolves.toHaveLength(1);
  });
});

describe("page view counts", () => {
  it("increments once per successful view and totals across days", async () => {
    const s = await setup();
    expect((await getPage(s.memberCtx, s.workspace.id, s.space.key, s.page.id)).viewCount).toBe(1);
    expect((await getPage(s.memberCtx, s.workspace.id, s.space.key, s.page.id)).viewCount).toBe(2);
    const rows = await db.select().from(pageDailyViews);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.views).toBe(2);
  });

  it("does not count views rejected by page restrictions", async () => {
    const s = await setup();
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { inheritSpaceAccess: false, grants: [] });
    await expect(getPage(s.memberCtx, s.workspace.id, s.space.key, s.page.id)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.select().from(pageDailyViews)).toHaveLength(0);
    // The owner's own view is the first counted one.
    expect((await getPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id)).viewCount).toBe(1);
  });
});
