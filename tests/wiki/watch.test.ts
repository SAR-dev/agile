import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { notifications } from "@/db/schema/notifications";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { publish } from "@/lib/wiki/drafts";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { addPageComment } from "@/lib/wiki/page-comments";
import { createPage } from "@/lib/wiki/pages";
import { createSpace, updateSpace } from "@/lib/wiki/spaces";
import { pageWatchState, spaceWatchState, togglePageWatch, toggleSpaceWatch } from "@/lib/wiki/watch";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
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
  const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Guide", parentId: null });
  return { owner, member, outsider, workspace, space, page, ownerCtx, memberCtx: ctxFor(member.id, "member"), ctxFor };
}

async function notificationsFor(userId: string) {
  return db.select().from(notifications).where(eq(notifications.userId, userId));
}

beforeEach(async () => {
  await resetTestDb();
});

describe("wiki watchers (C3/F9)", () => {
  it("toggles page and space subscriptions with counts", async () => {
    const s = await setup();
    expect(await togglePageWatch(s.memberCtx, s.workspace.id, s.space.key, s.page.id)).toEqual({ watching: true, count: 1 });
    expect(await pageWatchState(s.memberCtx, s.workspace.id, s.space.key, s.page.id)).toEqual({ watching: true, count: 1 });
    expect(await togglePageWatch(s.memberCtx, s.workspace.id, s.space.key, s.page.id)).toEqual({ watching: false, count: 0 });

    expect(await toggleSpaceWatch(s.memberCtx, s.workspace.id, s.space.key)).toEqual({ watching: true, count: 1 });
    expect(await spaceWatchState(s.ownerCtx, s.workspace.id, s.space.key)).toEqual({ watching: false, count: 1 });
  });

  it("rejects outsiders and members without space access", async () => {
    const s = await setup();
    const outsiderCtx: Ctx = {
      userId: s.outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(togglePageWatch(outsiderCtx, s.workspace.id, s.space.key, s.page.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(toggleSpaceWatch(outsiderCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(NotFoundError);

    await updateSpace(s.ownerCtx, s.workspace.id, s.space.key, { defaultAccess: "none" });
    await expect(toggleSpaceWatch(s.memberCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("notifies page and space watchers on publish, excluding the actor", async () => {
    const s = await setup();
    await togglePageWatch(s.memberCtx, s.workspace.id, s.space.key, s.page.id);
    await toggleSpaceWatch(s.memberCtx, s.workspace.id, s.space.key);

    const first = await publish(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      title: "Guide",
      contentJson: doc("v1"),
      message: null,
      baseVersionId: null,
    });
    expect(first.versionNumber).toBe(1);
    let received = await notificationsFor(s.member.id);
    expect(received.map((row) => row.type)).toEqual(["page_published"]);
    expect(await notificationsFor(s.owner.id)).toEqual([]);

    const second = await publish(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      title: "Guide",
      contentJson: doc("v2"),
      message: null,
      baseVersionId: null,
    });
    expect(second.versionNumber).toBe(2);
    received = await notificationsFor(s.member.id);
    expect(received.map((row) => row.type).sort()).toEqual(["page_published", "page_updated"]);
  });

  it("filters fan-out by current page access on restricted pages", async () => {
    const s = await setup();
    await toggleSpaceWatch(s.memberCtx, s.workspace.id, s.space.key);
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { inheritSpaceAccess: false, grants: [] });

    await publish(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      title: "Guide",
      contentJson: doc("v1"),
      message: null,
      baseVersionId: null,
    });
    // Space watcher without a page grant hears nothing about the restricted page.
    expect(await notificationsFor(s.member.id)).toEqual([]);

    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.member.id, access: "view" }],
    });
    await publish(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      title: "Guide",
      contentJson: doc("v2"),
      message: null,
      baseVersionId: null,
    });
    expect((await notificationsFor(s.member.id)).map((row) => row.type)).toEqual(["page_updated"]);
  });

  it("notifies watchers on page comments without duplicating mention notices", async () => {
    const s = await setup();
    await togglePageWatch(s.memberCtx, s.workspace.id, s.space.key, s.page.id);

    await addPageComment(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { bodyText: "heads up" });
    const received = await notificationsFor(s.member.id);
    expect(received.map((row) => row.type)).toEqual(["page_commented"]);
  });
});
