import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { users as U } from "@/db/schema/identity";
import { ticketEvents as IE } from "@/db/schema/tickets";
import { env } from "@/lib/env";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { isUploadContext, maxBytesForMimeType, type UploadContext } from "@/lib/images/context";
import { DEFAULT_IMAGE_POLICY, getImagePolicy, getUploadLimitsSafe, resolveContextPolicy } from "@/lib/images/policy";
import { processImage } from "@/lib/images/process";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { deleteObject, fetchObject, fetchObjectStream, fetchPrefix, headObject, presignPut, putObject } from "@/lib/storage/s3";
import { getVideoPolicySafe, isVideoContext } from "@/lib/videos/policy";
import { skipReason } from "@/lib/videos/process";
import { enqueueVideoJob } from "@/lib/videos/queue";
import { extension, replaceExtension, sanitizeName } from "./filename";
import { EXTENSION_MIME, SNIFFED_BLOCKED_EXTENSIONS } from "./limits";
import { assertQuotaFits, assertTargetFileCount, findOwned, formatMegabytes, resolveUploadTarget, toView, validateUpload } from "./shared";
import { isThumbnailableMime, makeThumbnail, thumbKeyFor } from "./thumbnail";
import type { AttachmentView, RequestUploadResult } from "./types";
import { scanStream, virusScanEffective, virusScanTarget } from "./virus-scan";

const UPLOAD_TTL = 600;

/**
 * Validate an upload and create a pending attachment row, then return a
 * presigned PUT. The bytes are not stored yet; `confirmUpload` runs after the
 * browser PUT and re-checks the real size and content type. The file belongs
 * to an ticket, a wiki page or a meeting.
 */
/** The context must fit the parent: pages are wiki-only, tickets are ticket/comment, meetings use the ticket policy. */
function resolveContext(targetKind: "ticket" | "page" | "meeting", context: UploadContext | undefined): UploadContext {
  if (targetKind === "page") {
    if (context && context !== "wiki") throw new ValidationError("Invalid upload context for a wiki page");
    return "wiki";
  }
  if (targetKind === "meeting") {
    if (context && context !== "ticket") throw new ValidationError("Invalid upload context for a meeting");
    return "ticket";
  }
  if (context && context !== "ticket" && context !== "comment") throw new ValidationError("Invalid upload context for an ticket");
  return context ?? "ticket";
}

