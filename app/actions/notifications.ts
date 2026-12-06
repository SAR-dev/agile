"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import * as service from "@/lib/notifications/service";
import type { NotificationView } from "@/lib/notifications/types";
import { assertCan } from "@/lib/permissions/can";
import { requireCtx, runAction } from "./_result";

const markSchema = z.object({ workspaceId: z.uuid(), id: z.uuid() });
const allSchema = z.object({ workspaceId: z.uuid() });

export async function markNotificationReadAction(input: unknown): Promise<ActionResult<NotificationView>> {
  return runAction(async () => {
    const data = markSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "workspace:view", { workspaceId: data.workspaceId });
    return service.markRead(ctx, data.workspaceId, data.id);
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
