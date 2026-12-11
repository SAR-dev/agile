import { and, desc, eq, isNull, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { issues } from "@/db/schema/issues";
import { notifications } from "@/db/schema/notifications";
import { projects } from "@/db/schema/projects";
import { pages, spaces } from "@/db/schema/wiki";
import { workspaces } from "@/db/schema/workspaces";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, isOwnerIn } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { formatIssueKey } from "@/lib/utils";
import { type NotificationTab, type NotificationView, notificationHref, notificationKind, payloadString } from "./types";

type Row = {
  id: string;
  type: NotificationView["type"];
  readAt: Date | null;
  createdAt: Date;
  actorId: string | null;
  actorName: string | null;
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
    actor: { id: row.actorId ?? "", name: row.actorName ?? "Someone" },
    type: row.type,
    issueKey,
    issueTitle: row.issueTitle ?? payloadString(row.payload, "issueTitle"),
    pageTitle: row.pageTitle ?? payloadString(row.payload, "pageTitle"),
    excerpt: payloadString(row.payload, "excerpt"),
    createdAt: row.createdAt.toISOString(),
    read: row.readAt !== null,
    targetHref: notificationHref({
      workspaceSlug: row.workspaceSlug,
      issueId: row.issueId,
      pageId: row.pageId,
      issueKey,
      spaceKey: row.spaceKey,
      commentId: row.commentId,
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
  if (tab === "unread") conditions.push(isNull(notifications.readAt));
  if (tab === "mentions") conditions.push(eq(notifications.type, "mentioned"));
  if (extra) conditions.push(extra);
  const base = db
    .select({
      id: notifications.id,
      type: notifications.type,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
      actorId: notifications.actorId,
      actorName: users.name,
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
    .orderBy(desc(notifications.createdAt), desc(notifications.id));
  return limit === undefined ? base : base.limit(limit);
}

export async function listForWorkspace(ctx: Ctx, workspaceId: string, tab: NotificationTab = "all"): Promise<NotificationView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  return (await query(ctx, workspaceId, tab)).map(toView);
}

export async function unreadCount(ctx: Ctx, workspaceId: string): Promise<number> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const conditions: SQL[] = [
    eq(notifications.userId, ctx.userId),
    eq(notifications.workspaceId, workspaceId),
    isNull(notifications.readAt),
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

export async function markRead(ctx: Ctx, workspaceId: string, id: string): Promise<NotificationView> {
  assertCan(ctx, "workspace:view", { workspaceId });
  await db
    .update(notifications)
    .set({ readAt: now() })
    .where(
      and(
        eq(notifications.id, id),
        eq(notifications.userId, ctx.userId),
        eq(notifications.workspaceId, workspaceId),
        isNull(notifications.readAt),
      ),
    );
  const [view] = (await query(ctx, workspaceId, "all", undefined, eq(notifications.id, id))).map(toView);
  if (!view) throw new NotFoundError("Notification not found");
  return view;
}

export async function markAllRead(ctx: Ctx, workspaceId: string): Promise<{ count: number }> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .update(notifications)
    .set({ readAt: now() })
    .where(and(eq(notifications.userId, ctx.userId), eq(notifications.workspaceId, workspaceId), isNull(notifications.readAt)))
    .returning({ id: notifications.id });
  return { count: rows.length };
}

/** Bell dropdown: newest notifications for this user in this workspace only. */
export async function listRecent(ctx: Ctx, workspaceId: string, limit = 8): Promise<NotificationView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  return (await query(ctx, workspaceId, "all", limit)).map(toView);
}
