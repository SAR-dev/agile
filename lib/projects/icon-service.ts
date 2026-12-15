import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { scanBuffer, virusScanEffective, virusScanTarget } from "@/lib/attachments/virus-scan";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { DEFAULT_IMAGE_POLICY, getImagePolicy, getUploadLimitsSafe, resolveContextPolicy } from "@/lib/images/policy";
import { processImage } from "@/lib/images/process";
import { logger } from "@/lib/logger";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { deleteObject, fetchObject, fetchPrefix, headObject, presignPut, putObject } from "@/lib/storage/s3";
import { now } from "@/lib/time";
import { PROJECT_ICON_TYPES, type ProjectIconMime, type ProjectIconPreset } from "./icons";
import { getScoped } from "./service";

const UPLOAD_TTL = 600;
const OBJECT_NAME = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;

async function editableProject(ctx: Ctx, workspaceId: string, key: string) {
  const project = await getScoped(ctx, workspaceId, key);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  return project;
}

const prefixFor = (workspaceId: string, projectId: string) => `icons/${workspaceId}/${projectId}/`;

async function discard(storageKey: string): Promise<void> {
  await deleteObject(storageKey).catch((error: unknown) => logger.warn({ err: error }, "could not delete a project icon object"));
}

/** Points the project at a new icon, then removes the replaced upload (if any). */
async function swapIcon(workspaceId: string, projectId: string, iconKey: string | null): Promise<void> {
  const previous = await db.transaction(async (tx) => {
    const scope = and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId));
    const [row] = await tx.select({ iconKey: projects.iconKey }).from(projects).where(scope).for("update");
    if (!row) throw new NotFoundError("Project not found");
    await tx.update(projects).set({ iconKey, updatedAt: now() }).where(scope);
    return row.iconKey;
  });
  if (previous?.startsWith("icons/") && previous !== iconKey) await discard(previous);
}

/** Choose a preset, or pass null to remove the icon. */
export async function setProjectIcon(ctx: Ctx, workspaceId: string, key: string, preset: ProjectIconPreset | null) {
  const project = await editableProject(ctx, workspaceId, key);
  const iconKey = preset ? `preset:${preset}` : null;
  await swapIcon(workspaceId, project.id, iconKey);
  return { iconKey };
}

export async function requestIconUpload(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  input: { mimeType: ProjectIconMime; sizeBytes: number },
) {
  const project = await editableProject(ctx, workspaceId, key);
  const extension = PROJECT_ICON_TYPES[input.mimeType];
  if (!extension) throw new ValidationError({ key: "projectIconType" });
  const iconLimits = await getUploadLimitsSafe("project_icon");
  if (input.sizeBytes < 1 || input.sizeBytes > iconLimits.maxFileSizeBytes) throw new ValidationError({ key: "projectIconSize" });
  const storageKey = `${prefixFor(workspaceId, project.id)}${randomUUID()}.${extension}`;
  const uploadUrl = await presignPut(storageKey, input.mimeType, input.sizeBytes, UPLOAD_TTL);
  return { storageKey, uploadUrl, contentType: input.mimeType };
}

/**
 * Re-checks what was really stored (never the client's claim) before the
 * database changes. A rejected file is deleted and the current icon stays.
 */
export async function confirmIconUpload(ctx: Ctx, workspaceId: string, key: string, storageKey: string) {
  const project = await editableProject(ctx, workspaceId, key);
  const prefix = prefixFor(workspaceId, project.id);
  if (!storageKey.startsWith(prefix) || !OBJECT_NAME.test(storageKey.slice(prefix.length))) {
    throw new NotFoundError("Not found");
  }
  // A repeated confirm must never reach the delete paths below.
  if (project.iconKey === storageKey) return { iconKey: storageKey };

  const head = await headObject(storageKey);
  if (!head) throw new ValidationError({ key: "projectIconMissing" });
  const iconLimits = await getUploadLimitsSafe("project_icon");
  if (head.contentLength > iconLimits.maxFileSizeBytes) {
    await discard(storageKey);
    throw new ValidationError({ key: "projectIconSize" });
  }
  const sniffed = head.contentLength > 0 ? await fileTypeFromBuffer(await fetchPrefix(storageKey)) : undefined;
  const extension = sniffed ? PROJECT_ICON_TYPES[sniffed.mime as ProjectIconMime] : undefined;
  if (!extension || head.contentType !== sniffed?.mime || !storageKey.endsWith(`.${extension}`)) {
    await discard(storageKey);
    throw new ValidationError({ key: "projectIconType" });
  }

  const scanSettings = await virusScanEffective();
  if (scanSettings.active) {
    const scan = await scanBuffer(await fetchObject(storageKey), { ...virusScanTarget(), timeoutMs: scanSettings.timeoutMs });
    if (scan.status === "infected") {
      logger.warn({ projectId: project.id, detection: scan.detection }, "virus detected in project icon upload");
      await discard(storageKey);
      throw new ValidationError({ key: "virusDetected", values: { name: scan.detection } }, { file: "infected" });
    }
    if (scan.status === "error") {
      logger.warn({ projectId: project.id, error: scan.message, failClosed: scanSettings.failClosed }, "project icon virus scan failed");
      if (scanSettings.failClosed) {
        await discard(storageKey);
        throw new ValidationError({ key: "virusScanUnavailable" }, { file: "scannerUnavailable" });
      }
    }
  }

  // Server-side image policy for the project_icon context (admin-set,
  // default off). Processed bytes land under a fresh key so the extension
  // (and therefore the served content type and ETag) stays truthful.
  let finalKey = storageKey;
  try {
    const policy = await getImagePolicy("project_icon").catch(() => resolveContextPolicy(DEFAULT_IMAGE_POLICY));
    if (policy.runAt === "server" && sniffed) {
      const processed = await processImage(await fetchObject(storageKey), sniffed.mime, policy);
      if (processed) {
        finalKey = `${prefix}${randomUUID()}.${processed.extension}`;
        await putObject(finalKey, processed.bytes, processed.mimeType);
        if (policy.replaceOriginal) await discard(storageKey);
      }
    }
  } catch (error) {
    logger.warn({ err: error, projectId: project.id }, "project icon processing failed; storing original");
    finalKey = storageKey;
  }
  await swapIcon(workspaceId, project.id, finalKey);
  return { iconKey: finalKey };
}

/**
 * The bytes of an uploaded icon for a signed-in viewer. Not found when the
 * project is invisible to the caller or has no uploaded image. The body is
 * only fetched when the caller's cached copy is stale.
 */
export async function readProjectIcon(ctx: Ctx, projectId: string, ifNoneMatch: string | null = null) {
  const [project] = await db
    .select({ workspaceId: projects.workspaceId, iconKey: projects.iconKey })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!project) throw new NotFoundError("Not found");
  assertCan(ctx, "project:view", { workspaceId: project.workspaceId, projectId });
  const storageKey = project.iconKey;
  if (!storageKey?.startsWith("icons/")) throw new NotFoundError("Not found");

  const file = storageKey.slice(storageKey.lastIndexOf("/") + 1);
  const etag = `"${file}"`;
  // The type comes from the validated extension, not from storage metadata.
  // AVIF appears here only when server-side processing converted the upload.
  const extension = file.slice(file.lastIndexOf(".") + 1);
  const extensionTypes: Record<string, string> = { ...PROJECT_ICON_TYPES, avif: "image/avif" };
  const contentType = Object.entries(extensionTypes).find(([, ext]) => ext === extension)?.[0] ?? "application/octet-stream";
  return { etag, contentType, body: ifNoneMatch === etag ? null : await fetchObject(storageKey) };
}
