import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import {
  type pages as PagesTable,
  pageWatchers as PW,
  pagePermissions,
  type spaces as SpacesTable,
  spaceWatchers as SW,
  spaceMembers,
} from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { logger } from "@/lib/logger";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx, type WorkspaceRole } from "@/lib/permissions/can";
import { loadSpace, pageAccessOf, pageInSpace, pageWithSpace, spaceResource } from "./shared";

type SpaceRow = typeof SpacesTable.$inferSelect;
type PageRow = typeof PagesTable.$inferSelect;

export type WatchState = { watching: boolean; count: number };

/** Toggle the caller's own page subscription (view access required). */
export async function togglePageWatch(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<WatchState> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const [existing] = await db
    .select({ userId: PW.userId })
    .from(PW)
    .where(and(eq(PW.pageId, page.id), eq(PW.userId, ctx.userId)))
    .limit(1);
  if (existing) await db.delete(PW).where(and(eq(PW.pageId, page.id), eq(PW.userId, ctx.userId)));
  else await db.insert(PW).values({ pageId: page.id, userId: ctx.userId }).onConflictDoNothing();
  return pageWatchState(ctx, workspaceId, spaceKey, pageId);
}

/** Toggle the caller's own space subscription (space view access required). */
export async function toggleSpaceWatch(ctx: Ctx, workspaceId: string, spaceKey: string): Promise<WatchState> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  const [existing] = await db
    .select({ userId: SW.userId })
    .from(SW)
    .where(and(eq(SW.spaceId, space.id), eq(SW.userId, ctx.userId)))
    .limit(1);
  if (existing) await db.delete(SW).where(and(eq(SW.spaceId, space.id), eq(SW.userId, ctx.userId)));
  else await db.insert(SW).values({ spaceId: space.id, userId: ctx.userId }).onConflictDoNothing();
  return spaceWatchState(ctx, workspaceId, spaceKey);
}

export async function pageWatchState(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<WatchState> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const [mine, counted] = await Promise.all([
    db
      .select({ userId: PW.userId })
      .from(PW)
      .where(and(eq(PW.pageId, page.id), eq(PW.userId, ctx.userId)))
      .limit(1),
    db.select({ userId: PW.userId }).from(PW).where(eq(PW.pageId, page.id)),
  ]);
  return { watching: mine.length > 0, count: counted.length };
}

export async function spaceWatchState(ctx: Ctx, workspaceId: string, spaceKey: string): Promise<WatchState> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  const [mine, counted] = await Promise.all([
    db
      .select({ userId: SW.userId })
      .from(SW)
      .where(and(eq(SW.spaceId, space.id), eq(SW.userId, ctx.userId)))
      .limit(1),
    db.select({ userId: SW.userId }).from(SW).where(eq(SW.spaceId, space.id)),
  ]);
  return { watching: mine.length > 0, count: counted.length };
}

/**
 * Page + space watchers who can currently view this page (C3/F9). Access is
 * re-resolved per recipient so revoking a grant stops notifications instead
 * of leaking the page title into an inbox forever.
 */
export async function pageWatcherIds(workspaceId: string, space: SpaceRow, page: PageRow): Promise<string[]> {
  const [pageRows, spaceRows] = await Promise.all([
    db.select({ userId: PW.userId }).from(PW).where(eq(PW.pageId, page.id)),
    db.select({ userId: SW.userId }).from(SW).where(eq(SW.spaceId, space.id)),
  ]);
  const candidates = [...new Set([...pageRows.map((r) => r.userId), ...spaceRows.map((r) => r.userId)])];
  if (candidates.length === 0) return [];
  const [memberRows, spaceMemberRows, grantRows] = await Promise.all([
    db
      .select({ userId: memberships.userId, role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), inArray(memberships.userId, candidates))),
    db
      .select({ userId: spaceMembers.userId, access: spaceMembers.access })
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, space.id), inArray(spaceMembers.userId, candidates))),
    db
      .select({ userId: pagePermissions.userId, access: pagePermissions.access })
      .from(pagePermissions)
      .where(and(eq(pagePermissions.pageId, page.id), inArray(pagePermissions.userId, candidates))),
  ]);
  const roleByUser = new Map(memberRows.map((row) => [row.userId, row.role]));
  const spaceAccessByUser = new Map(spaceMemberRows.map((row) => [row.userId, row.access]));
  const grantByUser = new Map(grantRows.map((row) => [row.userId, row.access]));
  return candidates.filter((userId) => {
    const role = roleByUser.get(userId) as WorkspaceRole | undefined;
    if (!role) return false;
    const shim: Ctx = {
      userId,
      memberships: new Map([[workspaceId, role]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    return (
      pageAccessOf(shim, workspaceId, {
        space,
        memberAccess: spaceAccessByUser.get(userId) ?? null,
        inheritSpaceAccess: page.inheritSpaceAccess,
        grantAccess: grantByUser.get(userId) ?? null,
      }) !== "none"
    );
  });
}

export type PageWatchEvent = "page_published" | "page_updated" | "page_commented";

/** Fan-out for publish/edit events: notifies page+space watchers except the actor. Never throws. */
export async function notifyPageWatchers(input: {
  workspaceId: string;
  space: SpaceRow;
  page: PageRow;
  actorId: string;
  type: PageWatchEvent;
  pageCommentId?: string;
  excludeUserIds?: ReadonlySet<string>;
}): Promise<void> {
  try {
    const freshPage = (await pageInSpace(input.space.id, input.page.id).catch(() => null)) ?? input.page;
    const ids = await pageWatcherIds(input.workspaceId, input.space, freshPage);
    const targets = ids.filter((userId) => userId !== input.actorId && !(input.excludeUserIds?.has(userId) ?? false));
    await Promise.all(
      targets.map((userId) =>
        notifyUser({
          userId,
          workspaceId: input.workspaceId,
          actorId: input.actorId,
          type: input.type,
          pageId: input.page.id,
          ...(input.pageCommentId ? { pageCommentId: input.pageCommentId } : {}),
          payload: { spaceKey: input.space.key, pageTitle: input.page.title },
        }).catch((error) => logger.error({ err: error, pageId: input.page.id }, "wiki watcher notification failed")),
      ),
    );
  } catch (error) {
    logger.error({ err: error, pageId: input.page.id }, "wiki watcher fan-out failed");
  }
}
