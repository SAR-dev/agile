import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { comments as C } from "@/db/schema/comments";
import { users as U } from "@/db/schema/identity";
import { issues as I, issueEvents as IE } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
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

async function usedBytes(workspaceId: string): Promise<number> {
  // sum() of bigints stays bigint (node-postgres returns it as a string);
  // the workspace quota is far below 2^53 so a number is safe here.
  const rows = await db
    .select({ total: sql`coalesce(sum(${A.sizeBytes}), 0)` })
    .from(A)
    .where(and(eq(A.workspaceId, workspaceId), isNull(A.deletedAt)));
  return Number(rows[0]?.total ?? 0);
}

/**
 * Validate an upload and create a pending attachment row, then return a
 * presigned PUT. The bytes are not stored yet; `confirmUpload` runs after the
 * browser PUT and re-checks the real size and content type.
 */
export async function requestUpload(
  ctx: Ctx,
  input: { issueId: string; filename: string; sizeBytes: number; mimeType: string },
): Promise<RequestUploadResult> {
  const issue = await issueWorkspace(input.issueId);
  if (!issue) throw new NotFoundError("Not found");
  const { workspaceId } = issue;
  assertCan(ctx, "attachment:upload", { workspaceId });

  if (BLOCKED_EXTENSIONS.has(extension(input.filename))) {
    throw new ValidationError("That file type is not allowed");
  }
  if (input.sizeBytes > MAX_ATTACHMENT_BYTES) {
    throw new ValidationError(`Files must be ${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB or smaller`);
  }

  const used = await usedBytes(workspaceId);
  if (used + input.sizeBytes > WORKSPACE_STORAGE_QUOTA_BYTES) {
    throw new ValidationError("The workspace storage quota is full");
  }

  const storageKey = `${workspaceId}/${input.issueId}/${randomUUID()}-${sanitizeName(input.filename)}`;
  const [row] = await db
    .insert(A)
    .values({
      workspaceId,
      uploaderId: ctx.userId,
      issueId: input.issueId,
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
  return toView(updated);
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
export async function downloadUrl(ctx: Ctx, attachmentId: string): Promise<string> {
  const row = await findOwned(ctx, attachmentId);
  if (row.status !== "ready") throw new ValidationError("This file is not ready");
  assertCan(ctx, "attachment:download", { workspaceId: row.workspaceId });
  const inline = row.mimeType.startsWith("image/");
  return presignGet(row.storageKey, { filename: row.filename, inline, expiresInSeconds: DOWNLOAD_TTL });
}

/** Soft delete by the uploader or a workspace owner. */
export async function remove(ctx: Ctx, attachmentId: string): Promise<{ id: string }> {
  const row = await findOwned(ctx, attachmentId);
  assertCan(ctx, "attachment:delete", { workspaceId: row.workspaceId, ownerId: row.uploaderId });
  await db.update(A).set({ deletedAt: new Date() }).where(eq(A.id, row.id));
  // Remove the object best-effort; the orphan job reconciles any stragglers.
  await deleteObject(row.storageKey).catch(() => undefined);
  return { id: row.id };
}

/** Attach already-uploaded (pending/ready, issue-scoped) files to a comment. */
export async function linkToComment(ctx: Ctx, commentId: string, attachmentIds: string[]): Promise<{ linked: number }> {
  const comment = await db.select({ issueId: C.issueId }).from(C).where(eq(C.id, commentId));
  if (!comment[0]) throw new NotFoundError("Not found");
  const issue = await issueWorkspace(comment[0].issueId);
  if (!issue) throw new NotFoundError("Not found");
  assertCan(ctx, "issue:comment", { workspaceId: issue.workspaceId });
  // An attachment has exactly one parent (schema check), so linking to a
  // comment moves it from the issue scope to the comment.
  const rows = await db
    .update(A)
    .set({ commentId, issueId: null })
    .where(and(eq(A.issueId, comment[0].issueId), isNull(A.commentId), inArray(A.id, attachmentIds)))
    .returning({ id: A.id });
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
  const rows = await db.select().from(A).where(eq(A.id, attachmentId));
  const row = rows[0];
  if (!row || !ctx.memberships.has(row.workspaceId)) {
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
