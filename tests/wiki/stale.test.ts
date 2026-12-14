import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { notifications } from "@/db/schema/notifications";
import { pageDailyViews, pages } from "@/db/schema/wiki";
import { ForbiddenError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
import { listStalePages, nudgeStalePageOwner, scanStalePageAlerts } from "@/lib/wiki/stale";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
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
  return { owner, member, workspace, space, ownerCtx, memberCtx: ctxFor(member.id, "member"), ctxFor };
}

async function oldPage(s: Awaited<ReturnType<typeof setup>>, title: string) {
  const [row] = await db
    .insert(pages)
    .values({
      spaceId: s.space.id,
      title,
      createdBy: s.owner.id,
      ownerId: s.member.id,
      updatedAt: new Date("2026-01-01T00:00:00Z"),
      createdAt: new Date("2026-01-01T00:00:00Z"),
    })
    .returning({ id: pages.id });
  if (!row) throw new Error("insert failed");
  return row.id;
}

beforeEach(async () => {
  await resetTestDb();
});

describe("stale-content radar (C2)", () => {
  it("lists untouched+unviewed pages for admins, excluding viewed/recent/archived ones", async () => {
    const s = await setup();
    const staleId = await oldPage(s, "Ancient");
    const viewedId = await oldPage(s, "Still read");
    await db.insert(pageDailyViews).values({ pageId: viewedId, day: "2026-12-11", views: 3 });
    await db.insert(pageDailyViews).values({ pageId: staleId, day: "2026-02-01", views: 2 });
    await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Fresh", parentId: null });
    const archivedId = await oldPage(s, "Archived old");
    await db.update(pages).set({ archivedAt: new Date() }).where(eq(pages.id, archivedId));

    const rows = await listStalePages(s.ownerCtx, s.workspace.id, s.space.key);
    expect(rows.map((row) => row.title)).toEqual(["Ancient"]);
    expect(rows[0]).toMatchObject({ lastViewedOn: "2026-02-01", totalViews: 2, owner: { id: s.member.id, name: "Member" } });

    await expect(listStalePages(s.memberCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("nudges the owner once per week, manually and via the daily scan", async () => {
    const s = await setup();
    const staleId = await oldPage(s, "Ancient");

    expect(await nudgeStalePageOwner(s.ownerCtx, s.workspace.id, s.space.key, staleId)).toEqual({ notified: true });
    expect(await nudgeStalePageOwner(s.ownerCtx, s.workspace.id, s.space.key, staleId)).toEqual({ notified: false });
    expect(await scanStalePageAlerts()).toEqual({ notified: 0 });

    const rows = await db.select().from(notifications).where(eq(notifications.type, "page_review_due"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: s.member.id, pageId: staleId });

    await expect(nudgeStalePageOwner(s.memberCtx, s.workspace.id, s.space.key, staleId)).resolves.toBeDefined();
  });

  it("daily scan notifies each stale owner once", async () => {
    const s = await setup();
    await oldPage(s, "Ancient");
    expect(await scanStalePageAlerts()).toEqual({ notified: 1 });
    expect(await scanStalePageAlerts()).toEqual({ notified: 0 });
    expect(await db.select().from(notifications).where(eq(notifications.type, "page_review_due"))).toHaveLength(1);
  });

  it("forbids nudges from members who are neither owner nor space admin", async () => {
    const s = await setup();
    const staleId = await oldPage(s, "Ancient");
    const stranger = await createUser({ name: "Stranger" });
    await createMembership({ workspaceId: s.workspace.id, userId: stranger.id, role: "member" });
    await expect(nudgeStalePageOwner(s.ctxFor(stranger.id, "member"), s.workspace.id, s.space.key, staleId)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});
