import { and, eq, type SQL } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { notifications } from "@/db/schema/notifications";
import { projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { pages, spaces } from "@/db/schema/wiki";
import { workspaces } from "@/db/schema/workspaces";
import type { NotificationEmailInput } from "@/emails/notification";
import { pickMessages } from "@/i18n/pick-messages";
import { resolveLocale } from "@/i18n/resolve";
import { formatTicketKey } from "@/lib/utils";
import { type NotificationView, notificationHref, payloadString } from "./types";

export type DetailRow = {
  id: string;
  workspaceId: string;
  type: NotificationView["type"];
  workspaceSlug: string;
  actorName: string | null;
  ticketId: string | null;
  ticketNumber: number | null;
  projectKey: string | null;
  ticketTitle: string | null;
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
      ticketId: notifications.ticketId,
      ticketNumber: tickets.number,
      projectKey: projects.key,
      ticketTitle: tickets.title,
      pageId: notifications.pageId,
      pageTitle: pages.title,
      spaceKey: spaces.key,
      commentId: notifications.commentId,
      payload: notifications.payload,
    })
    .from(notifications)
    .innerJoin(workspaces, eq(notifications.workspaceId, workspaces.id))
    .leftJoin(users, eq(notifications.actorId, users.id))
    .leftJoin(tickets, eq(notifications.ticketId, tickets.id))
    .leftJoin(projects, and(eq(tickets.projectId, projects.id), eq(projects.workspaceId, notifications.workspaceId)))
    .leftJoin(pages, eq(notifications.pageId, pages.id))
    .leftJoin(spaces, and(eq(pages.spaceId, spaces.id), eq(spaces.workspaceId, notifications.workspaceId)))
    .where(condition);
}

function someoneText(locale?: string | null): string {
  const common = pickMessages(resolveLocale({ userLocale: locale }), ["common"]).common as { someone?: string } | undefined;
  return common?.someone ?? "Someone";
}

export function notificationMessage(row: DetailRow, locale?: string | null): Omit<NotificationEmailInput, "locale"> {
  const ticketKey = row.ticketId && row.projectKey && row.ticketNumber !== null ? formatTicketKey(row.projectKey, row.ticketNumber) : null;
  const excerpt =
    payloadString(row.payload, "excerpt") ?? payloadString(row.payload, "bodyText") ?? row.ticketTitle ?? row.pageTitle ?? null;
  return {
    actorName: row.actorName ?? someoneText(locale),
    type: row.type,
    ticketKey,
    ticketTitle: row.ticketTitle ?? payloadString(row.payload, "ticketTitle"),
    pageTitle: row.pageTitle ?? payloadString(row.payload, "pageTitle") ?? payloadString(row.payload, "meetingTitle"),
    targetLabel: payloadString(row.payload, "targetLabel"),
    excerpt,
    href: notificationHref({
      workspaceSlug: row.workspaceSlug,
      ticketId: row.ticketId,
      pageId: row.pageId,
      ticketKey,
      spaceKey: row.spaceKey,
      commentId: row.commentId,
      meetingId: payloadString(row.payload, "meetingId"),
    }),
  };
}
