import { and, desc, eq, gt, isNotNull, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { issues } from "@/db/schema/issues";
import { notifications } from "@/db/schema/notifications";
import { projects } from "@/db/schema/projects";
import { pages, spaces } from "@/db/schema/wiki";
import { workspaces } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, isOwnerIn } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { now } from "@/lib/time";
import { formatIssueKey } from "@/lib/utils";
import {
  type NotificationTab,
  type NotificationView,
  notificationHref,
  notificationKind,
  notificationPriority,
  payloadString,
} from "./types";

type Row = {
  id: string;
  type: NotificationView["type"];
  readAt: Date | null;
  snoozedUntil: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  actorId: string | null;
  actorName: string | null;
  actorAvatarKey: string | null;
  issueId: string | null;
  issueNumber: number | null;
  projectKey: string | null;
  issueTitle: string | null;
  pageId: string | null;
  pageTitle: string | null;
  spaceKey: string | null;
  commentId: string | null;
  payload: Record<string, unknown> | null;
  workspaceSlug: string;
};

function toView(row: Row): NotificationView {
  const issueKey = row.issueId && row.projectKey && row.issueNumber !== null ? formatIssueKey(row.projectKey, row.issueNumber) : null;
  return {
    id: row.id,
    actor: { id: row.actorId ?? "", name: row.actorName ?? "", src: avatarSrc(row.actorId ?? "", row.actorAvatarKey) },
    type: row.type,
    issueKey,
    issueTitle: row.issueTitle ?? payloadString(row.payload, "issueTitle"),
    pageTitle: row.pageTitle ?? payloadString(row.payload, "pageTitle") ?? payloadString(row.payload, "meetingTitle"),
    excerpt: payloadString(row.payload, "excerpt"),
    createdAt: row.createdAt.toISOString(),
    read: row.readAt !== null,
    snoozedUntil: row.snoozedUntil?.toISOString() ?? null,
    archived: row.archivedAt !== null,
    priority: notificationPriority(row.type),
    targetHref: notificationHref({
      workspaceSlug: row.workspaceSlug,
      issueId: row.issueId,
      pageId: row.pageId,
      issueKey,
      spaceKey: row.spaceKey,
      commentId: row.commentId,
      meetingId: payloadString(row.payload, "meetingId"),
      meetingProjectKey: payloadString(row.payload, "projectKey"),
    }),
    kind: notificationKind(row.type),
  };
}

