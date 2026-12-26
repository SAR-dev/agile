import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { comments as C } from "@/db/schema/comments";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { pageVersions as PV, pages as WP, spaces as WS } from "@/db/schema/wiki";
import { ValidationError } from "@/lib/errors";
import { likePattern } from "@/lib/like";
import { assertCanEditMeeting, assertNotArchived } from "@/lib/meetings/access";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { deleteObject, headObject, presignGet } from "@/lib/storage/s3";
import { isInlineSafe } from "./filename";
import { findOwned, meetingWorkspace, pageResource, ticketWorkspace } from "./shared";
import { thumbKeyFor } from "./thumbnail";

async function commentTicketId(commentId: string): Promise<string | null> {
  const [row] = await db.select({ ticketId: C.ticketId }).from(C).where(eq(C.id, commentId)).limit(1);
  return row?.ticketId ?? null;
}

const DOWNLOAD_TTL = 300;

/**
 * Presigned URL for an attachment. `thumb` serves the downsized preview variant
 * (falls back to the stored file); `download` forces `Content-Disposition:
 * attachment` so images save to disk instead of rendering in the tab. `thumb`
 * wins when both are set, since a thumbnail is never the file to keep.
 */
export async function downloadUrl(ctx: Ctx, attachmentId: string, opts: { thumb?: boolean; download?: boolean } = {}): Promise<string> {
  const row = await findOwned(ctx, attachmentId);
  if (row.status !== "ready") throw new ValidationError("This file is not ready");
  // Parent ACL wins over workspace membership: restricted projects (Phase 11)
  // and restricted pages (Phase 10) must not leak files by UUID.
  if (row.pageId) {
    const resource = await pageResource(ctx, row.pageId);
    if (!resource) throw new ValidationError("This file is not ready");
    assertCan(ctx, "page:view", resource);
  } else if (row.meetingId) {
    // Meetings are workspace-level: any member who can view the meeting can download its files.
    const meeting = await meetingWorkspace(row.meetingId);
    if (!meeting) throw new ValidationError("This file is not ready");
    assertCan(ctx, "meeting:view", { workspaceId: row.workspaceId });
  } else {
    const parentTicketId = row.ticketId ?? (row.commentId ? await commentTicketId(row.commentId) : null);
    if (parentTicketId) {
      const ticket = await ticketWorkspace(parentTicketId);
      if (!ticket) throw new ValidationError("This file is not ready");
      assertCan(ctx, "attachment:download", { workspaceId: row.workspaceId, projectId: ticket.projectId });
    } else {
      assertCan(ctx, "attachment:download", { workspaceId: row.workspaceId });
    }
  }
  const inline = !opts.download && isInlineSafe(row.mimeType);
  // Thumbnail variant when requested and generated; falls back to the original.
  if (opts.thumb) {
    const thumbKey = thumbKeyFor(row.storageKey);
    if ((await headObject(thumbKey).catch(() => null)) !== null) {
      return presignGet(thumbKey, { filename: row.filename, inline: true, expiresInSeconds: DOWNLOAD_TTL });
    }
  }
  return presignGet(row.storageKey, { filename: row.filename, inline, expiresInSeconds: DOWNLOAD_TTL });
}

/** Soft delete by the uploader or a workspace owner; a meeting's files by anyone who can edit that (unarchived) meeting. */
export async function remove(ctx: Ctx, attachmentId: string): Promise<{ id: string }> {
  const row = await findOwned(ctx, attachmentId);
  if (row.meetingId) return removeMeetingAttachment(ctx, row.id, row.meetingId, row.storageKey);
  // A ticket or comment file follows its project: owning the upload is not
  // enough once the caller lost access, or is only a viewer there.
  const parentTicketId = row.ticketId ?? (row.commentId ? await commentTicketId(row.commentId) : null);
  const parentTicket = parentTicketId ? await ticketWorkspace(parentTicketId) : null;
  assertCan(ctx, "attachment:delete", { workspaceId: row.workspaceId, projectId: parentTicket?.projectId, ownerId: row.uploaderId });

  // An image can be embedded in an ticket description or a wiki page; deleting the
  // bytes would leave a broken reference behind, so the text has to go first.
  const needle = likePattern(row.id);
  // Fast paths: an attachment has exactly one parent, so only that parent's
  // content can embed it (was: leading-wildcard scan of every description
  // and page version in the workspace). Unparented legacy rows (none under
  // the =1 check) fall back to the workspace scan.
  if (row.pageId) {
    const [pageRef] = await db
      .select({ id: WP.id })
      .from(WP)
      .innerJoin(WS, eq(WS.id, WP.spaceId))
      .innerJoin(PV, eq(PV.id, WP.currentVersionId))
      .where(and(eq(WP.id, row.pageId), isNull(WP.deletedAt), sql`${PV.contentJson}::text LIKE ${needle}`))
      .limit(1);
    if (pageRef) throw new ValidationError("That file is used in a wiki page. Remove it from the page first.");
  } else if (parentTicketId) {
    const [ticketRef] = await db
      .select({ id: I.id })
      .from(I)
      .where(and(eq(I.id, parentTicketId), isNull(I.deletedAt), sql`${I.descriptionJson}::text LIKE ${needle}`))
      .limit(1);
    if (ticketRef) throw new ValidationError("That file is used in an ticket description. Remove it from the description first.");
  } else {
    const [ticketRef] = await db
      .select({ id: I.id })
      .from(I)
      .innerJoin(P, eq(P.id, I.projectId))
      .where(and(eq(P.workspaceId, row.workspaceId), isNull(I.deletedAt), sql`${I.descriptionJson}::text LIKE ${needle}`))
      .limit(1);
    if (ticketRef) throw new ValidationError("That file is used in an ticket description. Remove it from the description first.");
    const [pageRef] = await db
      .select({ id: WP.id })
      .from(WP)
      .innerJoin(WS, eq(WS.id, WP.spaceId))
      .innerJoin(PV, eq(PV.id, WP.currentVersionId))
      .where(and(eq(WS.workspaceId, row.workspaceId), isNull(WP.deletedAt), sql`${PV.contentJson}::text LIKE ${needle}`))
      .limit(1);
    if (pageRef) throw new ValidationError("That file is used in a wiki page. Remove it from the page first.");
  }

  await db.update(A).set({ deletedAt: new Date() }).where(eq(A.id, row.id));
  // Remove the object (and its thumbnail variant) best-effort; the orphan
  // job reconciles any stragglers.
  await deleteObject(row.storageKey).catch(() => undefined);
  await deleteObject(thumbKeyFor(row.storageKey)).catch(() => undefined);
  return { id: row.id };
}

/**
 * Meeting files are not referenced from any rich text (outcomes are plain text), so there is no
 * embed scan. The same edit right as the meeting itself applies, and an archived meeting is read-only.
 */
async function removeMeetingAttachment(ctx: Ctx, id: string, meetingId: string, storageKey: string): Promise<{ id: string }> {
  const meeting = await meetingWorkspace(meetingId);
  if (!meeting) throw new ValidationError("This file is not ready");
  assertCanEditMeeting(ctx, meeting.workspaceId);
  assertNotArchived(meeting);
  await db.update(A).set({ deletedAt: new Date() }).where(eq(A.id, id));
  await deleteObject(storageKey).catch(() => undefined);
  await deleteObject(thumbKeyFor(storageKey)).catch(() => undefined);
  return { id };
}
