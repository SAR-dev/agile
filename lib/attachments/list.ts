import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { comments as C } from "@/db/schema/comments";
import { users as U } from "@/db/schema/identity";
import { meetings as M } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { pages as WP, spaces as WS } from "@/db/schema/wiki";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, can, effectiveProjectRole } from "@/lib/permissions/can";
import { fileKind } from "./filename";
import { pageResource, ticketWorkspace, toView } from "./shared";
import type { AttachmentView, WorkspaceFileView } from "./types";

/** Ready, non-deleted attachments that belong to a page. */
export async function listForPage(ctx: Ctx, pageId: string): Promise<AttachmentView[]> {
  const resource = await pageResource(ctx, pageId);
  if (!resource) throw new NotFoundError("Not found");
  assertCan(ctx, "page:view", resource);
  const rows = await db
    .select({ a: A, name: U.name, avatarKey: U.avatarKey })
    .from(A)
    .innerJoin(U, eq(A.uploaderId, U.id))
    .where(and(eq(A.pageId, pageId), eq(A.status, "ready"), isNull(A.deletedAt)))
    .orderBy(A.createdAt)
    .limit(500);
  return rows.map((row) => toView({ ...row.a, uploaderName: row.name, uploaderAvatarKey: row.avatarKey }));
}

/**
 * Ready attachments grouped by the comment they belong to. Comment files are stored
 * with `commentId` and no `ticketId`, so an ticket-level list never sees them — this is
 * what puts them back on the comment. Scoped to the workspace through the comment's
 * ticket, never by comment id alone.
 */
export async function listForComments(ctx: Ctx, workspaceId: string, commentIds: string[]): Promise<Map<string, AttachmentView[]>> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const grouped = new Map<string, AttachmentView[]>();
  if (commentIds.length === 0) return grouped;
  const rows = await db
    .select({ a: A, uploaderName: U.name, uploaderAvatarKey: U.avatarKey, commentId: A.commentId })
    .from(A)
    .innerJoin(U, eq(U.id, A.uploaderId))
    .innerJoin(C, eq(C.id, A.commentId))
    .innerJoin(I, eq(I.id, C.ticketId))
    .innerJoin(P, eq(P.id, I.projectId))
    .where(and(eq(P.workspaceId, workspaceId), inArray(A.commentId, commentIds), eq(A.status, "ready"), isNull(A.deletedAt)))
    .orderBy(A.createdAt);
  for (const row of rows) {
    if (!row.commentId) continue;
    const list = grouped.get(row.commentId) ?? [];
    list.push(toView({ ...row.a, uploaderName: row.uploaderName, uploaderAvatarKey: row.uploaderAvatarKey }));
    grouped.set(row.commentId, list);
  }
  return grouped;
}

