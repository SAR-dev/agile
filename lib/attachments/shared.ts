import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { aiChatFiles as CF } from "@/db/schema/ai-chat";
import { attachments as A } from "@/db/schema/attachments";
import { meetings as M } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { pagePermissions, pages as WP, spaces as WS, spaceMembers as WSM } from "@/db/schema/wiki";
import { workspaces } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCanEditMeeting, assertNotArchived } from "@/lib/meetings/access";
import { assertCan, type Ctx, isVisibleWorkspace, type Resource } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { pageAccessOf } from "@/lib/wiki/shared";
import { extension } from "./filename";
import { BLOCKED_EXTENSIONS, MAX_ATTACHMENT_BYTES, WORKSPACE_STORAGE_QUOTA_BYTES } from "./limits";
import type { AttachmentView } from "./types";

export type AttachmentRow = {
  id: string;
  workspaceId: string;
  uploaderId: string;
  ticketId: string | null;
  pageId: string | null;
  commentId: string | null;
  meetingId: string | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes: number | null;
  uploadContext: string | null;
  storageKey: string;
  status: "pending" | "ready";
  processingStatus: AttachmentView["processingStatus"] | null;
  createdAt: Date;
};

/** Resolve an ticket id to its workspace and project, or null. */
export async function ticketWorkspace(ticketId: string): Promise<{ workspaceId: string; projectId: string } | null> {
  const rows = await db
    .select({ workspaceId: P.workspaceId, projectId: P.id })
    .from(I)
    .innerJoin(P, eq(I.projectId, P.id))
    .where(eq(I.id, ticketId));
  return rows[0] ?? null;
}

/** Resolve a meeting id to its workspace and archive state, or null. Meetings are workspace-level: no project is involved. */
export async function meetingWorkspace(meetingId: string): Promise<{ workspaceId: string; archivedAt: Date | null } | null> {
  const rows = await db.select({ workspaceId: M.workspaceId, archivedAt: M.archivedAt }).from(M).where(eq(M.id, meetingId));
  return rows[0] ?? null;
}