export async function requestUpload(
  ctx: Ctx,
  input: {
    ticketId?: string;
    pageId?: string;
    meetingId?: string;
    context?: UploadContext;
    filename: string;
    sizeBytes: number;
    mimeType: string;
  },
): Promise<RequestUploadResult> {
  const target = await resolveUploadTarget(ctx, input);
  const uploadContext = resolveContext(target.kind, input.context);
  const limits = await getUploadLimitsSafe(uploadContext);
  const maxBytes = maxBytesForMimeType(limits, input.mimeType);
  await validateUpload(input.filename, input.sizeBytes, target.workspaceId, db, maxBytes);

  const segment =
    target.kind === "page" ? `pages/${target.pageId}` : target.kind === "meeting" ? `meetings/${target.meetingId}` : target.ticketId;
  const storageKey = `${target.workspaceId}/${segment}/${randomUUID()}-${sanitizeName(input.filename)}`;
  // Quota reservation is atomic: the advisory lock serializes pending-row
  // creation per workspace so concurrent requests cannot oversubscribe it.
  const row = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${target.workspaceId}))`);
    await validateUpload(input.filename, input.sizeBytes, target.workspaceId, tx, maxBytes);
    if (uploadContext === "ticket" || uploadContext === "wiki") {
      await assertTargetFileCount(tx, target, uploadContext, limits.maxFiles);
    }
    const [inserted] = await tx
      .insert(A)
      .values({
        workspaceId: target.workspaceId,
        uploaderId: ctx.userId,
        ticketId: target.kind === "ticket" ? target.ticketId : null,
        pageId: target.kind === "page" ? target.pageId : null,
        meetingId: target.kind === "meeting" ? target.meetingId : null,
        filename: input.filename,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        uploadContext,
        storageKey,
        status: "pending",
      })
      .returning({ id: A.id });
    return inserted;
  });
  if (!row) throw new ValidationError("Upload could not be started");

  const uploadUrl = await presignPut(storageKey, input.mimeType, input.sizeBytes, UPLOAD_TTL);
  return { attachmentId: row.id, uploadUrl, method: "PUT", contentType: input.mimeType, expiresInSeconds: UPLOAD_TTL };
}

/**
 * Called after the browser PUT. Verifies the object exists, re-reads its real
 * size, sniffs the content to confirm the declared type, then flips the row to
 * ready. A file whose bytes are an executable is removed and rejected.
 */
export async function confirmUpload(ctx: Ctx, attachmentId: string): Promise<AttachmentView> {
  const row = await findOwned(ctx, attachmentId);
  if (row.uploaderId !== ctx.userId) throw new ForbiddenError("Not your upload");
  if (row.status !== "pending") throw new ValidationError("This upload has already been processed");

  const head = await headObject(row.storageKey);
  if (!head) throw new ValidationError("The file was not received; please try again");
  const context: UploadContext = isUploadContext(row.uploadContext) ? row.uploadContext : row.pageId ? "wiki" : "ticket";
  const limits = await getUploadLimitsSafe(context);

  // Sniff the real content type from the first bytes and reject executables.
  const prefix = await fetchPrefix(row.storageKey);
  const sniffed = prefix.length > 0 ? await fileTypeFromBuffer(prefix) : null;
  if (sniffed && SNIFFED_BLOCKED_EXTENSIONS.has(sniffed.ext)) {
    await deleteObject(row.storageKey);
    await db.delete(A).where(eq(A.id, row.id));
    throw new ValidationError("That file type is not allowed");
  }

  const resolvedMime = sniffed?.mime ?? EXTENSION_MIME[extension(row.filename)] ?? row.mimeType;
  // Checked against the sniffed type, not the declared one: a client must not pick a kind with a larger limit.
  const maxBytes = maxBytesForMimeType(limits, resolvedMime);
  if (head.contentLength > maxBytes) {
    await deleteObject(row.storageKey);
    await db.delete(A).where(eq(A.id, row.id));
    throw new ValidationError({ key: "fileTooLarge", values: { limit: formatMegabytes(maxBytes) } }, { sizeBytes: "tooLarge" });
  }
  const originalSizeBytes = head.contentLength;

  // Virus scan before any derived copy (processing/thumbnail) is produced.
  // Detection deletes the object and row; scanner errors follow the admin
  // fail-closed/fail-open policy.
  const scanSettings = await virusScanEffective();
  if (scanSettings.active) {
    const scan = await scanStream(await fetchObjectStream(row.storageKey), {
      ...virusScanTarget(),
      timeoutMs: scanSettings.timeoutMs,
    });
    if (scan.status === "infected") {
      logger.warn({ attachmentId: row.id, filename: row.filename, detection: scan.detection }, "virus detected in upload");
      await deleteObject(row.storageKey);
      await db.delete(A).where(eq(A.id, row.id));
      throw new ValidationError({ key: "virusDetected", values: { name: scan.detection } }, { file: "infected" });
    }
    if (scan.status === "error") {
      logger.warn({ attachmentId: row.id, error: scan.message, failClosed: scanSettings.failClosed }, "virus scan failed");
      if (scanSettings.failClosed) {
        await deleteObject(row.storageKey);
        await db.delete(A).where(eq(A.id, row.id));
        throw new ValidationError({ key: "virusScanUnavailable" }, { file: "scannerUnavailable" });
      }
    }
  }

  // Per-context server-side image processing (admin-configured; defaults
  // off). Runs after sniffing and before the quota check, so quota is
  // charged on the final stored size. Any failure keeps the original.
  let policy = DEFAULT_IMAGE_POLICY;
  try {
    policy = await getImagePolicy(context);
  } catch (error) {
    logger.warn({ err: error, attachmentId: row.id, context }, "image policy load failed; storing original");
    policy = resolveContextPolicy(DEFAULT_IMAGE_POLICY);
  }

  let finalMime = resolvedMime;
  let finalSize = originalSizeBytes;
  let finalFilename = row.filename;
  let finalStorageKey = row.storageKey;
  let sourceBytes: Buffer | null = null;
  if (policy.runAt === "server" && resolvedMime.startsWith("image/")) {
    try {
      sourceBytes = await fetchObject(row.storageKey);
      const processed = await processImage(sourceBytes, resolvedMime, policy);
      if (processed) {
        if (policy.replaceOriginal) {
          await putObject(row.storageKey, processed.bytes, processed.mimeType);
        } else {
          // Keep the uploaded original object; the processed copy becomes
          // the stored file under a derived key.
          finalStorageKey = `${replaceExtension(row.storageKey, `img.${processed.extension}`)}`;
          await putObject(finalStorageKey, processed.bytes, processed.mimeType);
        }
        finalMime = processed.mimeType;
        finalSize = processed.bytes.length;
        finalFilename = replaceExtension(row.filename, processed.extension);
        sourceBytes = processed.bytes;
      }
    } catch (error) {
      logger.warn({ err: error, attachmentId: row.id }, "image processing failed; storing original");
      sourceBytes = null;
      finalMime = resolvedMime;
      finalSize = originalSizeBytes;
      finalFilename = row.filename;
      finalStorageKey = row.storageKey;
    }
  }

  // Per-context video resize/compression (admin-configured; defaults off) runs
  // in the worker, never in this request. Without a worker (`sweep`) the
  // original is kept.
  const queueVideo =
    env.JOB_DISPATCH === "boss" &&
    resolvedMime.startsWith("video/") &&
    isVideoContext(context) &&
    skipReason(await getVideoPolicySafe(context), resolvedMime, originalSizeBytes) === null;

  // Best-effort thumbnail variant for list rendering; failures fall back
  // to the original at download time, so they never block the upload.
  if (isThumbnailableMime(finalMime) && policy.thumbnailWidth > 0) {
    try {
      const thumb = await makeThumbnail(sourceBytes ?? (await fetchObject(finalStorageKey)), {
        width: policy.thumbnailWidth,
        quality: policy.thumbnailQuality,
      });
      await putObject(thumbKeyFor(finalStorageKey), thumb, "image/webp");
    } catch (error) {
      logger.warn({ err: error, attachmentId: row.id }, "thumbnail generation failed; serving original");
    }
  }
  // Re-check the quota against the FINAL size under the same advisory lock
  // the request path reserves with: the row currently counts at its
  // declared size, so exclude that and fit the stored bytes instead.
  // Declaring 1 byte and storing 25 MB must not slip past the quota.
  let overQuota = false;
  const updated = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${row.workspaceId}))`);
    try {
      await assertQuotaFits(row.workspaceId, finalSize, row.sizeBytes, tx);
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      overQuota = true;
      return null;
    }
    const [fresh] = await tx
      .update(A)
      .set({
        status: "ready",
        sizeBytes: finalSize,
        originalSizeBytes,
        mimeType: finalMime,
        filename: finalFilename,
        storageKey: finalStorageKey,
        processingStatus: queueVideo ? "queued" : null,
      })
      .where(and(eq(A.id, row.id), eq(A.status, "pending")))
      .returning();
    return fresh ?? null;
  });
  if (overQuota) {
    await deleteObject(row.storageKey).catch(() => undefined);
    if (finalStorageKey !== row.storageKey) await deleteObject(finalStorageKey).catch(() => undefined);
    await deleteObject(thumbKeyFor(finalStorageKey)).catch(() => undefined);
    await db.delete(A).where(eq(A.id, row.id));
    throw new ValidationError("The workspace storage quota is full");
  }
  if (!updated) throw new ValidationError("This upload has already been processed");

  if (row.ticketId) {
    await db
      .insert(IE)
      .values({ ticketId: row.ticketId, actorId: ctx.userId, type: "attachment_added", payload: { filename: row.filename } });
  }
  // Sent after the commit, so the worker cannot pick the job up before the row is ready.
  if (queueVideo) {
    try {
      await enqueueVideoJob(row.id);
    } catch (error) {
      logger.warn({ err: error, attachmentId: row.id }, "could not queue video processing; keeping original");
      await db
        .update(A)
        .set({ processingStatus: null })
        .where(and(eq(A.id, row.id), eq(A.processingStatus, "queued")));
      updated.processingStatus = null;
    }
  }
  const [uploader] = await db.select({ name: U.name, avatarKey: U.avatarKey }).from(U).where(eq(U.id, row.uploaderId)).limit(1);
  return toView({ ...updated, uploaderName: uploader?.name, uploaderAvatarKey: uploader?.avatarKey });
}

/**
 * Give up on an upload before it was confirmed. A pending row counts toward the
 * workspace quota until it is removed, so cancelling deletes both the row and the
 * bytes that were already PUT.
 */
export async function cancelUpload(ctx: Ctx, attachmentId: string): Promise<{ id: string }> {
  const row = await findOwned(ctx, attachmentId);
  if (row.uploaderId !== ctx.userId) throw new ForbiddenError("Not your upload");
  if (row.status === "ready") throw new ValidationError("That upload already finished");
  await deleteObject(row.storageKey).catch(() => undefined);
  await db.delete(A).where(eq(A.id, row.id));
  return { id: row.id };
}
