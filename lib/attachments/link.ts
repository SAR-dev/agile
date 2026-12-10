import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments as A } from "@/db/schema/attachments";
import { comments as C } from "@/db/schema/comments";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { issueWorkspace } from "./shared";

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
