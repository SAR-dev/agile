import { and, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { feedbackPhotos } from "@/db/schema/feedback";
import { sweepChatFiles } from "@/lib/ai/chat-files";
import { thumbKeyFor } from "@/lib/attachments/thumbnail";
import { logger } from "@/lib/logger";
import { deleteObject } from "@/lib/storage/s3";
import { now } from "@/lib/time";
import { cleanupStatements } from "./cleanup-sql";

const DAY_MS = 86_400_000;

export type CleanupResult = {
  codes: number;
  sessions: number;
  limits: number;
  receipts: number;
  views: number;
  /** Alias of `views` for callers keying on the table name. */
  pageDailyViews: number;
  notifications: number;
  webhookDeliveries: number;
  automationRuns: number;
  aiChats: number;
};

/**
 * Expired-row cleanup, sharing its retention SQL with the standalone worker's
 * daily pass so serverless deployments and worker.js prune the same tables.
 */
export async function runCleanup(at: Date = now()): Promise<CleanupResult> {
  const counts = new Map<string, number>();
  for (const statement of cleanupStatements(at)) {
    const [before, after] = statement.sql.split("$1");
    const query = sql`${sql.raw(before ?? "")}${sql.param(statement.params[0])}${sql.raw(after ?? "")}`;
    const result = await db.execute(query);
    counts.set(statement.label, result.rowCount ?? 0);
  }
  const result: CleanupResult = {
    codes: counts.get("codes") ?? 0,
    sessions: counts.get("sessions") ?? 0,
    limits: counts.get("limits") ?? 0,
    receipts: counts.get("receipts") ?? 0,
    views: counts.get("views") ?? 0,
    pageDailyViews: counts.get("views") ?? 0,
    notifications: counts.get("notifications") ?? 0,
    webhookDeliveries: counts.get("webhookDeliveries") ?? 0,
    automationRuns: counts.get("automationRuns") ?? 0,
    aiChats: counts.get("aiChats") ?? 0,
  };
  logger.info(result, "expired rows removed");
  return result;
}

/**
 * Remove orphaned attachment objects: uploads that stayed `pending` (the
 * browser never finished the PUT/confirm) and soft-deleted rows whose object
 * delete failed earlier. Hard-deletes the rows once the object is gone.
 */
export async function runOrphanAttachmentCleanup(
  at: Date = now(),
  removeObject: (key: string) => Promise<void> = deleteObject,
  cap = 500,
): Promise<{ objects: number; rows: number }> {
  const stalePending = await db
    .select({ id: attachments.id, storageKey: attachments.storageKey })
    .from(attachments)
    .where(
      and(eq(attachments.status, "pending"), isNull(attachments.deletedAt), lt(attachments.createdAt, new Date(at.getTime() - 3_600_000))),
    )
    .limit(cap);
  const softDeleted = await db
    .select({ id: attachments.id, storageKey: attachments.storageKey })
    .from(attachments)
    .where(and(isNotNull(attachments.deletedAt), lt(attachments.deletedAt, new Date(at.getTime() - DAY_MS))))
    .limit(cap);
  let objects = 0;
  let rows = 0;
  for (const row of [...stalePending, ...softDeleted]) {
    try {
      await removeObject(row.storageKey);
      await removeObject(thumbKeyFor(row.storageKey)).catch(() => undefined);
      await db.delete(attachments).where(eq(attachments.id, row.id));
      objects += 1;
      rows += 1;
    } catch (error) {
      logger.warn({ err: error, attachmentId: row.id }, "orphan attachment cleanup failed for one row");
    }
  }
  logger.info({ objects, rows }, "orphan attachments cleaned");
  // Kept out of the counts: this is the same hourly pass, over a different table.
  await sweepChatFiles(at, removeObject, cap);
  return { objects, rows };
}

/**
 * The same housekeeping for feedback photos, plus one case attachments do not
 * have: a photo uploaded to a post or reply that was never submitted. After a day
 * it is soft-deleted here (which also stops it being attached), and removed with
 * the other deleted photos a day later. Mirrored in worker.js.
 */
export async function runFeedbackPhotoCleanup(
  at: Date = now(),
  removeObject: (key: string) => Promise<void> = deleteObject,
  cap = 500,
): Promise<{ feedbackPhotos: number }> {
  await db
    .update(feedbackPhotos)
    .set({ deletedAt: at })
    .where(
      and(
        eq(feedbackPhotos.status, "ready"),
        isNull(feedbackPhotos.postId),
        isNull(feedbackPhotos.replyId),
        isNull(feedbackPhotos.deletedAt),
        lt(feedbackPhotos.createdAt, new Date(at.getTime() - DAY_MS)),
      ),
    );
  const stale = await db
    .select({ id: feedbackPhotos.id, storageKey: feedbackPhotos.storageKey })
    .from(feedbackPhotos)
    .where(
      or(
        and(eq(feedbackPhotos.status, "pending"), lt(feedbackPhotos.createdAt, new Date(at.getTime() - 3_600_000))),
        and(isNotNull(feedbackPhotos.deletedAt), lt(feedbackPhotos.deletedAt, new Date(at.getTime() - DAY_MS))),
      ),
    )
    .limit(cap);
  let removed = 0;
  for (const row of stale) {
    try {
      await removeObject(row.storageKey);
      await removeObject(thumbKeyFor(row.storageKey)).catch(() => undefined);
      await db.delete(feedbackPhotos).where(eq(feedbackPhotos.id, row.id));
      removed += 1;
    } catch (error) {
      logger.warn({ err: error, photoId: row.id }, "feedback photo cleanup failed for one row");
    }
  }
  logger.info({ removed }, "feedback photos cleaned");
  return { feedbackPhotos: removed };
}