/** All list reads join actor, issue and page and are scoped to the current user and workspace. */
function query(ctx: Ctx, workspaceId: string, tab: NotificationTab = "all", limit?: number, extra?: SQL): Promise<Row[]> {
  const conditions: SQL[] = [eq(notifications.userId, ctx.userId), eq(notifications.workspaceId, workspaceId)];
  // Restricted projects (Phase 11): their issue notifications stay hidden from unlisted members.
  if (!isOwnerIn(ctx, workspaceId)) {
    conditions.push(
      sql`(${notifications.issueId} is null or not exists (select 1 from "project_members" r where r.project_id = ${projects.id}) or exists (select 1 from "project_members" pm where pm.project_id = ${projects.id} and pm.user_id = ${ctx.userId}))`,
    );
  }
  // Inbox visibility (B2): snoozed items wait in their tab, archived items
  // only show in Archived; "any" is the unfiltered fetch for mutations.
  const stamp = now();
  if (tab === "archived") {
    conditions.push(isNotNull(notifications.archivedAt));
  } else if (tab === "snoozed") {
    conditions.push(isNull(notifications.archivedAt), gt(notifications.snoozedUntil, stamp));
  } else if (tab !== "any") {
    conditions.push(
      isNull(notifications.archivedAt),
      or(isNull(notifications.snoozedUntil), lte(notifications.snoozedUntil, stamp)) as SQL,
    );
  }
  if (tab === "unread") conditions.push(isNull(notifications.readAt));
  if (tab === "mentions") conditions.push(eq(notifications.type, "mentioned"));
  if (extra) conditions.push(extra);
  const base = db
    .select({
      id: notifications.id,
      type: notifications.type,
      readAt: notifications.readAt,
      snoozedUntil: notifications.snoozedUntil,
      archivedAt: notifications.archivedAt,
      createdAt: notifications.createdAt,
      actorId: notifications.actorId,
      actorName: users.name,
      actorAvatarKey: users.avatarKey,
      issueId: notifications.issueId,
      issueNumber: issues.number,
      projectKey: projects.key,
      issueTitle: issues.title,
      pageId: notifications.pageId,
      pageTitle: pages.title,
      spaceKey: spaces.key,
      commentId: notifications.commentId,
      payload: notifications.payload,
      workspaceSlug: workspaces.slug,
    })
    .from(notifications)
    .innerJoin(workspaces, eq(notifications.workspaceId, workspaces.id))
    .leftJoin(users, eq(notifications.actorId, users.id))
    .leftJoin(issues, eq(notifications.issueId, issues.id))
    .leftJoin(projects, and(eq(issues.projectId, projects.id), eq(projects.workspaceId, notifications.workspaceId)))
    .leftJoin(pages, eq(notifications.pageId, pages.id))
    .leftJoin(spaces, and(eq(pages.spaceId, spaces.id), eq(spaces.workspaceId, notifications.workspaceId)))
    .where(and(...conditions))
    // Priority first (B2: mentions/assignments), then unread, then newest.
    .orderBy(
      sql`case when ${notifications.type} in ('mentioned', 'assigned') then 0 else 1 end`,
      sql`case when ${notifications.readAt} is null then 0 else 1 end`,
      desc(notifications.createdAt),
      desc(notifications.id),
    );
  return limit === undefined ? base : base.limit(limit);
}

/** Newest-first inbox window; older rows stay reachable via search/activity surfaces. */
export const INBOX_LIMIT = 200;

export async function listForWorkspace(ctx: Ctx, workspaceId: string, tab: NotificationTab = "all"): Promise<NotificationView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  return (await query(ctx, workspaceId, tab, INBOX_LIMIT)).map(toView);
}

export async function unreadCount(ctx: Ctx, workspaceId: string): Promise<number> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const stamp = now();
  const conditions: SQL[] = [
    eq(notifications.userId, ctx.userId),
    eq(notifications.workspaceId, workspaceId),
    isNull(notifications.readAt),
    isNull(notifications.archivedAt),
    or(isNull(notifications.snoozedUntil), lte(notifications.snoozedUntil, stamp)) as SQL,
  ];
  if (!isOwnerIn(ctx, workspaceId)) {
    conditions.push(
      sql`(${notifications.issueId} is null or not exists (select 1 from "issues" i join "project_members" r on r.project_id = i.project_id where i.id = ${notifications.issueId}) or exists (select 1 from "issues" i join "project_members" pm on pm.project_id = i.project_id where i.id = ${notifications.issueId} and pm.user_id = ${ctx.userId}))`,
    );
  }
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(...conditions));
  return rows[0]?.count ?? 0;
}

