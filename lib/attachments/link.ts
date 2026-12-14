import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { comments as C } from "@/db/schema/comments";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { resolveUploadLimits } from "@/lib/images/context";
import { getUploadLimits } from "@/lib/images/policy";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { listForComments } from "./list";
import { issueWorkspace } from "./shared";
import type { AttachmentView } from "./types";

/** Attach already-uploaded (pending/ready, issue-scoped) files to a comment. */
export async function linkToComment(
  ctx: Ctx,
  commentId: string,
  attachmentIds: string[],
): Promise<{ linked: number; attachments: AttachmentView[] }> {
  if (attachmentIds.length === 0) return { linked: 0, attachments: [] };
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
  // Per-comment file count (the comment-context limit).
  const limits = await getUploadLimits("comment").catch(() => resolveUploadLimits("comment", null));
  if (limits.maxFiles > 0) {
    const [existing] = await db
      .select({ value: count() })
      .from(A)
      .where(and(eq(A.commentId, commentId), isNull(A.deletedAt)));
    if ((existing?.value ?? 0) + new Set(attachmentIds).size > limits.maxFiles) {
      throw new ValidationError({ key: "tooManyFiles", values: { limit: limits.maxFiles } }, { files: "tooMany" });
    }
  }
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
  const grouped = await listForComments(ctx, issue.workspaceId, [commentId]);
  return { linked: rows.length, attachments: grouped.get(commentId) ?? [] };
}
