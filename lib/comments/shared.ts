import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { issues } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";
import { one } from "@/lib/db/one";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx, isOwnerIn } from "@/lib/permissions/can";

export type NoticeType = "mentioned" | "replied" | "commented";
export type Notice = { userId: string; type: NoticeType };

export async function issueByKey(ctx: Ctx, workspaceId: string, key: string, action: "issue:view" | "issue:comment" | "issue:edit") {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(key);
  if (!match) throw new NotFoundError("Issue not found");
  const project = await one(
    db
      .select({ id: projects.id, workspaceId: projects.workspaceId })
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, match[1] ?? "")))
      .limit(1),
  );
  if (!project) throw new NotFoundError("Issue not found");
  assertCan(ctx, action, { workspaceId: project.workspaceId, projectId: project.id });
  const issue = await one(
    db
      .select({ id: issues.id, projectId: issues.projectId })
      .from(issues)
      .where(and(eq(issues.projectId, project.id), eq(issues.number, Number(match[2] ?? "0")), isNull(issues.deletedAt)))
      .limit(1),
  );
  if (!issue) throw new NotFoundError("Issue not found");
  return issue;
}

export async function commentInIssue(issueId: string, commentId: string) {
  const row = await one(
    db
      .select()
      .from(comments)
      .where(and(eq(comments.id, commentId), eq(comments.issueId, issueId)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Comment not found");
  return row;
}

/** comment:edit is member-allowed in can(), so ownership is enforced here as well. */
export function assertAuthor(ctx: Ctx, workspaceId: string, authorId: string, action: "comment:edit" | "comment:delete"): void {
  assertCan(ctx, action, { workspaceId, ownerId: authorId });
  if (action === "comment:edit" && ctx.userId !== authorId && !isOwnerIn(ctx, workspaceId)) {
    throw new ForbiddenError("Forbidden");
  }
}

export async function notifyAll(workspaceId: string, actorId: string, issueId: string, commentId: string, body: string, notices: Notice[]) {
  await Promise.all(
    notices.map((notice) =>
      notifyUser({
        userId: notice.userId,
        workspaceId,
        actorId,
        type: notice.type,
        issueId,
        commentId,
        payload: { excerpt: body.slice(0, 200) },
      }),
    ),
  );
}
