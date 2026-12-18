"use server";

import { z } from "zod";
import type { NotificationBellData } from "@/components/notifications/notification-bell";
import type { ActionResult } from "@/lib/action-result";
import * as service from "@/lib/notifications/service";
import type { NotificationView } from "@/lib/notifications/types";
import { assertCan } from "@/lib/permissions/can";
import * as workspaceService from "@/lib/workspaces/service";
import { requireCtx, runAction } from "./_result";

const markSchema = z.object({ workspaceId: z.uuid(), id: z.uuid() });
const snoozeSchema = z.object({ workspaceId: z.uuid(), id: z.uuid(), until: z.iso.datetime().nullable() });
const archiveSchema = z.object({ workspaceId: z.uuid(), id: z.uuid(), archived: z.boolean() });
const allSchema = z.object({ workspaceId: z.uuid() });
const bellSchema = z.object({ ws: z.string().min(1).max(64) });

/** Top-bar bell data for the shared shell: unread count plus the most recent items. */
export async function notificationBellAction(input: unknown): Promise<ActionResult<NotificationBellData>> {
  return runAction(async () => {
    const data = bellSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    const [unreadCount, items] = await Promise.all([service.unreadCount(ctx, workspace.id), service.listRecent(ctx, workspace.id, 6)]);
    return { unreadCount, items, href: `/w/${workspace.slug}/notifications`, workspaceId: workspace.id };
  });
}

/** Sidebar counts for the Notifications filters (unread, mentions, snoozed). */
export async function notificationCountsAction(
  input: unknown,
): Promise<ActionResult<{ unread: number; mentions: number; snoozed: number }>> {
  return runAction(async () => {
    const data = bellSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    return service.filterCounts(ctx, workspace.id);
  });
}

export async function markNotificationReadAction(input: unknown): Promise<ActionResult<NotificationView>> {
  return runAction(async () => {
    const data = markSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "workspace:view", { workspaceId: data.workspaceId });
    return service.markRead(ctx, data.workspaceId, data.id);
  });
}

export async function snoozeNotificationAction(input: unknown): Promise<ActionResult<NotificationView>> {
  return runAction(async () => {
    const data = snoozeSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "workspace:view", { workspaceId: data.workspaceId });
    return service.snoozeNotification(ctx, data.workspaceId, data.id, data.until);
  });
}

export async function archiveNotificationAction(input: unknown): Promise<ActionResult<NotificationView>> {
  return runAction(async () => {
    const data = archiveSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "workspace:view", { workspaceId: data.workspaceId });
    return service.archiveNotification(ctx, data.workspaceId, data.id, data.archived);
  });
}

export async function markAllNotificationsReadAction(input: unknown): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const data = allSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "workspace:view", { workspaceId: data.workspaceId });
    return service.markAllRead(ctx, data.workspaceId);
  });
}
