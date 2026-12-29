import "server-only";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { aiChats } from "@/db/schema/ai-chat";
import { tickets } from "@/db/schema/tickets";
import { pages, spaces } from "@/db/schema/wiki";
import { type Ctx, can, isOwnerIn } from "@/lib/permissions/can";
import { pageVisibleSql } from "@/lib/permissions/page-sql";
import { readablePages } from "./chat-references";
import type { ReferenceId } from "./reference-types";

type SubjectScope = { ctx: Ctx; workspaceId: string; projectId: string | null };

/** Whether this is a live ticket of the project that the person may open. */
export async function isProjectTicket({ ctx, workspaceId, projectId }: SubjectScope, ticketId: string): Promise<boolean> {
  if (!projectId || !can(ctx, "ticket:view", { workspaceId, projectId })) return false;
  const [row] = await db
    .select({ id: tickets.id })
    .from(tickets)
    .where(and(eq(tickets.id, ticketId), eq(tickets.projectId, projectId), isNull(tickets.deletedAt)));
  return Boolean(row);
}

/** Whether a new chat may be about this: a ticket of its project, or a published page the person may read. */
export async function isSubject(scope: SubjectScope, subject: ReferenceId): Promise<boolean> {
  if (subject.kind === "ticket") return isProjectTicket(scope, subject.id);
  return (await readablePages(scope.ctx, scope.workspaceId, { ids: [subject.id] })).length > 0;
}

/**
 * Hides a chat whose ticket was deleted or moved out of the chat's project, or
 * whose page the person can no longer read (the SQL form of `readablePages`).
 * Project access itself is checked by the caller's scope.
 */
export function subjectVisible({ ctx, workspaceId }: SubjectScope) {
  const pageAccess = isOwnerIn(ctx, workspaceId) ? sql`true` : pageVisibleSql(aiChats.subjectId, workspaceId, ctx.userId);
  return or(
    isNull(aiChats.subjectId),
    and(
      eq(aiChats.subjectKind, "ticket"),
      sql`exists (select 1 from ${tickets} where ${tickets.id} = ${aiChats.subjectId} and ${tickets.projectId} = ${aiChats.projectId} and ${tickets.deletedAt} is null)`,
    ),
    and(
      eq(aiChats.subjectKind, "page"),
      sql`exists (select 1 from ${pages} inner join ${spaces} on ${spaces.id} = ${pages.spaceId} where ${pages.id} = ${aiChats.subjectId} and ${spaces.workspaceId} = ${workspaceId} and ${spaces.archivedAt} is null and ${pages.deletedAt} is null and ${pages.archivedAt} is null and ${pages.currentVersionId} is not null)`,
      pageAccess,
    ),
  );
}
