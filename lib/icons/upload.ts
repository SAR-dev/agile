import "server-only";

import { randomUUID } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";
import { scanBuffer, virusScanEffective, virusScanTarget } from "@/lib/attachments/virus-scan";
import { NotFoundError, ValidationError } from "@/lib/errors";
import {
  type ContextImagePolicy,
  DEFAULT_IMAGE_POLICY,
  getImagePolicy,
  getUploadLimitsSafe,
  resolveContextPolicy,
} from "@/lib/images/policy";
import { processImage } from "@/lib/images/process";
import { logger } from "@/lib/logger";
import { PROJECT_ICON_TYPES, type ProjectIconMime } from "@/lib/projects/icons";
import { deleteObject, fetchObject, fetchPrefix, headObject, presignPut, putObject } from "@/lib/storage/s3";

/**
 * The shared icon upload pipeline for project and workspace icons: presigned
 * PUT, then a server-side re-check of what was really stored (size, sniffed
 * type, virus scan, optional image processing) before the owner row changes.
 * Each caller supplies its own storage prefix, row swap and log ids; nothing
 * here trusts a client-provided type, size or key.
 */

const UPLOAD_TTL = 600;
const OBJECT_NAME = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;

export type IconTarget = {
  /** Storage prefix owned by this icon target, ending in a slash. */
  prefix: string;
  /** Current icon key (a preset or an uploaded storage key). */
  currentKey: () => Promise<string | null>;
  /** Persist the new key (null clears it), deleting any replaced upload. */
  swap: (iconKey: string | null) => Promise<void>;
  /** Ids for the logs, never secrets. */
  log: Record<string, string>;
};

async function discard(target: IconTarget, storageKey: string): Promise<void> {
  await deleteObject(storageKey).catch((error: unknown) => logger.warn({ err: error, ...target.log }, "could not delete an icon object"));
}

export async function requestIconUpload(target: IconTarget, input: { mimeType: ProjectIconMime; sizeBytes: number }) {
  const extension = PROJECT_ICON_TYPES[input.mimeType];
  if (!extension) throw new ValidationError({ key: "projectIconType" });
  const limits = await getUploadLimitsSafe("project_icon");
  if (input.sizeBytes < 1 || input.sizeBytes > limits.maxFileSizeBytes) throw new ValidationError({ key: "projectIconSize" });
  const storageKey = `${target.prefix}${randomUUID()}.${extension}`;
  const uploadUrl = await presignPut(storageKey, input.mimeType, input.sizeBytes, UPLOAD_TTL);
  return { storageKey, uploadUrl, contentType: input.mimeType };
}

/** Re-checks the stored object before the owner row changes; a rejected file is deleted. */
export async function confirmIconUpload(target: IconTarget, storageKey: string): Promise<{ iconKey: string }> {
  if (!storageKey.startsWith(target.prefix) || !OBJECT_NAME.test(storageKey.slice(target.prefix.length))) {
    throw new NotFoundError("Not found");
  }
  // A repeated confirm must never reach the delete paths below.
  if ((await target.currentKey()) === storageKey) return { iconKey: storageKey };

  const head = await headObject(storageKey);
  if (!head) throw new ValidationError({ key: "projectIconMissing" });
  const limits = await getUploadLimitsSafe("project_icon");
  if (head.contentLength > limits.maxFileSizeBytes) {
    await discard(target, storageKey);
    throw new ValidationError({ key: "projectIconSize" });
  }
  const sniffed = head.contentLength > 0 ? await fileTypeFromBuffer(await fetchPrefix(storageKey)) : undefined;
  const extension = sniffed ? PROJECT_ICON_TYPES[sniffed.mime as ProjectIconMime] : undefined;
  if (!extension || head.contentType !== sniffed?.mime || !storageKey.endsWith(`.${extension}`)) {
    await discard(target, storageKey);
    throw new ValidationError({ key: "projectIconType" });
  }

  const scanSettings = await virusScanEffective();
  if (scanSettings.active) {
    const scan = await scanBuffer(await fetchObject(storageKey), { ...virusScanTarget(), timeoutMs: scanSettings.timeoutMs });
    if (scan.status === "infected") {
      logger.warn({ ...target.log, detection: scan.detection }, "virus detected in an icon upload");
      await discard(target, storageKey);
      throw new ValidationError({ key: "virusDetected", values: { name: scan.detection } }, { file: "infected" });
    }
    if (scan.status === "error") {
      logger.warn({ ...target.log, error: scan.message, failClosed: scanSettings.failClosed }, "icon virus scan failed");
      if (scanSettings.failClosed) {
        await discard(target, storageKey);
        throw new ValidationError({ key: "virusScanUnavailable" }, { file: "scannerUnavailable" });
      }
    }
  }

  // Server-side image policy (admin-set, default off). Processed bytes land
  // under a fresh key so the extension stays truthful.
  let finalKey = storageKey;
  try {
    const policy = await getImagePolicy("project_icon").catch(() => resolveContextPolicy(DEFAULT_IMAGE_POLICY));
    if (policy.runAt === "server" && sniffed) {
      const processed = await processIconImage(storageKey, sniffed.mime, policy);
      if (processed) {
        finalKey = `${target.prefix}${randomUUID()}.${processed.extension}`;
        await putObject(finalKey, processed.bytes, processed.mimeType);
        if (policy.replaceOriginal) await discard(target, storageKey);
      }
    }
  } catch (error) {
    logger.warn({ err: error, ...target.log }, "icon processing failed; storing original");
    finalKey = storageKey;
  }
  await target.swap(finalKey);
  return { iconKey: finalKey };
}

/** Processed image bytes, or null when the policy leaves the file alone. */
async function processIconImage(storageKey: string, mime: string, policy: ContextImagePolicy) {
  return processImage(await fetchObject(storageKey), mime, policy);
}

/** ETag, content type and (unless the caller's copy is fresh) bytes for one uploaded icon. */
export async function readIconObject(storageKey: string, ifNoneMatch: string | null) {
  const file = storageKey.slice(storageKey.lastIndexOf("/") + 1);
  const etag = `"${file}"`;
  // The type comes from the validated extension, not from storage metadata.
  const extension = file.slice(file.lastIndexOf(".") + 1);
  const extensionTypes: Record<string, string> = { ...PROJECT_ICON_TYPES, avif: "image/avif" };
  const contentType = Object.entries(extensionTypes).find(([, ext]) => ext === extension)?.[0] ?? "application/octet-stream";
  return { etag, contentType, body: ifNoneMatch === etag ? null : await fetchObject(storageKey) };
}