/** Resolve a page id to its space resource (workspace + space access), or null. */
export async function pageResource(ctx: Ctx, pageId: string): Promise<Resource | null> {
  const rows = await db
    .select({
      workspaceId: WS.workspaceId,
      defaultAccess: WS.defaultAccess,
      memberAccess: WSM.access,
      inheritSpaceAccess: WP.inheritSpaceAccess,
      grantAccess: pagePermissions.access,
    })
    .from(WP)
    .innerJoin(WS, eq(WP.spaceId, WS.id))
    .leftJoin(WSM, and(eq(WSM.spaceId, WS.id), eq(WSM.userId, ctx.userId)))
    .leftJoin(pagePermissions, and(eq(pagePermissions.pageId, WP.id), eq(pagePermissions.userId, ctx.userId)))
    .where(and(eq(WP.id, pageId), isNull(WP.deletedAt)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const pageAccess = pageAccessOf(ctx, row.workspaceId, {
    space: { defaultAccess: row.defaultAccess },
    memberAccess: row.memberAccess,
    inheritSpaceAccess: row.inheritSpaceAccess,
    grantAccess: row.grantAccess,
  });
  return { workspaceId: row.workspaceId, space: { defaultAccess: row.defaultAccess, memberAccess: row.memberAccess }, pageAccess };
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Reject disallowed types, oversized files, and quota overflows before a pending row is created. */
/** Compact MB rendering for limit messages: `25`, `1.5`, `0.25`. */
export function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return Number.isInteger(mb) ? String(mb) : String(Math.round(mb * 100) / 100);
}

export async function validateUpload(
  filename: string,
  sizeBytes: number,
  workspaceId: string,
  executor: Executor = db,
  maxBytes: number = MAX_ATTACHMENT_BYTES,
): Promise<void> {
  if (BLOCKED_EXTENSIONS.has(extension(filename))) {
    throw new ValidationError("That file type is not allowed");
  }
  if (sizeBytes > maxBytes) {
    throw new ValidationError({ key: "fileTooLarge", values: { limit: formatMegabytes(maxBytes) } }, { sizeBytes: "tooLarge" });
  }
  await assertQuotaFits(workspaceId, sizeBytes, 0, executor);
}

/**
 * Per-target file-count limit (ticket/wiki contexts; comment counts are
 * enforced when files link to a comment). Counts pending + ready rows so a
 * batch of sequential requests cannot race past the limit — callers hold
 * the per-workspace advisory lock.
 */
export async function assertTargetFileCount(
  executor: Executor,
  target: { kind: "ticket"; ticketId: string } | { kind: "page"; pageId: string } | { kind: "meeting"; meetingId: string },
  context: "ticket" | "wiki",
  maxFiles: number,
): Promise<void> {
  if (maxFiles <= 0) return;
  const parent =
    target.kind === "ticket"
      ? eq(A.ticketId, target.ticketId)
      : target.kind === "page"
        ? eq(A.pageId, target.pageId)
        : eq(A.meetingId, target.meetingId);
  const where = and(parent, eq(A.uploadContext, context), isNull(A.deletedAt));
  const [row] = await executor.select({ count: sql<number>`count(*)::int` }).from(A).where(where);
  if ((row?.count ?? 0) >= maxFiles) {
    throw new ValidationError({ key: "tooManyFiles", values: { limit: maxFiles } }, { files: "tooMany" });
  }
}

/**
 * Throws when `additionalBytes` on top of the workspace's current usage
 * (minus `excludeBytes` already counted, e.g. the pending row being
 * confirmed at its declared size) would exceed the quota.
 */
export async function assertQuotaFits(
  workspaceId: string,
  additionalBytes: number,
  excludeBytes: number,
  executor: Executor = db,
): Promise<void> {
  const [workspace] = await executor
    .select({ quota: workspaces.attachmentQuotaBytes })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  const limit = workspace?.quota ?? WORKSPACE_STORAGE_QUOTA_BYTES;
  const used = (await usedBytes(workspaceId, executor)) - excludeBytes;
  if (used + additionalBytes > limit) {
    throw new ValidationError("The workspace storage quota is full");
  }
}

export async function usedBytes(workspaceId: string, executor: Executor = db): Promise<number> {
  // sum() of bigints stays bigint (node-postgres returns it as a string);
  // the workspace quota is far below 2^53 so a number is safe here.
  const rows = await executor
    .select({ total: sql`coalesce(sum(${A.sizeBytes}), 0)` })
    .from(A)
    .where(and(eq(A.workspaceId, workspaceId), isNull(A.deletedAt)));
  const chat = await executor
    .select({ total: sql`coalesce(sum(${CF.sizeBytes}), 0)` })
    .from(CF)
    .where(eq(CF.workspaceId, workspaceId));
  return Number(rows[0]?.total ?? 0) + Number(chat[0]?.total ?? 0);
}

export type UploadTarget =
  | { kind: "ticket"; workspaceId: string; ticketId: string }
  | { kind: "page"; workspaceId: string; pageId: string }
  | { kind: "meeting"; workspaceId: string; meetingId: string };

/**
 * Resolve the upload's parent (ticket, page or meeting) to its workspace and check
 * the matching permission: any workspace member may upload to an ticket, a page
 * requires edit access to the page's space, and a meeting requires the same
 * edit right as the meeting itself and must not be archived.
 */
export async function resolveUploadTarget(
  ctx: Ctx,
  input: { ticketId?: string; pageId?: string; meetingId?: string },
): Promise<UploadTarget> {
  if (input.meetingId) {
    const meeting = await meetingWorkspace(input.meetingId);
    // Not found (not forbidden) for another workspace's meeting: assertCanEditMeeting answers non-members the same way.
    if (!meeting || !isVisibleWorkspace(ctx, meeting.workspaceId)) throw new NotFoundError("Not found");
    assertCanEditMeeting(ctx, meeting.workspaceId);
    assertNotArchived(meeting);
    return { kind: "meeting", workspaceId: meeting.workspaceId, meetingId: input.meetingId };
  }
  if (input.pageId) {
    const resource = await pageResource(ctx, input.pageId);
    if (!resource) throw new NotFoundError("Not found");
    assertCan(ctx, "page:edit", resource);
    return { kind: "page", workspaceId: resource.workspaceId, pageId: input.pageId };
  }
  if (!input.ticketId) throw new NotFoundError("Not found");
  const ticket = await ticketWorkspace(input.ticketId);
  if (!ticket) throw new NotFoundError("Not found");
  assertCan(ctx, "attachment:upload", { workspaceId: ticket.workspaceId, projectId: ticket.projectId });
  return { kind: "ticket", workspaceId: ticket.workspaceId, ticketId: input.ticketId };
}

/** Load a row the caller's workspace can see, or 404. */
export async function findOwned(ctx: Ctx, attachmentId: string): Promise<AttachmentRow> {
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
  return row as AttachmentRow;
}

export function toView(row: {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes?: number | null;
  processingStatus?: AttachmentView["processingStatus"] | null;
  uploaderId: string;
  createdAt: Date;
  uploaderName?: string;
  uploaderAvatarKey?: string | null;
}): AttachmentView {
  return {
    id: row.id,
    name: row.filename,
    sizeBytes: row.sizeBytes,
    mimeType: row.mimeType,
    kind: row.mimeType.startsWith("image/") ? "image" : "file",
    ...(row.originalSizeBytes != null && row.originalSizeBytes !== row.sizeBytes ? { processed: true } : {}),
    ...(row.processingStatus ? { processingStatus: row.processingStatus } : {}),
    downloadUrl: `/api/attachments/${row.id}/download`,
    ...(row.mimeType.startsWith("image/") ? { previewUrl: `/api/attachments/${row.id}/download?thumb=1` } : {}),
    uploadedBy: { id: row.uploaderId, name: row.uploaderName ?? "", avatarUrl: avatarSrc(row.uploaderId, row.uploaderAvatarKey) },
    createdAt: row.createdAt.toISOString(),
  };
}
