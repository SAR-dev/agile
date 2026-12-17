import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { scanBuffer, virusScanEffective, virusScanTarget } from "@/lib/attachments/virus-scan";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { deleteObject, fetchObject, fetchPrefix, headObject, presignPut } from "@/lib/storage/s3";
import { now } from "@/lib/time";
import { AVATAR_TYPES, type AvatarMime, avatarSrc, MAX_AVATAR_BYTES } from "./avatar";

const UPLOAD_TTL = 600;
const OBJECT_NAME = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;

const prefixFor = (userId: string) => `avatars/${userId}/`;

async function discard(storageKey: string): Promise<void> {
  await deleteObject(storageKey).catch((error: unknown) => logger.warn({ err: error }, "could not delete an avatar object"));
}

/** Points the user at a new avatar, then removes the replaced upload (if any). Keyed by the session user, never a client-supplied id. */
async function swapAvatar(userId: string, avatarKey: string | null): Promise<string | null> {
  const previous = await db.transaction(async (tx) => {
    const [row] = await tx.select({ avatarKey: users.avatarKey }).from(users).where(eq(users.id, userId)).for("update");
    if (!row) throw new NotFoundError("Not found");
    await tx.update(users).set({ avatarKey, updatedAt: now() }).where(eq(users.id, userId));
    return row.avatarKey;
  });
  if (previous?.startsWith("avatars/") && previous !== avatarKey) await discard(previous);
  return previous;
}

export async function requestAvatarUpload(ctx: Ctx, input: { mimeType: AvatarMime; sizeBytes: number }) {
  const extension = AVATAR_TYPES[input.mimeType];
  if (!extension) throw new ValidationError({ key: "avatarType" });
  if (input.sizeBytes < 1 || input.sizeBytes > MAX_AVATAR_BYTES) throw new ValidationError({ key: "avatarSize" });
  const storageKey = `${prefixFor(ctx.userId)}${randomUUID()}.${extension}`;
  const uploadUrl = await presignPut(storageKey, input.mimeType, input.sizeBytes, UPLOAD_TTL);
  return { storageKey, uploadUrl, contentType: input.mimeType };
}

/**
 * Re-checks what was really stored (never the client's claim) before the
 * database changes. A rejected file is deleted and the current photo stays.
 */
export async function confirmAvatarUpload(ctx: Ctx, storageKey: string) {
  const prefix = prefixFor(ctx.userId);
  if (!storageKey.startsWith(prefix) || !OBJECT_NAME.test(storageKey.slice(prefix.length))) {
    throw new NotFoundError("Not found");
  }
  const [current] = await db.select({ avatarKey: users.avatarKey }).from(users).where(eq(users.id, ctx.userId)).limit(1);
  if (!current) throw new NotFoundError("Not found");
  // A repeated confirm must never reach the delete paths below.
  if (current.avatarKey === storageKey) return { avatarKey: storageKey, avatarUrl: avatarSrc(ctx.userId, storageKey) };

  const head = await headObject(storageKey);
  if (!head) throw new ValidationError({ key: "avatarMissing" });
  if (head.contentLength > MAX_AVATAR_BYTES) {
    await discard(storageKey);
    throw new ValidationError({ key: "avatarSize" });
  }
  const sniffed = head.contentLength > 0 ? await fileTypeFromBuffer(await fetchPrefix(storageKey)) : undefined;
  const extension = sniffed ? AVATAR_TYPES[sniffed.mime as AvatarMime] : undefined;
  if (!extension || head.contentType !== sniffed?.mime || !storageKey.endsWith(`.${extension}`)) {
    await discard(storageKey);
    throw new ValidationError({ key: "avatarType" });
  }

  const scanSettings = await virusScanEffective();
  if (scanSettings.active) {
    const scan = await scanBuffer(await fetchObject(storageKey), { ...virusScanTarget(), timeoutMs: scanSettings.timeoutMs });
    if (scan.status === "infected") {
      logger.warn({ detection: scan.detection }, "virus detected in avatar upload");
      await discard(storageKey);
      throw new ValidationError({ key: "virusDetected", values: { name: scan.detection } }, { file: "infected" });
    }
    if (scan.status === "error") {
      logger.warn({ error: scan.message, failClosed: scanSettings.failClosed }, "avatar virus scan failed");
      if (scanSettings.failClosed) {
        await discard(storageKey);
        throw new ValidationError({ key: "virusScanUnavailable" }, { file: "scannerUnavailable" });
      }
    }
  }

  await swapAvatar(ctx.userId, storageKey);
  return { avatarKey: storageKey, avatarUrl: avatarSrc(ctx.userId, storageKey) };
}

/** Removes the caller's photo: the row goes back to initials and the object is deleted. */
export async function removeAvatar(ctx: Ctx) {
  await swapAvatar(ctx.userId, null);
  return { avatarKey: null, avatarUrl: null };
}

/**
 * The bytes of a user's photo for a signed-in viewer who shares a visible
 * workspace with them (or the user themself). Not found otherwise — avatars
 * never leak across workspaces the caller is not part of.
 */
export async function readAvatar(ctx: Ctx, userId: string, ifNoneMatch: string | null = null) {
  const [user] = await db
    .select({ avatarKey: users.avatarKey, deactivatedAt: users.deactivatedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user || user.deactivatedAt) throw new NotFoundError("Not found");
  if (ctx.userId !== userId) {
    const workspaceIds = [...ctx.memberships.keys()];
    if (workspaceIds.length === 0) throw new NotFoundError("Not found");
    const [shared] = await db
      .select({ workspaceId: memberships.workspaceId })
      .from(memberships)
      .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
      .where(and(eq(memberships.userId, userId), inArray(memberships.workspaceId, workspaceIds), isNull(workspaces.archivedAt)))
      .limit(1);
    if (!shared) throw new NotFoundError("Not found");
  }
  const storageKey = user.avatarKey;
  if (!storageKey?.startsWith("avatars/")) throw new NotFoundError("Not found");

  const file = storageKey.slice(storageKey.lastIndexOf("/") + 1);
  const etag = `"${file}"`;
  // The type comes from the validated extension, not from storage metadata.
  const extension = file.slice(file.lastIndexOf(".") + 1);
  const contentType = Object.entries(AVATAR_TYPES).find(([, ext]) => ext === extension)?.[0] ?? "application/octet-stream";
  return { etag, contentType, body: ifNoneMatch === etag ? null : await fetchObject(storageKey) };
}
