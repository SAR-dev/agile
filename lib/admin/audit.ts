import { desc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { users } from "@/db/schema/identity";
import { NotFoundError } from "@/lib/errors";
import { type Ctx, isSystemAdmin } from "@/lib/permissions/can";

const recentAccess = new Map<string, number>();

/** Avoid one audit row per server component on the same admin page view. */
export async function logAdminAccess(ctx: Ctx, action: string, targetType: string, targetId: string, detail?: Record<string, unknown>) {
  const key = `${ctx.userId}:${action}:${targetId}`;
  if (Date.now() - (recentAccess.get(key) ?? 0) < 60_000) return;
  // Bound the in-memory dedup map: drop the oldest half once it grows past 1,000 entries.
  if (recentAccess.size > 1000) {
    for (const oldest of [...recentAccess.keys()].slice(0, 500)) recentAccess.delete(oldest);
  }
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

export type AdminAuditView = {
  id: string;
  action: string;
  /** Null actor means the CLI ran the action, not a signed-in admin. */
  actorName: string | null;
  actorEmail: string | null;
  targetType: string;
  targetId: string | null;
  detail: Record<string, unknown> | null;
  createdAt: Date;
};

/** Newest-first audit rows for the `/admin/audit` viewer. System admins only. */
export async function listAudit(ctx: Ctx, input: { limit?: number; action?: string | null } = {}): Promise<AdminAuditView[]> {
  if (!isSystemAdmin(ctx)) throw new NotFoundError("Not found");
  const limit = Math.min(200, Math.max(1, input.limit ?? 100));
  const action = input.action?.trim();
  return db
    .select({
      id: adminAudit.id,
      action: adminAudit.action,
      actorName: users.name,
      actorEmail: users.email,
      targetType: adminAudit.targetType,
      targetId: adminAudit.targetId,
      detail: adminAudit.detail,
      createdAt: adminAudit.createdAt,
    })
    .from(adminAudit)
    .leftJoin(users, eq(users.id, adminAudit.actorId))
    .where(action ? eq(adminAudit.action, action) : undefined)
    .orderBy(desc(adminAudit.createdAt))
    .limit(limit);
}
