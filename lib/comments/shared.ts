import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { one } from "@/lib/db/one";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx, isOwnerIn } from "@/lib/permissions/can";

export type NoticeType = "mentioned" | "replied" | "commented";
export type Notice = { userId: string; type: NoticeType };

export async function ticketByKey(ctx: Ctx, workspaceId: string, key: string, action: "ticket:view" | "ticket:comment" | "ticket:edit") {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(key);
  if (!match) throw new NotFoundError("Ticket not found");
  const project = await one(
    db
      .select({ id: projects.id, workspaceId: projects.workspaceId })
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, match[1] ?? "")))
      .limit(1),
  );
  if (!project) throw new NotFoundError("Ticket not found");
  assertCan(ctx, action, { workspaceId: project.workspaceId, projectId: project.id });
  const ticket = await one(
    db
      .select({ id: tickets.id, projectId: tickets.projectId })
      .from(tickets)
      .where(and(eq(tickets.projectId, project.id), eq(tickets.number, Number(match[2] ?? "0")), isNull(tickets.deletedAt)))
      .limit(1),
  );
  if (!ticket) throw new NotFoundError("Ticket not found");
  return ticket;
}

export async function commentInTicket(ticketId: string, commentId: string) {
  const row = await one(
    db
      .select()
      .from(comments)
      .where(and(eq(comments.id, commentId), eq(comments.ticketId, ticketId)))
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

export async function notifyAll(
  workspaceId: string,
  actorId: string,
  ticketId: string,
  commentId: string,
  body: string,
  notices: Notice[],
) {
  await Promise.all(
    notices.map((notice) =>
      notifyUser({
        userId: notice.userId,
        workspaceId,
        actorId,
        type: notice.type,
        ticketId,
        commentId,
        payload: { excerpt: body.slice(0, 200) },
      }),
    ),
  );
}
