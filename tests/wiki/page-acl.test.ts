import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { publish, saveDraft } from "@/lib/wiki/drafts";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { createPage, listTree } from "@/lib/wiki/pages";
import { getPage, recentPages } from "@/lib/wiki/read-model";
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
  const granted = await createUser({ name: "Granted" });
  const other = await createUser({ name: "Other" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: granted.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: other.id, role: "member" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const ownerCtx = ctxFor(owner.id, "owner");
  const space = await createSpace(ownerCtx, workspace.id, { key: "ENG", name: "Engineering" });
  const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Secret plans", parentId: null });
  return {
    workspace,
    space,
    page,
    ownerCtx,
    grantedCtx: ctxFor(granted.id, "member"),
    otherCtx: ctxFor(other.id, "member"),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("page restrictions", () => {
  it("restricting a page hides it from non-granted members everywhere but keeps grants", async () => {
    const s = await setup();
    // Baseline: default space access lets any member view.
    await expect(getPage(s.otherCtx, s.workspace.id, s.space.key, s.page.id)).resolves.toMatchObject({ title: "Secret plans" });

    const grants = await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    expect(grants).toHaveLength(1);

    // Granted member still views (read-only); the other member is forbidden everywhere.
    await expect(getPage(s.grantedCtx, s.workspace.id, s.space.key, s.page.id)).resolves.toMatchObject({
      title: "Secret plans",
      canEdit: false,
      inheritSpaceAccess: false,
    });
    await expect(getPage(s.otherCtx, s.workspace.id, s.space.key, s.page.id)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await listTree(s.grantedCtx, s.workspace.id, s.space.key)).map((p) => p.id)).toContain(s.page.id);
    expect((await listTree(s.otherCtx, s.workspace.id, s.space.key)).map((p) => p.id)).not.toContain(s.page.id);
    expect((await recentPages(s.otherCtx, s.workspace.id)).map((p) => p.id)).not.toContain(s.page.id);
    expect((await recentPages(s.grantedCtx, s.workspace.id)).map((p) => p.id)).toContain(s.page.id);
    // The owner always keeps access and sees the grants.
    const ownerView = await getPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id);
    expect(ownerView.pagePermissions).toHaveLength(1);
    expect(ownerView.pagePermissions[0]?.access).toBe("view");
  });

  it("a view grant cannot edit or publish; upgrading to edit can", async () => {
    const s = await setup();
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    const draft = { title: "Secret plans", contentJson: { type: "doc", content: [{ type: "paragraph" }] }, baseVersionId: null };
    await expect(saveDraft(s.grantedCtx, s.workspace.id, s.space.key, s.page.id, draft)).rejects.toBeInstanceOf(ForbiddenError);

    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "edit" }],
    });
    await saveDraft(s.grantedCtx, s.workspace.id, s.space.key, s.page.id, draft);
    const published = await publish(s.grantedCtx, s.workspace.id, s.space.key, s.page.id, { ...draft, message: null });
    expect(published.versionNumber).toBeGreaterThanOrEqual(1);
  });

  it("only space admins may change restrictions, and re-inheriting clears grants", async () => {
    const s = await setup();
    await expect(
      setPagePermissions(s.grantedCtx, s.workspace.id, s.space.key, s.page.id, { inheritSpaceAccess: false, grants: [] }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    const cleared = await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      inheritSpaceAccess: true,
      grants: [{ userId: s.grantedCtx.userId, access: "edit" }],
    });
    expect(cleared).toEqual([]);
    await expect(getPage(s.otherCtx, s.workspace.id, s.space.key, s.page.id)).resolves.toMatchObject({ inheritSpaceAccess: true });
  });

  it("rejects grants for non-members", async () => {
    const s = await setup();
    const stranger = await createUser();
    await expect(
      setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
        inheritSpaceAccess: false,
        grants: [{ userId: stranger.id, access: "view" }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
