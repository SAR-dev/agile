import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { comments as C } from "@/db/schema/comments";
import { users as U } from "@/db/schema/identity";
import { issues as I, issueEvents as IE } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { pageVersions as PV, pages as WP, spaces as WS, spaceMembers as WSM } from "@/db/schema/wiki";
import { workspaces } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, isVisibleWorkspace, type Resource } from "@/lib/permissions/can";
import { deleteObject, fetchPrefix, headObject, presignGet, presignPut } from "@/lib/storage/s3";
import {
  BLOCKED_EXTENSIONS,
  EXTENSION_MIME,
  MAX_ATTACHMENT_BYTES,
  SNIFFED_BLOCKED_EXTENSIONS,
  WORKSPACE_STORAGE_QUOTA_BYTES,
} from "./limits";

/** A serializable attachment for the client. */
export type AttachmentView = {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  kind: "image" | "file";
  downloadUrl: string;
  uploadedBy: { id: string; name: string };
  createdAt: string;
};

export type RequestUploadResult = {
  attachmentId: string;
  /** Presigned URL the browser PUTs the raw bytes to. */
  uploadUrl: string;
  method: "PUT";
  contentType: string;
  expiresInSeconds: number;
};

const UPLOAD_TTL = 600;
const DOWNLOAD_TTL = 300;

function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

/** Resolve an issue id to its workspace id and reporter, or throw not-found. */
async function issueWorkspace(issueId: string): Promise<{ workspaceId: string } | null> {
  const rows = await db.select({ workspaceId: P.workspaceId }).from(I).innerJoin(P, eq(I.projectId, P.id)).where(eq(I.id, issueId));
  return rows[0] ?? null;
}

