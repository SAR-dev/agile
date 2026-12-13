import { and, asc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { notifications } from "@/db/schema/notifications";
import { pageDailyViews, pages, spaces } from "@/db/schema/wiki";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { loadSpace, pageInSpace, spaceResource } from "./shared";
import { administeredSpaceIds } from "./verification";
import { STALE_AFTER_DAYS } from "./verification-state";

/**
 * Stale-content radar (C2): pages that are both untouched and unviewed for
 * 90+ days, listed for the space admins who own them (C1) with one-click
 * owner nudges. The daily due-scan also nudges owners automatically;
 * repeat nudges for the same page are deduped over a 7-day window.
 */
export type StalePageItem = {
  pageId: string;
  title: string;
  spaceKey: string;
  spaceName: string;
  owner: { id: string; name: string } | null;
  lastViewedOn: string | null;
  totalViews: number;
  updatedAt: string;
};

export const STALE_NUDGE_DEDUPE_DAYS = 7;

const PageOwner = alias(users, "page_owner");

function staleCutoff(from: Date): string {
  return new Date(from.getTime() - STALE_AFTER_DAYS * 86_400_000).toISOString().slice(0, 10);
}

async function staleRows(workspaceId: string, spaceIds: string[], asOf: Date) {
  const cutoff = staleCutoff(asOf);
  // Aggregate only this call's spaces' views (was: every workspace's page
  // views, recomputed per workspace in the daily scan).
  const viewAgg = db
    .select({
      pageId: pageDailyViews.pageId,
      lastViewedOn: sql<string | null>`max(${pageDailyViews.day})`.as("last_viewed_on"),
      totalViews: sql<number>`coalesce(sum(${pageDailyViews.views}), 0)::int`.as("total_views"),
    })
    .from(pageDailyViews)
    .innerJoin(pages, eq(pages.id, pageDailyViews.pageId))
    .where(inArray(pages.spaceId, spaceIds))
    .groupBy(pageDailyViews.pageId)
    .as("page_view_agg");
  return db
    .select({
      pageId: pages.id,
      title: pages.title,
      spaceKey: spaces.key,
      spaceName: spaces.name,
      ownerId: pages.ownerId,
      ownerName: PageOwner.name,
      verifiedById: pages.verifiedById,
      createdBy: pages.createdBy,
      workspaceId: spaces.workspaceId,
      lastViewedOn: viewAgg.lastViewedOn,
      totalViews: viewAgg.totalViews,
      updatedAt: pages.updatedAt,
    })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(PageOwner, eq(PageOwner.id, pages.ownerId))
    .leftJoin(viewAgg, eq(viewAgg.pageId, pages.id))
    .where(
      and(
        eq(spaces.workspaceId, workspaceId),
        isNull(spaces.archivedAt),
        isNull(pages.deletedAt),
        isNull(pages.archivedAt),
        inArray(pages.spaceId, spaceIds),
        lte(pages.updatedAt, new Date(`${cutoff}T00:00:00Z`)),
        or(isNull(viewAgg.lastViewedOn), lte(viewAgg.lastViewedOn, cutoff)),
      ),
    )
    .orderBy(asc(viewAgg.lastViewedOn), asc(pages.updatedAt))
    .limit(200);
}

/** Stale pages across spaces the caller administers (optionally one space, admin-gated). */
export async function listStalePages(ctx: Ctx, workspaceId: string, spaceKey?: string): Promise<StalePageItem[]> {
  let spaceIds: string[];
  if (spaceKey) {
    const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
    assertCan(ctx, "space:access", { workspaceId, space: spaceResource(space, memberAccess) });
    spaceIds = [space.id];
  } else {
    spaceIds = await administeredSpaceIds(ctx, workspaceId);
  }
  if (spaceIds.length === 0) return [];
  const rows = await staleRows(workspaceId, spaceIds, now());
  return rows.map((row) => ({
    pageId: row.pageId,
    title: row.title,
    spaceKey: row.spaceKey,
    spaceName: row.spaceName,
    owner: row.ownerId ? { id: row.ownerId, name: row.ownerName ?? "Unknown" } : null,
    lastViewedOn: row.lastViewedOn,
    totalViews: Number(row.totalViews ?? 0),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

async function recentlyNudged(userId: string, pageId: string): Promise<boolean> {
  const since = new Date(now().getTime() - STALE_NUDGE_DEDUPE_DAYS * 86_400_000);
  const [row] = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.type, "page_review_due"),
        eq(notifications.pageId, pageId),
        gt(notifications.createdAt, since),
      ),
    )
    .limit(1);
  return Boolean(row);
}

async function sendStaleNudge(row: {
  pageId: string;
  title: string;
  spaceKey: string;
  workspaceId: string;
  ownerId: string | null;
  verifiedById: string | null;
  createdBy: string;
}): Promise<boolean> {
  if (!row.ownerId) return false;
  if (await recentlyNudged(row.ownerId, row.pageId)) return false;
  const actorId =
    row.verifiedById && row.verifiedById !== row.ownerId ? row.verifiedById : row.createdBy !== row.ownerId ? row.createdBy : row.ownerId;
  await notifyUser({
    userId: row.ownerId,
    workspaceId: row.workspaceId,
    actorId,
    type: "page_review_due",
    pageId: row.pageId,
    payload: { spaceKey: row.spaceKey, pageTitle: row.title },
  });
  return true;
}

/** Manual one-click nudge from the radar (space admin or the page owner). */
export async function nudgeStalePageOwner(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<{ notified: boolean }> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  const page = await pageInSpace(space.id, pageId);
  const isSpaceAdmin = can(ctx, "space:access", { workspaceId, space: spaceResource(space, memberAccess) });
  if (!isSpaceAdmin && page.ownerId !== ctx.userId) throw new ForbiddenError("Forbidden");
  if (!page.ownerId) throw new NotFoundError("Page has no owner to remind");
  const notified = await sendStaleNudge({
    pageId: page.id,
    title: page.title,
    spaceKey: space.key,
    workspaceId,
    ownerId: page.ownerId,
    verifiedById: page.verifiedById,
    createdBy: page.createdBy,
  });
  return { notified };
}

/** Daily pass (worker due-scan route): nudge owners of stale pages, deduped per week. */
export async function scanStalePageAlerts(asOf = now()): Promise<{ notified: number }> {
  const spacesRows = await db.select({ id: spaces.id, workspaceId: spaces.workspaceId }).from(spaces).where(isNull(spaces.archivedAt));
  const workspacesToSpaces = new Map<string, string[]>();
  for (const row of spacesRows) {
    const list = workspacesToSpaces.get(row.workspaceId) ?? [];
    list.push(row.id);
    workspacesToSpaces.set(row.workspaceId, list);
  }
  let notifiedCount = 0;
  for (const [workspaceId, spaceIds] of workspacesToSpaces) {
    const rows = await staleRows(workspaceId, spaceIds, asOf);
    for (const row of rows) {
      if (await sendStaleNudge(row)) notifiedCount += 1;
    }
  }
  return { notified: notifiedCount };
}