/** Ready attachments in the workspace (newest 1000 rows) plus the exact total size — the storage settings screen. */
export async function listForWorkspace(ctx: Ctx, workspaceId: string): Promise<{ files: WorkspaceFileView[]; totalBytes: number }> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const [totalRow] = await db
    .select({ total: sql<number>`coalesce(sum(${A.sizeBytes}), 0)`.mapWith(Number) })
    .from(A)
    .where(and(eq(A.workspaceId, workspaceId), eq(A.status, "ready"), isNull(A.deletedAt)));
  const rows = await db
    .select({
      id: A.id,
      filename: A.filename,
      mimeType: A.mimeType,
      sizeBytes: A.sizeBytes,
      createdAt: A.createdAt,
      uploaderId: A.uploaderId,
      uploaderName: U.name,
      ticketNumber: I.number,
      projectKey: P.key,
      projectId: I.projectId,
      attachmentPageId: A.pageId,
      spaceKey: WS.key,
      meetingTitle: M.title,
      attachmentMeetingId: A.meetingId,
    })
    .from(A)
    .innerJoin(U, eq(U.id, A.uploaderId))
    // Comment attachments point at the comment's ticket.
    .leftJoin(C, eq(C.id, A.commentId))
    .leftJoin(I, eq(I.id, sql`coalesce(${A.ticketId}, ${C.ticketId})`))
    .leftJoin(P, eq(P.id, I.projectId))
    .leftJoin(WP, eq(WP.id, A.pageId))
    .leftJoin(WS, eq(WS.id, WP.spaceId))
    .leftJoin(M, eq(M.id, A.meetingId))
    .where(and(eq(A.workspaceId, workspaceId), eq(A.status, "ready"), isNull(A.deletedAt)))
    .orderBy(sql`${A.createdAt} desc`)
    .limit(1000);

  // Parent access wins over workspace membership: restricted projects
  // and pages contribute no rows for unlisted members (totals above stay
  // workspace-wide for quota reporting by owners).
  const pageViewCache = new Map<string, boolean>();
  const visibleRows = [];
  for (const row of rows) {
    if (row.attachmentPageId) {
      if (!pageViewCache.has(row.attachmentPageId)) {
        const resource = await pageResource(ctx, row.attachmentPageId).catch(() => null);
        pageViewCache.set(row.attachmentPageId, Boolean(resource && can(ctx, "page:view", resource)));
      }
      if (pageViewCache.get(row.attachmentPageId)) visibleRows.push(row);
    } else if (row.attachmentMeetingId) {
      // Meetings are workspace-level: every member who may list files sees them.
      visibleRows.push(row);
    } else if (row.projectId) {
      if (effectiveProjectRole(ctx, { workspaceId, projectId: row.projectId }) !== null) visibleRows.push(row);
    } else {
      visibleRows.push(row);
    }
  }
  const files = visibleRows.map((row) => ({
    id: row.id,
    name: row.filename,
    sizeBytes: row.sizeBytes,
    kind: fileKind(row.mimeType),
    attachedTo:
      row.projectKey && row.ticketNumber !== null ? `${row.projectKey}-${row.ticketNumber}` : (row.meetingTitle ?? row.spaceKey ?? ""),
    uploader: { id: row.uploaderId, name: row.uploaderName },
    createdAt: row.createdAt.toISOString(),
  }));
  return { files, totalBytes: totalRow?.total ?? 0 };
}

export async function listForTicket(ctx: Ctx, ticketId: string): Promise<AttachmentView[]> {
  const ticket = await ticketWorkspace(ticketId);
  if (!ticket) throw new NotFoundError("Not found");
  assertCan(ctx, "attachment:download", { workspaceId: ticket.workspaceId, projectId: ticket.projectId });
  const rows = await db
    .select({ a: A, name: U.name, avatarKey: U.avatarKey })
    .from(A)
    .innerJoin(U, eq(A.uploaderId, U.id))
    .where(and(eq(A.ticketId, ticketId), eq(A.status, "ready"), isNull(A.deletedAt)))
    .orderBy(A.createdAt)
    .limit(500);
  return rows.map((row) => toView({ ...row.a, uploaderName: row.name, uploaderAvatarKey: row.avatarKey }));
}

/**
 * Ready attachments of the given meetings, grouped by meeting. No permission check of its own:
 * callers have already resolved each meeting through `meetingById` (workspace + `meeting:view`),
 * and the ids come from that lookup, never from the client.
 */
export async function loadMeetingAttachments(meetingIds: readonly string[]): Promise<Map<string, AttachmentView[]>> {
  const grouped = new Map<string, AttachmentView[]>();
  if (meetingIds.length === 0) return grouped;
  const rows = await db
    .select({ a: A, name: U.name, avatarKey: U.avatarKey })
    .from(A)
    .innerJoin(U, eq(A.uploaderId, U.id))
    .where(and(inArray(A.meetingId, [...meetingIds]), eq(A.status, "ready"), isNull(A.deletedAt)))
    .orderBy(A.createdAt)
    .limit(500);
  for (const row of rows) {
    if (!row.a.meetingId) continue;
    const list = grouped.get(row.a.meetingId) ?? [];
    list.push(toView({ ...row.a, uploaderName: row.name, uploaderAvatarKey: row.avatarKey }));
    grouped.set(row.a.meetingId, list);
  }
  return grouped;
}

/** Ready attachment counts per meeting (same trust rules as `loadMeetingAttachments`). */
export async function countMeetingAttachments(meetingIds: readonly string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (meetingIds.length === 0) return counts;
  const rows = await db
    .select({ meetingId: A.meetingId, count: sql<number>`count(*)::int` })
    .from(A)
    .where(and(inArray(A.meetingId, [...meetingIds]), eq(A.status, "ready"), isNull(A.deletedAt)))
    .groupBy(A.meetingId);
  for (const row of rows) if (row.meetingId) counts.set(row.meetingId, row.count);
  return counts;
}
