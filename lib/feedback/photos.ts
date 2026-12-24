import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import type { z } from "zod";
import { db } from "@/db/index";
import { feedbackPhotos as Ph } from "@/db/schema/feedback";
import { extension, replaceExtension, sanitizeName } from "@/lib/attachments/filename";
import { formatMegabytes } from "@/lib/attachments/shared";
import { isThumbnailableMime, makeThumbnail, thumbKeyFor } from "@/lib/attachments/thumbnail";
import { scanBuffer, virusScanEffective, virusScanTarget } from "@/lib/attachments/virus-scan";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { resolveUploadLimits } from "@/lib/images/context";
import { getImageSettings, resolveContextPolicy } from "@/lib/images/policy";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { deleteObject, fetchObject, headObject, presignGet, presignPut, putObject } from "@/lib/storage/s3";
import { sanitizePhoto } from "./sanitize";
import { FEEDBACK_PHOTO_MIME_TYPES, type requestPhotoSchema } from "./schemas";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const UPLOAD_TTL = 600;

export type FeedbackPhotoView = { id: string; name: string; mimeType: string; url: string; thumbUrl: string };

function toView(row: { id: string; filename: string; mimeType: string }): FeedbackPhotoView {
  const url = `/api/feedback/photos/${row.id}`;
  return { id: row.id, name: row.filename, mimeType: row.mimeType, url, thumbUrl: `${url}?thumb=1` };
}

async function feedbackSettings() {
  const stored = (await getImageSettings()).contexts.feedback;
  const limits = resolveUploadLimits("feedback", stored);
  return {
    policy: resolveContextPolicy(stored),
    maxBytes: limits.maxImageBytes,
    maxFiles: limits.maxFiles,
    userBytes: stored.maxUserStorageBytes,
  };
}

/** What the photo picker needs to know; `maxFiles: 0` means uploads are off. */
export async function getPhotoLimits(): Promise<{ maxFiles: number; maxBytes: number }> {
  const { maxFiles, maxBytes } = await feedbackSettings();
  return { maxFiles, maxBytes };
}

const tooLarge = (maxBytes: number) =>
  new ValidationError({ key: "fileTooLarge", values: { limit: formatMegabytes(maxBytes) } }, { sizeBytes: "tooLarge" });
const uploadsOff = () => new ValidationError({ key: "feedback.uploadsOff" });

