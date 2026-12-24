import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { tickets as I, ticketLinks as IK } from "@/db/schema/tickets";
import { formatTicketKey } from "@/lib/utils";
import type { ForEachTarget } from "./tree";

/** Keys of the tickets a `for_each` block visits, read when the block runs. */
export async function relatedKeys(workspaceId: string, ticketId: string, target: ForEachTarget): Promise<string[]> {
  const ids: string[] = [];
  if (target === "parent") {
    const [row] = await db.select({ parentId: I.parentId }).from(I).where(eq(I.id, ticketId)).limit(1);
    if (row?.parentId) ids.push(row.parentId);
  }
  if (target === "linked") {
    const links = await db
      .select({ source: IK.sourceTicketId, target: IK.targetTicketId })
      .from(IK)
      .where(or(eq(IK.sourceTicketId, ticketId), eq(IK.targetTicketId, ticketId)));
    ids.push(...new Set(links.map((link) => (link.source === ticketId ? link.target : link.source))));
  }
  if (target !== "subtasks" && ids.length === 0) return [];
  const rows = await db
    .select({ projectKey: P.key, number: I.number })
    .from(I)
    .innerJoin(P, eq(P.id, I.projectId))
    .where(and(eq(P.workspaceId, workspaceId), isNull(I.deletedAt), target === "subtasks" ? eq(I.parentId, ticketId) : inArray(I.id, ids)))
    .orderBy(asc(P.key), asc(I.number));
  return rows.map((row) => formatTicketKey(row.projectKey, row.number));
}
