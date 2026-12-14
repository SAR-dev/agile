import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { users as U } from "@/db/schema/identity";
import { issueEvents as IE } from "@/db/schema/issues";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { deleteObject, fetchObject, fetchPrefix, headObject, presignPut, putObject } from "@/lib/storage/s3";
import { extension, sanitizeName } from "./filename";
import { EXTENSION_MIME, MAX_ATTACHMENT_BYTES, SNIFFED_BLOCKED_EXTENSIONS } from "./limits";
import { assertQuotaFits, findOwned, resolveUploadTarget, toView, validateUpload } from "./shared";
import { isThumbnailableMime, makeThumbnail, thumbKeyFor } from "./thumbnail";
import type { AttachmentView, RequestUploadResult } from "./types";

const UPLOAD_TTL = 600;

/**
 * Validate an upload and create a pending attachment row, then return a
 * presigned PUT. The bytes are not stored yet; `confirmUpload` runs after the
 * browser PUT and re-checks the real size and content type. The file belongs
 * to either an issue or a wiki page.
 */
export async function requestUpload(
  ctx: Ctx,
  input: { issueId?: string; pageId?: string; filename: string; sizeBytes: number; mimeType: string },
): Promise<RequestUploadResult> {
  const target = await resolveUploadTarget(ctx, input);
  await validateUpload(input.filename, input.sizeBytes, target.workspaceId);

  const segment = target.kind === "page" ? `pages/${target.pageId}` : target.issueId;
  const storageKey = `${target.workspaceId}/${segment}/${randomUUID()}-${sanitizeName(input.filename)}`;
  // Quota reservation is atomic: the advisory lock serializes pending-row
  // creation per workspace so concurrent requests cannot oversubscribe it.
  const row = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${target.workspaceId}))`);
    await validateUpload(input.filename, input.sizeBytes, target.workspaceId, tx);
    const [inserted] = await tx
      .insert(A)
      .values({
        workspaceId: target.workspaceId,
        uploaderId: ctx.userId,
        issueId: target.kind === "issue" ? target.issueId : null,
        pageId: target.kind === "page" ? target.pageId : null,
        filename: input.filename,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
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
  if (head.contentLength > MAX_ATTACHMENT_BYTES) {
    await deleteObject(row.storageKey);
    await db.delete(A).where(eq(A.id, row.id));
    throw new ValidationError(`Files must be ${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB or smaller`);
  }

  // Sniff the real content type from the first bytes and reject executables.
  const prefix = await fetchPrefix(row.storageKey);
  const sniffed = prefix.length > 0 ? await fileTypeFromBuffer(prefix) : null;
  if (sniffed && SNIFFED_BLOCKED_EXTENSIONS.has(sniffed.ext)) {
    await deleteObject(row.storageKey);
    await db.delete(A).where(eq(A.id, row.id));
    throw new ValidationError("That file type is not allowed");
  }

  const resolvedMime = sniffed?.mime ?? EXTENSION_MIME[extension(row.filename)] ?? row.mimeType;
  // Best-effort thumbnail variant for list rendering; failures fall back
  // to the original at download time, so they never block the upload.
  if (isThumbnailableMime(resolvedMime)) {
    try {
      const thumb = await makeThumbnail(await fetchObject(row.storageKey));
      await putObject(thumbKeyFor(row.storageKey), thumb, "image/webp");
    } catch (error) {
      logger.warn({ err: error, attachmentId: row.id }, "thumbnail generation failed; serving original");
    }
  }
  // Re-check the quota against the REAL size under the same advisory lock
  // the request path reserves with: the row currently counts at its
  // declared size, so exclude that and fit the actual bytes instead.
  // Declaring 1 byte and storing 25 MB must not slip past the quota.
  let overQuota = false;
  const updated = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${row.workspaceId}))`);
    try {
      await assertQuotaFits(row.workspaceId, head.contentLength, row.sizeBytes, tx);
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      overQuota = true;
      return null;
    }
    const [fresh] = await tx
      .update(A)
      .set({ status: "ready", sizeBytes: head.contentLength, mimeType: resolvedMime })
      .where(and(eq(A.id, row.id), eq(A.status, "pending")))
      .returning();
    return fresh ?? null;
  });
  if (overQuota) {
    await deleteObject(row.storageKey);
    await db.delete(A).where(eq(A.id, row.id));
    throw new ValidationError("The workspace storage quota is full");
  }
  if (!updated) throw new ValidationError("This upload has already been processed");

  if (row.issueId) {
    await db
      .insert(IE)
      .values({ issueId: row.issueId, actorId: ctx.userId, type: "attachment_added", payload: { filename: row.filename } });
  }
  const [uploader] = await db.select({ name: U.name }).from(U).where(eq(U.id, row.uploaderId)).limit(1);
  return toView({ ...updated, uploaderName: uploader?.name });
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
