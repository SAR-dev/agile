import { and, asc, desc, eq, gte, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { apiTokens } from "@/db/schema/api";
import { attachments } from "@/db/schema/attachments";
import { comments } from "@/db/schema/comments";
import { sessions, users } from "@/db/schema/identity";
import { projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { pageDailyViews, pages, spaces } from "@/db/schema/wiki";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { NotFoundError } from "@/lib/errors";
import { type Ctx, isSystemAdmin } from "@/lib/permissions/can";
import { now } from "@/lib/time";

/**
 * Installation-wide usage aggregates for the system-admin activity page.
 * Everything here is computed from data the app already records (sessions,
 * daily wiki view totals, timestamps, token last-used, attachment sizes) and
 * is aggregate-only: no per-user browsing history is collected or shown.
 * System admins only, like the audit viewer.
 */

export const DORMANT_DAYS = 90;
export const STALE_TOKEN_DAYS = 90;

const DAY_MS = 86_400_000;

function assertAdmin(ctx: Ctx): void {
  if (!isSystemAdmin(ctx)) throw new NotFoundError("Not found");
}

function daysAgo(asOf: Date, days: number): Date {
  return new Date(asOf.getTime() - days * DAY_MS);
}

export type ActivitySummary = {
  activeUsers1d: number;
  activeUsers7d: number;
  activeUsers30d: number;
  signIns30d: number;
  dormantCount: number;
  dormantUsers: { id: string; name: string; email: string; lastLoginAt: Date | null }[];
};

export async function getActivitySummary(ctx: Ctx, asOf: Date = now()): Promise<ActivitySummary> {
  assertAdmin(ctx);
  const d1 = daysAgo(asOf, 1);
  const d7 = daysAgo(asOf, 7);
  const d30 = daysAgo(asOf, 30);
  const dormantCutoff = daysAgo(asOf, DORMANT_DAYS);
  const dormantCondition = or(isNull(users.lastLoginAt), lt(users.lastLoginAt, dormantCutoff));

  const [[activity], [signIns], [dormant], dormantUsers] = await Promise.all([
    db
      .select({
        active1d: sql<number>`count(distinct ${sessions.userId}) filter (where ${sessions.lastSeenAt} >= ${d1})`,
        active7d: sql<number>`count(distinct ${sessions.userId}) filter (where ${sessions.lastSeenAt} >= ${d7})`,
        active30d: sql<number>`count(distinct ${sessions.userId}) filter (where ${sessions.lastSeenAt} >= ${d30})`,
      })
      .from(sessions)
      .where(isNull(sessions.revokedAt)),
    db.select({ n: sql<number>`count(*)::int` }).from(sessions).where(gte(sessions.createdAt, d30)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(and(isNull(users.deactivatedAt), dormantCondition)),
    db
      .select({ id: users.id, name: users.name, email: users.email, lastLoginAt: users.lastLoginAt })
      .from(users)
      .where(and(isNull(users.deactivatedAt), dormantCondition))
      .orderBy(sql`${users.lastLoginAt} asc nulls first`)
      .limit(10),
  ]);

  return {
    activeUsers1d: Number(activity?.active1d ?? 0),
    activeUsers7d: Number(activity?.active7d ?? 0),
    activeUsers30d: Number(activity?.active30d ?? 0),
    signIns30d: Number(signIns?.n ?? 0),
    dormantCount: Number(dormant?.n ?? 0),
    dormantUsers,
  };
}

export type RecentSession = {
  id: string;
  userName: string;
  userEmail: string;
  createdAt: Date;
  lastSeenAt: Date | null;
  userAgent: string | null;
  ip: string | null;
};

/** Most recently seen live sessions across all users, newest first. */
export async function listRecentSessions(ctx: Ctx, asOf: Date = now(), limit = 15): Promise<RecentSession[]> {
  assertAdmin(ctx);
  const rows = await db
    .select({
      id: sessions.id,
      userName: users.name,
      userEmail: users.email,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      userAgent: sessions.userAgent,
      ip: sessions.ip,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(isNull(sessions.revokedAt), gte(sessions.expiresAt, asOf)))
    .orderBy(sql`${sessions.lastSeenAt} desc nulls last`)
    .limit(Math.min(100, Math.max(1, limit)));
  return rows;
}

export type WikiActivity = {
  topPages: { title: string; spaceKey: string; spaceName: string; workspaceName: string; views: number }[];
  topSpaces: { spaceKey: string; spaceName: string; workspaceName: string; views: number }[];
  neverViewedCount: number;
  neverViewedPages: { title: string; spaceKey: string; workspaceName: string; updatedAt: Date }[];
};

export async function getWikiActivity(ctx: Ctx, asOf: Date = now()): Promise<WikiActivity> {
  assertAdmin(ctx);
  const sinceDay = daysAgo(asOf, 29).toISOString().slice(0, 10);
  const views30d = sql<number>`coalesce(sum(${pageDailyViews.views}), 0)::int`;
  const neverViewedWhere = and(
    isNull(pages.deletedAt),
    isNull(pages.archivedAt),
    isNotNull(pages.currentVersionId),
    isNull(spaces.archivedAt),
    sql`not exists (select 1 from ${pageDailyViews} where ${pageDailyViews.pageId} = ${pages.id})`,
  );

  const [topPages, topSpaces, [neverCount], neverViewedPages] = await Promise.all([
    db
      .select({
        title: pages.title,
        spaceKey: spaces.key,
        spaceName: spaces.name,
        workspaceName: workspaces.name,
        views: views30d.as("views"),
      })
      .from(pageDailyViews)
      .innerJoin(pages, eq(pages.id, pageDailyViews.pageId))
      .innerJoin(spaces, eq(spaces.id, pages.spaceId))
      .innerJoin(workspaces, eq(workspaces.id, spaces.workspaceId))
      .where(gte(pageDailyViews.day, sinceDay))
      .groupBy(pages.id, spaces.key, spaces.name, workspaces.name)
      .orderBy(desc(views30d))
      .limit(10),
    db
      .select({
        spaceKey: spaces.key,
        spaceName: spaces.name,
        workspaceName: workspaces.name,
        views: views30d.as("views"),
      })
      .from(pageDailyViews)
      .innerJoin(pages, eq(pages.id, pageDailyViews.pageId))
      .innerJoin(spaces, eq(spaces.id, pages.spaceId))
      .innerJoin(workspaces, eq(workspaces.id, spaces.workspaceId))
      .where(gte(pageDailyViews.day, sinceDay))
      .groupBy(spaces.id, spaces.key, spaces.name, workspaces.name)
      .orderBy(desc(views30d))
      .limit(5),
    db.select({ n: sql<number>`count(*)::int` }).from(pages).innerJoin(spaces, eq(spaces.id, pages.spaceId)).where(neverViewedWhere),
    db
      .select({
        title: pages.title,
        spaceKey: spaces.key,
        workspaceName: workspaces.name,
        updatedAt: pages.updatedAt,
      })
      .from(pages)
      .innerJoin(spaces, eq(spaces.id, pages.spaceId))
      .innerJoin(workspaces, eq(workspaces.id, spaces.workspaceId))
      .where(neverViewedWhere)
      .orderBy(asc(pages.updatedAt))
      .limit(10),
  ]);

  return {
    topPages: topPages.map((row) => ({ ...row, views: Number(row.views) })),
    topSpaces: topSpaces.map((row) => ({ ...row, views: Number(row.views) })),
    neverViewedCount: Number(neverCount?.n ?? 0),
    neverViewedPages,
  };
}

export type ContentActivity = {
  weeks: { week: string; tickets: number; comments: number }[];
  workspaceRanking: { id: string; name: string; slug: string; archived: boolean; tickets: number; members: number }[];
};

export async function getContentActivity(ctx: Ctx, asOf: Date = now()): Promise<ContentActivity> {
  assertAdmin(ctx);
  const since = daysAgo(asOf, 8 * 7);
  const weekOf = (table: typeof tickets | typeof comments) => sql<Date>`date_trunc('week', ${table.createdAt})`;

  const [ticketWeeks, commentWeeks, workspaceRows, memberCounts, ticketCounts] = await Promise.all([
    db
      .select({ week: weekOf(tickets), n: sql<number>`count(*)::int` })
      .from(tickets)
      .where(and(gte(tickets.createdAt, since), isNull(tickets.deletedAt)))
      .groupBy(weekOf(tickets))
      .orderBy(weekOf(tickets)),
    db
      .select({ week: weekOf(comments), n: sql<number>`count(*)::int` })
      .from(comments)
      .where(and(gte(comments.createdAt, since), isNull(comments.deletedAt)))
      .groupBy(weekOf(comments))
      .orderBy(weekOf(comments)),
    db.select({ id: workspaces.id, name: workspaces.name, slug: workspaces.slug, archivedAt: workspaces.archivedAt }).from(workspaces),
    db.select({ workspaceId: memberships.workspaceId, n: sql<number>`count(*)::int` }).from(memberships).groupBy(memberships.workspaceId),
    db
      .select({ workspaceId: projects.workspaceId, n: sql<number>`count(*)::int` })
      .from(projects)
      .innerJoin(tickets, and(eq(tickets.projectId, projects.id), isNull(tickets.deletedAt)))
      .groupBy(projects.workspaceId),
  ]);

  const byWeek = new Map<string, { week: string; tickets: number; comments: number }>();
  const keyOf = (week: Date | string) => new Date(week).toISOString().slice(0, 10);
  for (const row of ticketWeeks) {
    const key = keyOf(row.week);
    byWeek.set(key, { week: key, tickets: Number(row.n), comments: 0 });
  }
  for (const row of commentWeeks) {
    const key = keyOf(row.week);
    const existing = byWeek.get(key) ?? { week: key, tickets: 0, comments: 0 };
    existing.comments = Number(row.n);
    byWeek.set(key, existing);
  }

  const membersByWorkspace = new Map(memberCounts.map((row) => [row.workspaceId, Number(row.n)]));
  const ticketsByWorkspace = new Map(ticketCounts.map((row) => [row.workspaceId, Number(row.n)]));
  const workspaceRanking = workspaceRows
    .map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      archived: row.archivedAt !== null,
      tickets: ticketsByWorkspace.get(row.id) ?? 0,
      members: membersByWorkspace.get(row.id) ?? 0,
    }))
    .sort((a, b) => b.tickets - a.tickets)
    .slice(0, 10);

  return { weeks: [...byWeek.values()].sort((a, b) => a.week.localeCompare(b.week)), workspaceRanking };
}

export type StorageActivity = {
  byWorkspace: { id: string; name: string; slug: string; usedBytes: number; quotaBytes: number | null }[];
  largest: { id: string; filename: string; workspaceName: string; sizeBytes: number; createdAt: Date }[];
};

/** Attachment bytes per workspace against quota, plus the largest single files. */
export async function getStorageActivity(ctx: Ctx): Promise<StorageActivity> {
  assertAdmin(ctx);
  const usedBytes = sql<number>`coalesce(sum(${attachments.sizeBytes}), 0)::float8`;
  const [byWorkspace, largest] = await Promise.all([
    db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        usedBytes: usedBytes.as("used_bytes"),
        quotaBytes: workspaces.attachmentQuotaBytes,
      })
      .from(workspaces)
      .leftJoin(
        attachments,
        and(eq(attachments.workspaceId, workspaces.id), eq(attachments.status, "ready"), isNull(attachments.deletedAt)),
      )
      .groupBy(workspaces.id, workspaces.name, workspaces.slug, workspaces.attachmentQuotaBytes)
      .orderBy(desc(usedBytes))
      .limit(10),
    db
      .select({
        id: attachments.id,
        filename: attachments.filename,
        workspaceName: workspaces.name,
        sizeBytes: attachments.sizeBytes,
        createdAt: attachments.createdAt,
      })
      .from(attachments)
      .innerJoin(workspaces, eq(workspaces.id, attachments.workspaceId))
      .where(and(eq(attachments.status, "ready"), isNull(attachments.deletedAt)))
      .orderBy(desc(attachments.sizeBytes))
      .limit(10),
  ]);
  return {
    byWorkspace: byWorkspace.map((row) => ({ ...row, usedBytes: Number(row.usedBytes) })),
    largest,
  };
}

