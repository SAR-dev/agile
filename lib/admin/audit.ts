import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import type { Ctx } from "@/lib/permissions/can";

const recentAccess = new Map<string, number>();

/** Avoid one audit row per server component on the same admin page view. */
export async function logAdminAccess(ctx: Ctx, action: string, targetType: string, targetId: string, detail?: Record<string, unknown>) {
  const key = `${ctx.userId}:${action}:${targetId}`;
  if (Date.now() - (recentAccess.get(key) ?? 0) < 60_000) return;
  recentAccess.set(key, Date.now());
  await logAdminAction(ctx, action, targetType, targetId, detail);
}

/** Records a privileged action. Callers must have already checked isSystemAdmin(ctx). */
export async function logAdminAction(
  ctx: Ctx,
  action: string,
  targetType: string,
  targetId?: string | null,
  detail?: Record<string, unknown> | null,
): Promise<void> {
  await db.insert(adminAudit).values({
    actorId: ctx.userId,
    action,
    targetType,
    targetId: targetId ?? null,
    detail: detail ?? null,
  });
}
