import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { comments as C } from "@/db/schema/comments";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { getUploadLimitsSafe } from "@/lib/images/policy";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { listForComments } from "./list";
import { ticketWorkspace } from "./shared";
import type { AttachmentView } from "./types";

/** Attach already-uploaded (pending/ready, ticket-scoped) files to a comment. */
export async function linkToComment(
  ctx: Ctx,
  commentId: string,
  attachmentIds: string[],
): Promise<{ linked: number; attachments: AttachmentView[] }> {
  if (attachmentIds.length === 0) return { linked: 0, attachments: [] };
  const comment = await db
    .select({ ticketId: C.ticketId, authorId: C.authorId })
    .from(C)
    .where(and(eq(C.id, commentId), isNull(C.deletedAt)))
    .limit(1);
  if (!comment[0]) throw new NotFoundError("Not found");
  const ticket = await ticketWorkspace(comment[0].ticketId);
  if (!ticket) throw new NotFoundError("Not found");
  assertCan(ctx, "ticket:comment", { workspaceId: ticket.workspaceId, projectId: ticket.projectId });
  // Anyone who may comment could otherwise re-parent somebody else's upload: the
  // caller must own the comment, own the files, and have finished uploading them.
  if (comment[0].authorId !== ctx.userId) throw new ForbiddenError("You can only attach files to your own comment");
  const limits = await getUploadLimitsSafe("comment");
  // The count check and the re-parenting run under one per-comment lock, so two
  // concurrent links cannot each pass the check and together exceed the limit.
  const linked = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`comment-files:${commentId}`}))`);
    if (limits.maxFiles > 0) {
      const [existing] = await tx
        .select({ value: count() })
        .from(A)
        .where(and(eq(A.commentId, commentId), isNull(A.deletedAt)));
      if ((existing?.value ?? 0) + new Set(attachmentIds).size > limits.maxFiles) {
        throw new ValidationError({ key: "tooManyFiles", values: { limit: limits.maxFiles } }, { files: "tooMany" });
      }
    }
    // An attachment has exactly one parent (schema check), so linking to a
    // comment moves it from the ticket scope to the comment.
    const rows = await tx
      .update(A)
      .set({ commentId, ticketId: null })
      .where(
        and(
          eq(A.ticketId, comment[0].ticketId),
          isNull(A.commentId),
          eq(A.uploaderId, ctx.userId),
          eq(A.status, "ready"),
          inArray(A.id, attachmentIds),
        ),
      )
      .returning({ id: A.id });
    if (rows.length !== attachmentIds.length) throw new ValidationError("Some of those files are not ready to attach");
    return rows.length;
  });
  const grouped = await listForComments(ctx, ticket.workspaceId, [commentId]);
  return { linked, attachments: grouped.get(commentId) ?? [] };
}