export type StaleApiToken = {
  id: string;
  name: string;
  tokenPrefix: string;
  workspaceName: string;
  creatorName: string;
  creatorEmail: string;
  createdAt: Date;
  lastUsedAt: Date | null;
};

/** Live API tokens never used, or unused for over STALE_TOKEN_DAYS — revoke candidates. */
export async function getStaleApiTokens(ctx: Ctx, asOf: Date = now()): Promise<{ count: number; tokens: StaleApiToken[] }> {
  assertAdmin(ctx);
  const cutoff = daysAgo(asOf, STALE_TOKEN_DAYS);
  const staleWhere = and(isNull(apiTokens.revokedAt), or(isNull(apiTokens.lastUsedAt), lt(apiTokens.lastUsedAt, cutoff)));
  const [[countRow], tokens] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(apiTokens).where(staleWhere),
    db
      .select({
        id: apiTokens.id,
        name: apiTokens.name,
        tokenPrefix: apiTokens.tokenPrefix,
        workspaceName: workspaces.name,
        creatorName: users.name,
        creatorEmail: users.email,
        createdAt: apiTokens.createdAt,
        lastUsedAt: apiTokens.lastUsedAt,
      })
      .from(apiTokens)
      .innerJoin(workspaces, eq(workspaces.id, apiTokens.workspaceId))
      .innerJoin(users, eq(users.id, apiTokens.createdBy))
      .where(staleWhere)
      .orderBy(sql`${apiTokens.lastUsedAt} asc nulls first`)
      .limit(15),
  ]);
  return { count: Number(countRow?.n ?? 0), tokens };
}
