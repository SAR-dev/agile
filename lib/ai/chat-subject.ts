import "server-only";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { aiChats } from "@/db/schema/ai-chat";
import { tickets } from "@/db/schema/tickets";
import { type Ctx, can } from "@/lib/permissions/can";

/** Whether this is a live ticket of the project that the person may open. */
export async function isProjectTicket(scope: { ctx: Ctx; workspaceId: string; projectId: string }, ticketId: string): Promise<boolean> {
  if (!can(scope.ctx, "ticket:view", { workspaceId: scope.workspaceId, projectId: scope.projectId })) return false;
  const [row] = await db
    .select({ id: tickets.id })
    .from(tickets)
    .where(and(eq(tickets.id, ticketId), eq(tickets.projectId, scope.projectId), isNull(tickets.deletedAt)));
  return Boolean(row);
}

/**
 * Hides a chat whose ticket was deleted or moved out of the chat's project.
 * Project access itself is checked by the caller's scope.
 */
export function subjectVisible() {
  return or(
    isNull(aiChats.subjectId),
    sql`exists (select 1 from ${tickets} where ${tickets.id} = ${aiChats.subjectId} and ${tickets.projectId} = ${aiChats.projectId} and ${tickets.deletedAt} is null)`,
  );
}