/** Inbox filter counts for the sidebar: one aggregate over the caller's visible notifications. */
export async function filterCounts(ctx: Ctx, workspaceId: string): Promise<{ unread: number; mentions: number; snoozed: number }> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const stamp = now();
  const conditions: SQL[] = [
    eq(notifications.userId, ctx.userId),
    eq(notifications.workspaceId, workspaceId),
    isNull(notifications.archivedAt),
  ];
  if (!isOwnerIn(ctx, workspaceId)) {
    conditions.push(
      sql`(${notifications.issueId} is null or not exists (select 1 from "issues" i join "project_members" r on r.project_id = i.project_id where i.id = ${notifications.issueId}) or exists (select 1 from "issues" i join "project_members" pm on pm.project_id = i.project_id where i.id = ${notifications.issueId} and pm.user_id = ${ctx.userId}))`,
    );
  }
  // Same visibility rules as the lists: snoozed items leave Unread and Mentions until they wake up.
  const awake = sql`(${notifications.snoozedUntil} is null or ${notifications.snoozedUntil} <= ${stamp})`;
  const [row] = await db
    .select({
      unread: sql<number>`count(*) filter (where ${notifications.readAt} is null and ${awake})::int`,
      mentions: sql<number>`count(*) filter (where ${notifications.type} = 'mentioned' and ${awake})::int`,
      snoozed: sql<number>`count(*) filter (where ${notifications.snoozedUntil} > ${stamp})::int`,
    })
    .from(notifications)
    .where(and(...conditions));
  return { unread: row?.unread ?? 0, mentions: row?.mentions ?? 0, snoozed: row?.snoozed ?? 0 };
}

async function fetchView(ctx: Ctx, workspaceId: string, id: string): Promise<NotificationView> {
  const [view] = (await query(ctx, workspaceId, "any", undefined, eq(notifications.id, id))).map(toView);
  if (!view) throw new NotFoundError("Notification not found");
  return view;
}

export async function markRead(ctx: Ctx, workspaceId: string, id: string): Promise<NotificationView> {
  assertCan(ctx, "workspace:view", { workspaceId });
  await db
    .update(notifications)
    .set({ readAt: now(), snoozedUntil: null })
    .where(
      and(
        eq(notifications.id, id),
        eq(notifications.userId, ctx.userId),
        eq(notifications.workspaceId, workspaceId),
        isNull(notifications.readAt),
      ),
    );
  return fetchView(ctx, workspaceId, id);
}

export async function markAllRead(ctx: Ctx, workspaceId: string): Promise<{ count: number }> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .update(notifications)
    .set({ readAt: now(), snoozedUntil: null })
    .where(
      and(
        eq(notifications.userId, ctx.userId),
        eq(notifications.workspaceId, workspaceId),
        isNull(notifications.readAt),
        isNull(notifications.archivedAt),
      ),
    )
    .returning({ id: notifications.id });
  return { count: rows.length };
}

/**
 * Snooze (or unsnooze with `until: null`) one of the caller's notifications
 * (B2). The instant must be in the future and at most 30 days out.
 */
export async function snoozeNotification(ctx: Ctx, workspaceId: string, id: string, until: string | null): Promise<NotificationView> {
  assertCan(ctx, "workspace:view", { workspaceId });
  let snoozedUntil: Date | null = null;
  if (until !== null) {
    const parsed = new Date(until);
    const stamp = now().getTime();
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= stamp || parsed.getTime() > stamp + 30 * 86_400_000) {
      throw new ValidationError("Snooze until must be in the future and within 30 days", { until: "invalid" });
    }
    snoozedUntil = parsed;
  }
  await db
    .update(notifications)
    .set({ snoozedUntil })
    .where(and(eq(notifications.id, id), eq(notifications.userId, ctx.userId), eq(notifications.workspaceId, workspaceId)));
  return fetchView(ctx, workspaceId, id);
}

/** Archive (or unarchive) one of the caller's notifications (B2). Archiving clears any snooze. */
export async function archiveNotification(ctx: Ctx, workspaceId: string, id: string, archived: boolean): Promise<NotificationView> {
  assertCan(ctx, "workspace:view", { workspaceId });
  await db
    .update(notifications)
    .set({ archivedAt: archived ? now() : null, ...(archived ? { snoozedUntil: null } : {}) })
    .where(and(eq(notifications.id, id), eq(notifications.userId, ctx.userId), eq(notifications.workspaceId, workspaceId)));
  return fetchView(ctx, workspaceId, id);
}

/** Bell dropdown: newest notifications for this user in this workspace only. */
export async function listRecent(ctx: Ctx, workspaceId: string, limit = 8): Promise<NotificationView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  return (await query(ctx, workspaceId, "all", limit)).map(toView);
}