/** Resolve a page id to its space resource (workspace + space access), or null. */
async function pageResource(pageId: string, userId: string): Promise<Resource | null> {
  const rows = await db
    .select({ workspaceId: WS.workspaceId, defaultAccess: WS.defaultAccess, memberAccess: WSM.access })
    .from(WP)
    .innerJoin(WS, eq(WP.spaceId, WS.id))
    .leftJoin(WSM, and(eq(WSM.spaceId, WS.id), eq(WSM.userId, userId)))
    .where(and(eq(WP.id, pageId), isNull(WP.deletedAt)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return { workspaceId: row.workspaceId, space: { defaultAccess: row.defaultAccess, memberAccess: row.memberAccess } };
}

/** Reject disallowed types, oversized files, and quota overflows before a pending row is created. */
async function validateUpload(filename: string, sizeBytes: number, workspaceId: string): Promise<void> {
  if (BLOCKED_EXTENSIONS.has(extension(filename))) {
    throw new ValidationError("That file type is not allowed");
  }
  if (sizeBytes > MAX_ATTACHMENT_BYTES) {
    throw new ValidationError(`Files must be ${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB or smaller`);
  }
  const [workspace] = await db
    .select({ quota: workspaces.attachmentQuotaBytes })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  const limit = workspace?.quota ?? WORKSPACE_STORAGE_QUOTA_BYTES;
  const used = await usedBytes(workspaceId);
  if (used + sizeBytes > limit) {
    throw new ValidationError("The workspace storage quota is full");
  }
}

async function usedBytes(workspaceId: string): Promise<number> {
  // sum() of bigints stays bigint (node-postgres returns it as a string);
  // the workspace quota is far below 2^53 so a number is safe here.
  const rows = await db
    .select({ total: sql`coalesce(sum(${A.sizeBytes}), 0)` })
    .from(A)
    .where(and(eq(A.workspaceId, workspaceId), isNull(A.deletedAt)));
  return Number(rows[0]?.total ?? 0);
}

type UploadTarget = { kind: "issue"; workspaceId: string; issueId: string } | { kind: "page"; workspaceId: string; pageId: string };

/**
 * Resolve the upload's parent (issue or page) to its workspace and check the
 * matching permission: any workspace member may upload to an issue, but a
 * page requires edit access to the page's space.
 */
async function resolveUploadTarget(ctx: Ctx, input: { issueId?: string; pageId?: string }): Promise<UploadTarget> {
  if (input.pageId) {
    const resource = await pageResource(input.pageId, ctx.userId);
    if (!resource) throw new NotFoundError("Not found");
    assertCan(ctx, "page:edit", resource);
    return { kind: "page", workspaceId: resource.workspaceId, pageId: input.pageId };
  }
  if (!input.issueId) throw new NotFoundError("Not found");
  const issue = await issueWorkspace(input.issueId);
  if (!issue) throw new NotFoundError("Not found");
  assertCan(ctx, "attachment:upload", { workspaceId: issue.workspaceId });
  return { kind: "issue", workspaceId: issue.workspaceId, issueId: input.issueId };
}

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
  const [row] = await db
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

  const uploadUrl = await presignPut(storageKey, input.mimeType, input.sizeBytes, UPLOAD_TTL);
  return { attachmentId: row.id, uploadUrl, method: "PUT", contentType: input.mimeType, expiresInSeconds: UPLOAD_TTL };
}

/** Ready, non-deleted attachments that belong to a page. */
export async function listForPage(ctx: Ctx, pageId: string): Promise<AttachmentView[]> {
  const resource = await pageResource(pageId, ctx.userId);
  if (!resource) throw new NotFoundError("Not found");
  assertCan(ctx, "page:view", resource);
  const rows = await db
    .select({ a: A, name: U.name })
    .from(A)
    .innerJoin(U, eq(A.uploaderId, U.id))
    .where(and(eq(A.pageId, pageId), eq(A.status, "ready"), isNull(A.deletedAt)))
    .orderBy(A.createdAt);
  return rows.map((row) => toView({ ...row.a, uploaderName: row.name }));
}

/**
 * Ready attachments grouped by the comment they belong to. Comment files are stored
 * with `commentId` and no `issueId`, so an issue-level list never sees them — this is
 * what puts them back on the comment. Scoped to the workspace through the comment's
 * issue, never by comment id alone.
 */
export async function listForComments(ctx: Ctx, workspaceId: string, commentIds: string[]): Promise<Map<string, AttachmentView[]>> {
  assertCan(ctx, "issue:view", { workspaceId });
  const grouped = new Map<string, AttachmentView[]>();
  if (commentIds.length === 0) return grouped;
  const rows = await db
    .select({ a: A, uploaderName: U.name, commentId: A.commentId })
    .from(A)
    .innerJoin(U, eq(U.id, A.uploaderId))
    .innerJoin(C, eq(C.id, A.commentId))
    .innerJoin(I, eq(I.id, C.issueId))
    .innerJoin(P, eq(P.id, I.projectId))
    .where(and(eq(P.workspaceId, workspaceId), inArray(A.commentId, commentIds), eq(A.status, "ready"), isNull(A.deletedAt)))
    .orderBy(A.createdAt);
  for (const row of rows) {
    if (!row.commentId) continue;
    const list = grouped.get(row.commentId) ?? [];
    list.push(toView({ ...row.a, uploaderName: row.uploaderName }));
    grouped.set(row.commentId, list);
  }
  return grouped;
}

export type WorkspaceFileView = {
  id: string;
  name: string;
  sizeBytes: number;
  kind: "image" | "document" | "archive";
  /** Issue key (`ENG-42`) or wiki space key so the storage table can link back. */
  attachedTo: string;
  uploader: { id: string; name: string };
  createdAt: string;
};

function fileKind(mimeType: string): "image" | "document" | "archive" {
  if (mimeType.startsWith("image/")) return "image";
  if (/zip|compressed|x-tar|gzip|archive/.test(mimeType)) return "archive";
  return "document";
}

/** Every ready attachment in the workspace plus the total size — the storage settings screen. */
export async function listForWorkspace(ctx: Ctx, workspaceId: string): Promise<{ files: WorkspaceFileView[]; totalBytes: number }> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .select({
      id: A.id,
      filename: A.filename,
      mimeType: A.mimeType,
      sizeBytes: A.sizeBytes,
      createdAt: A.createdAt,
      uploaderId: A.uploaderId,
      uploaderName: U.name,
      issueNumber: I.number,
      projectKey: P.key,
      spaceKey: WS.key,
    })
    .from(A)
    .innerJoin(U, eq(U.id, A.uploaderId))
    // Comment attachments point at the comment's issue.
    .leftJoin(C, eq(C.id, A.commentId))
    .leftJoin(I, eq(I.id, sql`coalesce(${A.issueId}, ${C.issueId})`))
    .leftJoin(P, eq(P.id, I.projectId))
    .leftJoin(WP, eq(WP.id, A.pageId))
    .leftJoin(WS, eq(WS.id, WP.spaceId))
    .where(and(eq(A.workspaceId, workspaceId), eq(A.status, "ready"), isNull(A.deletedAt)));

  const files = rows.map((row) => ({
    id: row.id,
    name: row.filename,
    sizeBytes: row.sizeBytes,
    kind: fileKind(row.mimeType),
    attachedTo: row.projectKey && row.issueNumber !== null ? `${row.projectKey}-${row.issueNumber}` : (row.spaceKey ?? ""),
    uploader: { id: row.uploaderId, name: row.uploaderName },
    createdAt: row.createdAt.toISOString(),
  }));
  return { files, totalBytes: files.reduce((sum, file) => sum + file.sizeBytes, 0) };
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
  const [updated] = await db
    .update(A)
    .set({ status: "ready", sizeBytes: head.contentLength, mimeType: resolvedMime })
    .where(eq(A.id, row.id))
    .returning();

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

export async function listForIssue(ctx: Ctx, issueId: string): Promise<AttachmentView[]> {
  const issue = await issueWorkspace(issueId);
  if (!issue) throw new NotFoundError("Not found");
  assertCan(ctx, "attachment:download", { workspaceId: issue.workspaceId });
  const rows = await db
    .select({ a: A, name: U.name })
    .from(A)
    .innerJoin(U, eq(A.uploaderId, U.id))
    .where(and(eq(A.issueId, issueId), eq(A.status, "ready"), isNull(A.deletedAt)))
    .orderBy(A.createdAt);
  return rows.map((row) => toView({ ...row.a, uploaderName: row.name }));
}

/**
 * Permission-gated: returns a short-lived signed URL. The caller must have
 * already been checked against the workspace; this re-checks to stay safe.
 */
/**
 * Only raster images may be served `inline`. SVG (and anything else XML-based that
 * answers as `image/*`) can carry script, and a download response cannot execute it,
 * so it is always sent as an attachment.
 */
function isInlineSafe(mimeType: string): boolean {
  if (!mimeType.startsWith("image/")) return false;
  return mimeType !== "image/svg+xml" && !mimeType.endsWith("+svg");
}

export async function downloadUrl(ctx: Ctx, attachmentId: string): Promise<string> {
  const row = await findOwned(ctx, attachmentId);
  if (row.status !== "ready") throw new ValidationError("This file is not ready");
  assertCan(ctx, "attachment:download", { workspaceId: row.workspaceId });
  const inline = isInlineSafe(row.mimeType);
  return presignGet(row.storageKey, { filename: row.filename, inline, expiresInSeconds: DOWNLOAD_TTL });
}

/** Soft delete by the uploader or a workspace owner. */
export async function remove(ctx: Ctx, attachmentId: string): Promise<{ id: string }> {
  const row = await findOwned(ctx, attachmentId);
  assertCan(ctx, "attachment:delete", { workspaceId: row.workspaceId, ownerId: row.uploaderId });

  // An image can be embedded in an issue description or a wiki page; deleting the
  // bytes would leave a broken reference behind, so the text has to go first.
  const needle = `%${row.id}%`;
  const [issueRef] = await db
    .select({ id: I.id })
    .from(I)
    .innerJoin(P, eq(P.id, I.projectId))
    .where(and(eq(P.workspaceId, row.workspaceId), isNull(I.deletedAt), sql`${I.descriptionJson}::text LIKE ${needle}`))
    .limit(1);
  if (issueRef) throw new ValidationError("That file is used in an issue description. Remove it from the description first.");
  const [pageRef] = await db
    .select({ id: WP.id })
    .from(WP)
    .innerJoin(WS, eq(WS.id, WP.spaceId))
    .innerJoin(PV, eq(PV.id, WP.currentVersionId))
    .where(and(eq(WS.workspaceId, row.workspaceId), isNull(WP.deletedAt), sql`${PV.contentJson}::text LIKE ${needle}`))
    .limit(1);
  if (pageRef) throw new ValidationError("That file is used in a wiki page. Remove it from the page first.");

  await db.update(A).set({ deletedAt: new Date() }).where(eq(A.id, row.id));
  // Remove the object best-effort; the orphan job reconciles any stragglers.
  await deleteObject(row.storageKey).catch(() => undefined);
  return { id: row.id };
}

/** Attach already-uploaded (pending/ready, issue-scoped) files to a comment. */
export async function linkToComment(ctx: Ctx, commentId: string, attachmentIds: string[]): Promise<{ linked: number }> {
  if (attachmentIds.length === 0) return { linked: 0 };
  const comment = await db
    .select({ issueId: C.issueId, authorId: C.authorId })
    .from(C)
    .where(and(eq(C.id, commentId), isNull(C.deletedAt)))
    .limit(1);
  if (!comment[0]) throw new NotFoundError("Not found");
  const issue = await issueWorkspace(comment[0].issueId);
  if (!issue) throw new NotFoundError("Not found");
  assertCan(ctx, "issue:comment", { workspaceId: issue.workspaceId });
  // Anyone who may comment could otherwise re-parent somebody else's upload: the
  // caller must own the comment, own the files, and have finished uploading them.
  if (comment[0].authorId !== ctx.userId) throw new ForbiddenError("You can only attach files to your own comment");
  // An attachment has exactly one parent (schema check), so linking to a
  // comment moves it from the issue scope to the comment.
  const rows = await db
    .update(A)
    .set({ commentId, issueId: null })
    .where(
      and(
        eq(A.issueId, comment[0].issueId),
        isNull(A.commentId),
        eq(A.uploaderId, ctx.userId),
        eq(A.status, "ready"),
        inArray(A.id, attachmentIds),
      ),
    )
    .returning({ id: A.id });
  if (rows.length !== attachmentIds.length) throw new ValidationError("Some of those files are not ready to attach");
  return { linked: rows.length };
}

type Row = {
  id: string;
  workspaceId: string;
  uploaderId: string;
  issueId: string | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  status: "pending" | "ready";
  createdAt: Date;
};

/** Load a row the caller's workspace can see, or 404. */
async function findOwned(ctx: Ctx, attachmentId: string): Promise<Row> {
  // Soft-deleted rows are gone as far as the app is concerned: they must not be
  // downloadable or deletable again.
  const rows = await db
    .select()
    .from(A)
    .where(and(eq(A.id, attachmentId), isNull(A.deletedAt)));
  const row = rows[0];
  if (!row || !isVisibleWorkspace(ctx, row.workspaceId)) {
    // Not found (not forbidden) so attachments in other workspaces stay hidden.
    throw new NotFoundError("Attachment not found");
  }
  return row as Row;
}

function toView(row: {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  uploaderId: string;
  createdAt: Date;
  uploaderName?: string;
}): AttachmentView {
  return {
    id: row.id,
    name: row.filename,
    sizeBytes: row.sizeBytes,
    mimeType: row.mimeType,
    kind: row.mimeType.startsWith("image/") ? "image" : "file",
    downloadUrl: `/api/attachments/${row.id}/download`,
    uploadedBy: { id: row.uploaderId, name: row.uploaderName ?? "" },
    createdAt: row.createdAt.toISOString(),
  };
}

function sanitizeName(name: string): string {
  const base = name.replace(/[/\\]/g, "_").slice(-120);
  return base.replace(/[^\w.\-+ ]/g, "_") || "file";
}
