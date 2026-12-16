import { and, eq, type SQL } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { issues } from "@/db/schema/issues";
import { notifications } from "@/db/schema/notifications";
import { projects } from "@/db/schema/projects";
import { pages, spaces } from "@/db/schema/wiki";
import { workspaces } from "@/db/schema/workspaces";
import type { NotificationEmailInput } from "@/emails/notification";
import { pickMessages } from "@/i18n/pick-messages";
import { resolveLocale } from "@/i18n/resolve";
import { formatIssueKey } from "@/lib/utils";
import { type NotificationView, notificationHref, payloadString } from "./types";

export type DetailRow = {
  id: string;
  workspaceId: string;
  type: NotificationView["type"];
  workspaceSlug: string;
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
};

/** Every lookup stays inside the notification's workspace; ids alone are never trusted. */
export function notificationDetails(condition: SQL): Promise<DetailRow[]> {
  return db
    .select({
      id: notifications.id,
      workspaceId: notifications.workspaceId,
      type: notifications.type,
      workspaceSlug: workspaces.slug,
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
    })
    .from(notifications)
    .innerJoin(workspaces, eq(notifications.workspaceId, workspaces.id))
    .leftJoin(users, eq(notifications.actorId, users.id))
    .leftJoin(issues, eq(notifications.issueId, issues.id))
    .leftJoin(projects, and(eq(issues.projectId, projects.id), eq(projects.workspaceId, notifications.workspaceId)))
    .leftJoin(pages, eq(notifications.pageId, pages.id))
    .leftJoin(spaces, and(eq(pages.spaceId, spaces.id), eq(spaces.workspaceId, notifications.workspaceId)))
    .where(condition);
}

function someoneText(locale?: string | null): string {
  const common = pickMessages(resolveLocale({ userLocale: locale }), ["common"]).common as { someone?: string } | undefined;
  return common?.someone ?? "Someone";
}

export function notificationMessage(row: DetailRow, locale?: string | null): Omit<NotificationEmailInput, "locale"> {
  const issueKey = row.issueId && row.projectKey && row.issueNumber !== null ? formatIssueKey(row.projectKey, row.issueNumber) : null;
  const excerpt =
    payloadString(row.payload, "excerpt") ?? payloadString(row.payload, "bodyText") ?? row.issueTitle ?? row.pageTitle ?? null;
  return {
    actorName: row.actorName ?? someoneText(locale),
    type: row.type,
    issueKey,
    issueTitle: row.issueTitle ?? payloadString(row.payload, "issueTitle"),
    pageTitle: row.pageTitle ?? payloadString(row.payload, "pageTitle") ?? payloadString(row.payload, "meetingTitle"),
    targetLabel: payloadString(row.payload, "targetLabel"),
    excerpt,
    href: notificationHref({
      workspaceSlug: row.workspaceSlug,
      issueId: row.issueId,
      pageId: row.pageId,
      issueKey,
      spaceKey: row.spaceKey,
      commentId: row.commentId,
      meetingId: payloadString(row.payload, "meetingId"),
      meetingProjectKey: payloadString(row.payload, "projectKey"),
    }),
  };
}
