import "server-only";

import { and, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { replaceExtension } from "@/lib/attachments/filename";
import { assertQuotaFits } from "@/lib/attachments/shared";
import { ValidationError } from "@/lib/errors";
import { maxBytesForMimeType } from "@/lib/images/context";
import { getUploadLimitsSafe } from "@/lib/images/policy";
import { logger } from "@/lib/logger";
import { deleteObject } from "@/lib/storage/s3";
import { getVideoPolicy, isVideoContext } from "./policy";
import { compressStoredVideo, type StoredVideoOutcome } from "./stored";

/**
 * Background compression of one stored video (`video.process` jobs). Bundled to
 * `video-job.js` by `pnpm video:build` and run by `worker.js`.
 *
 * The attachment stays `ready` and serves the original throughout. The result is
 * written to a new key and the row is switched to it only if it still points at
 * the same original, so a delete or a duplicate run never loses the file.
 */
export { MAX_CONCURRENT_ENCODES } from "./process";

export type VideoJob = { id: string; data: unknown; retryCount: number; retryLimit: number };

type Row = typeof A.$inferSelect;

export async function handleVideoJobs(jobs: VideoJob[]): Promise<void> {
  for (const job of jobs) await processVideoJob(job);
}

export async function processVideoJob(job: VideoJob): Promise<void> {
  const attachmentId = (job.data as { attachmentId?: unknown } | null)?.attachmentId;
  if (typeof attachmentId !== "string") throw new Error("video.process: attachmentId must be a string");

  // `processing` is claimable too: a retry finds it after a crash or an expiry.
  const [row] = await db
    .update(A)
    .set({ processingStatus: "processing" })
    .where(
      and(
        eq(A.id, attachmentId),
        eq(A.status, "ready"),
        isNull(A.deletedAt),
        inArray(A.processingStatus, ["queued", "processing"]),
        like(A.mimeType, "video/%"),
      ),
    )
    .returning();
  if (!row) return;

  // One key per attempt, so overlapping attempts never overwrite each other's output.
  const keyFor = (attempt: number) => replaceExtension(row.storageKey, `opt-${job.id}-${attempt}.mp4`);
  const targetKey = keyFor(job.retryCount);
  try {
    const outcome = await compress(row, targetKey);
    if (outcome.kind === "processed") await swap(row, outcome);
    else await setStatus(row.id, outcome.reason === "dimension_limit_unmet" ? "failed" : null);
  } catch (error) {
    await discard(targetKey);
    const retrying = job.retryCount < job.retryLimit;
    await setStatus(row.id, retrying ? "queued" : "failed");
    logger.warn({ err: error, attachmentId: row.id, retrying }, "video processing failed; original kept");
    throw error;
  }
  // Outputs left behind by earlier attempts that crashed. Safe only now: the row has left `processing`.
  for (let attempt = 0; attempt < job.retryCount; attempt += 1) await discard(keyFor(attempt));
}

async function compress(row: Row, targetKey: string): Promise<StoredVideoOutcome> {
  const context = isVideoContext(row.uploadContext) ? row.uploadContext : row.pageId ? "wiki" : "ticket";
  // Not the `Safe` variant: a failed settings read must retry, not look like "policy off".
  const policy = await getVideoPolicy(context);
  const limits = await getUploadLimitsSafe(context);
  return compressStoredVideo({
    sourceKey: row.storageKey,
    targetKey,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    policy,
    maxBytes: maxBytesForMimeType(limits, row.mimeType),
  });
}

/** Point the row at the compressed object, then delete whichever object is no longer referenced. */
async function swap(row: Row, output: Extract<StoredVideoOutcome, { kind: "processed" }>): Promise<void> {
  const unused = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${row.workspaceId}))`);
    const current = and(eq(A.id, row.id), eq(A.storageKey, row.storageKey), eq(A.processingStatus, "processing"), isNull(A.deletedAt));
    const [fresh] = await tx.select({ sizeBytes: A.sizeBytes }).from(A).where(current).for("update");
    if (!fresh) return output.storageKey;
    // A result that shrinks the file is always allowed, even in a workspace already over quota.
    if (output.sizeBytes > fresh.sizeBytes) {
      try {
        await assertQuotaFits(row.workspaceId, output.sizeBytes, fresh.sizeBytes, tx);
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        await tx.update(A).set({ processingStatus: "failed" }).where(current);
        return output.storageKey;
      }
    }
    const updated = await tx
      .update(A)
      .set({
        sizeBytes: output.sizeBytes,
        mimeType: output.mimeType,
        filename: replaceExtension(row.filename, output.extension),
        storageKey: output.storageKey,
        processingStatus: null,
      })
      .where(current)
      .returning({ id: A.id });
    return updated.length > 0 ? row.storageKey : output.storageKey;
  });
  await discard(unused);
}

/** Only moves a row this job still owns. */
async function setStatus(attachmentId: string, processingStatus: "queued" | "failed" | null): Promise<void> {
  await db
    .update(A)
    .set({ processingStatus })
    .where(and(eq(A.id, attachmentId), eq(A.processingStatus, "processing")));
}

/** Best-effort object delete; a failure leaves an unreferenced object and is logged. */
async function discard(key: string): Promise<void> {
  await deleteObject(key).catch((error: unknown) => logger.warn({ err: error, key }, "could not delete an unused video object"));
}