/** Serialises one user's storage accounting and throws when `additionalBytes` would not fit. */
async function assertUserQuota(tx: Tx, userId: string, additionalBytes: number, excludeBytes: number, limit: number) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`feedback:${userId}`}))`);
  const [row] = await tx
    .select({ total: sql`coalesce(sum(${Ph.sizeBytes}), 0)` })
    .from(Ph)
    .where(and(eq(Ph.uploaderId, userId), isNull(Ph.deletedAt)));
  if (Number(row?.total ?? 0) - excludeBytes + additionalBytes > limit) {
    throw new ValidationError({ key: "feedback.storageFull", values: { limit: formatMegabytes(limit) } });
  }
}

/** Reserves a pending photo and returns a presigned PUT; `confirmPhotoUpload` checks the bytes. */
export async function requestPhotoUpload(ctx: Ctx, input: z.output<typeof requestPhotoSchema>) {
  const { maxBytes, maxFiles, userBytes } = await feedbackSettings();
  if (maxFiles === 0) throw uploadsOff();
  if (input.sizeBytes > maxBytes) throw tooLarge(maxBytes);

  const storageKey = `feedback/${ctx.userId}/incoming/${randomUUID()}-${sanitizeName(input.filename)}`;
  const row = await db.transaction(async (tx) => {
    await assertUserQuota(tx, ctx.userId, input.sizeBytes, 0, userBytes);
    const [inserted] = await tx
      .insert(Ph)
      .values({ uploaderId: ctx.userId, filename: input.filename, mimeType: input.mimeType, sizeBytes: input.sizeBytes, storageKey })
      .returning({ id: Ph.id });
    if (!inserted) throw new Error("Photo insert returned no row");
    return inserted;
  });
  const uploadUrl = await presignPut(storageKey, input.mimeType, input.sizeBytes, UPLOAD_TTL);
  return { photoId: row.id, uploadUrl, method: "PUT" as const, contentType: input.mimeType, expiresInSeconds: UPLOAD_TTL };
}

async function findOwnPending(ctx: Ctx, photoId: string) {
  const [row] = await db
    .select()
    .from(Ph)
    .where(and(eq(Ph.id, photoId), eq(Ph.uploaderId, ctx.userId), eq(Ph.status, "pending"), isNull(Ph.deletedAt)));
  if (!row) throw new NotFoundError("Not found");
  return row;
}

async function removeObjects(key: string): Promise<void> {
  for (const target of [key, thumbKeyFor(key)]) {
    await deleteObject(target).catch((error) => logger.warn({ err: error }, "feedback photo object delete failed"));
  }
}

async function discard(row: { id: string; storageKey: string }): Promise<void> {
  await removeObjects(row.storageKey);
  await db.delete(Ph).where(and(eq(Ph.id, row.id), eq(Ph.status, "pending")));
}

/**
 * Checks, scans and processes the uploaded bytes, then stores the result under a
 * new key. The browser holds a presigned PUT for the incoming key only, so it
 * cannot swap the bytes after they were checked. A rejected upload is removed.
 */
export async function confirmPhotoUpload(ctx: Ctx, photoId: string): Promise<FeedbackPhotoView> {
  const row = await findOwnPending(ctx, photoId);
  const { policy, maxBytes, maxFiles, userBytes } = await feedbackSettings();
  const head = await headObject(row.storageKey);
  if (!head) throw new ValidationError({ key: "feedback.notReceived" });

  const reject = async (error: ValidationError): Promise<never> => {
    await discard(row);
    throw error;
  };
  if (maxFiles === 0) return reject(uploadsOff());
  if (head.contentLength > maxBytes) return reject(tooLarge(maxBytes));

  const uploaded = await fetchObject(row.storageKey);
  const sniffed = (await fileTypeFromBuffer(uploaded))?.mime;
  // APNG is a PNG that sniffs under its own name.
  const mime = sniffed === "image/apng" ? "image/png" : sniffed;
  if (!mime || !(FEEDBACK_PHOTO_MIME_TYPES as readonly string[]).includes(mime)) {
    return reject(new ValidationError({ key: "feedback.photoType" }));
  }

  const scanSettings = await virusScanEffective();
  if (scanSettings.active) {
    const scan = await scanBuffer(uploaded, { ...virusScanTarget(), timeoutMs: scanSettings.timeoutMs });
    if (scan.status === "infected") {
      logger.warn({ photoId: row.id, detection: scan.detection }, "virus detected in upload");
      return reject(new ValidationError({ key: "virusDetected", values: { name: scan.detection } }, { file: "infected" }));
    }
    if (scan.status === "error") {
      logger.warn({ photoId: row.id, error: scan.message, failClosed: scanSettings.failClosed }, "virus scan failed");
      if (scanSettings.failClosed) {
        return reject(new ValidationError({ key: "virusScanUnavailable" }, { file: "scannerUnavailable" }));
      }
    }
  }

  let processed: Awaited<ReturnType<typeof sanitizePhoto>>;
  try {
    processed = await sanitizePhoto(uploaded, mime, policy);
  } catch (error) {
    logger.warn({ err: error, photoId: row.id }, "feedback photo processing failed");
    return reject(new ValidationError({ key: "feedback.photoFailed" }));
  }
  const bytes = processed?.bytes ?? uploaded;
  const mimeType = processed?.mimeType ?? mime;
  const ext = processed?.extension ?? (mime === "image/jpeg" ? "jpg" : mime.slice("image/".length));
  const filename = extension(row.filename) === ext ? row.filename : replaceExtension(row.filename, ext);
  const storageKey = `feedback/${ctx.userId}/${randomUUID()}.${ext}`;

  await putObject(storageKey, bytes, mimeType);
  if (isThumbnailableMime(mimeType) && policy.thumbnailWidth > 0) {
    try {
      const thumb = await makeThumbnail(bytes, { width: policy.thumbnailWidth, quality: policy.thumbnailQuality });
      await putObject(thumbKeyFor(storageKey), thumb, "image/webp");
    } catch (error) {
      logger.warn({ err: error, photoId: row.id }, "thumbnail generation failed; serving original");
    }
  }

  try {
    const updated = await db.transaction(async (tx) => {
      // The pending row already counts at its declared size.
      await assertUserQuota(tx, ctx.userId, bytes.length, row.sizeBytes, userBytes);
      const [fresh] = await tx
        .update(Ph)
        .set({ status: "ready", storageKey, filename, mimeType, sizeBytes: bytes.length, originalSizeBytes: uploaded.length })
        .where(and(eq(Ph.id, row.id), eq(Ph.status, "pending"), isNull(Ph.deletedAt)))
        .returning({ id: Ph.id, filename: Ph.filename, mimeType: Ph.mimeType });
      if (!fresh) throw new ValidationError({ key: "feedback.photoUnavailable" });
      return fresh;
    });
    await removeObjects(row.storageKey);
    return toView(updated);
  } catch (error) {
    await removeObjects(storageKey);
    if (error instanceof ValidationError) await discard(row);
    throw error;
  }
}

/** Drops a photo the caller added but has not posted. */
export async function cancelPhotoUpload(ctx: Ctx, photoId: string): Promise<{ id: string }> {
  const [row] = await db
    .delete(Ph)
    .where(and(eq(Ph.id, photoId), eq(Ph.uploaderId, ctx.userId), isNull(Ph.postId), isNull(Ph.replyId), isNull(Ph.deletedAt)))
    .returning({ id: Ph.id, storageKey: Ph.storageKey });
  if (!row) throw new NotFoundError("Not found");
  await removeObjects(row.storageKey);
  return { id: row.id };
}

/** Links the caller's ready, unused photos to a new post or reply, inside its transaction. */
export async function attachPhotos(tx: Tx, ctx: Ctx, parent: { postId: string } | { replyId: string }, photoIds: string[]) {
  if (photoIds.length === 0) return;
  const { maxFiles } = await feedbackSettings();
  if (maxFiles === 0) throw uploadsOff();
  if (photoIds.length > maxFiles) {
    throw new ValidationError({ key: "tooManyFiles", values: { limit: maxFiles } }, { photoIds: "tooMany" });
  }
  for (const [position, id] of photoIds.entries()) {
    const linked = await tx
      .update(Ph)
      .set({ ...parent, position })
      .where(
        and(
          eq(Ph.id, id),
          eq(Ph.uploaderId, ctx.userId),
          eq(Ph.status, "ready"),
          isNull(Ph.postId),
          isNull(Ph.replyId),
          isNull(Ph.deletedAt),
        ),
      )
      .returning({ id: Ph.id });
    if (linked.length === 0) throw new ValidationError({ key: "feedback.photoUnavailable" }, { photoIds: "unavailable" });
  }
}

export async function listPhotos(postId: string, replyIds: string[]) {
  const rows = await db
    .select({ id: Ph.id, filename: Ph.filename, mimeType: Ph.mimeType, postId: Ph.postId, replyId: Ph.replyId })
    .from(Ph)
    .where(and(isNull(Ph.deletedAt), or(eq(Ph.postId, postId), inArray(Ph.replyId, replyIds))))
    .orderBy(asc(Ph.position));
  return rows.map((row) => ({ ...toView(row), postId: row.postId, replyId: row.replyId }));
}

/** A short-lived URL for a photo. Any signed-in user may see a posted photo; an unposted one is its uploader's. */
export async function photoDownloadUrl(
  ctx: Ctx,
  photoId: string,
  { thumb = false, download = false }: { thumb?: boolean; download?: boolean } = {},
): Promise<string> {
  const [row] = await db
    .select()
    .from(Ph)
    .where(and(eq(Ph.id, photoId), eq(Ph.status, "ready"), isNull(Ph.deletedAt)));
  if (!row || (!row.postId && !row.replyId && row.uploaderId !== ctx.userId)) throw new NotFoundError("Not found");
  const useThumb = thumb && !download && (await headObject(thumbKeyFor(row.storageKey))) !== null;
  return presignGet(useThumb ? thumbKeyFor(row.storageKey) : row.storageKey, { filename: sanitizeName(row.filename), inline: !download });
}
