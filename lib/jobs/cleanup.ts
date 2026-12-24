import { and, eq, isNotNull, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookReceipts } from "@/db/schema/api";
import { attachments } from "@/db/schema/attachments";
import { feedbackPhotos } from "@/db/schema/feedback";
import { loginCodes, rateLimits, sessions } from "@/db/schema/identity";
import { pageDailyViews } from "@/db/schema/wiki";
import { thumbKeyFor } from "@/lib/attachments/thumbnail";
import { logger } from "@/lib/logger";
import { deleteObject } from "@/lib/storage/s3";
import { now } from "@/lib/time";

const DAY_MS = 86_400_000;

/**
 * Expired-row cleanup, ported from the standalone worker's daily pass so
 * serverless deployments can run it from a cron endpoint instead.
 */
export async function runCleanup(at: Date = now()): Promise<{ codes: number; sessions: number; limits: number; receipts: number }> {
  const codes = await db
    .delete(loginCodes)
    .where(lt(loginCodes.expiresAt, new Date(at.getTime() - 7 * DAY_MS)))
    .returning({ id: loginCodes.tokenHash });
  const expiredSessions = await db
    .delete(sessions)
    .where(lt(sessions.expiresAt, new Date(at.getTime() - 7 * DAY_MS)))
    .returning({ id: sessions.tokenHash });
  const limits = await db
    .delete(rateLimits)
    .where(lt(rateLimits.windowStart, new Date(at.getTime() - 2 * 3_600_000)))
    .returning({ id: rateLimits.key });
  // Inbound delivery receipts (G2/G9) only need to outlive a provider's retry window.
  const receipts = await db
    .delete(webhookReceipts)
    .where(lt(webhookReceipts.receivedAt, new Date(at.getTime() - 30 * DAY_MS)))
    .returning({ id: webhookReceipts.id });
  // Page-view history is retention-bound (400 days): the header total is a
  // rolling approximation, and the table stops growing forever.
  const views = await db
    .delete(pageDailyViews)
    .where(lt(pageDailyViews.day, new Date(at.getTime() - 400 * DAY_MS).toISOString().slice(0, 10)))
    .returning({ pageId: pageDailyViews.pageId });
  const result = {
    codes: codes.length,
    sessions: expiredSessions.length,
    limits: limits.length,
    receipts: receipts.length,
    views: views.length,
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
