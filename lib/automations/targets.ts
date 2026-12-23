import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db/index";
import { issues as I, issueLinks as IK } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { formatIssueKey } from "@/lib/utils";
import type { ForEachTarget } from "./tree";

/** Keys of the issues a `for_each` block visits, read when the block runs. */
export async function relatedKeys(workspaceId: string, issueId: string, target: ForEachTarget): Promise<string[]> {
  const ids: string[] = [];
  if (target === "parent") {
    const [row] = await db.select({ parentId: I.parentId }).from(I).where(eq(I.id, issueId)).limit(1);
    if (row?.parentId) ids.push(row.parentId);
  }
  if (target === "linked") {
    const links = await db
      .select({ source: IK.sourceIssueId, target: IK.targetIssueId })
      .from(IK)
      .where(or(eq(IK.sourceIssueId, issueId), eq(IK.targetIssueId, issueId)));
    ids.push(...new Set(links.map((link) => (link.source === issueId ? link.target : link.source))));
  }
  if (target !== "subtasks" && ids.length === 0) return [];
  const rows = await db
    .select({ projectKey: P.key, number: I.number })
    .from(I)
    .innerJoin(P, eq(P.id, I.projectId))
    .where(and(eq(P.workspaceId, workspaceId), isNull(I.deletedAt), target === "subtasks" ? eq(I.parentId, issueId) : inArray(I.id, ids)))
    .orderBy(asc(P.key), asc(I.number));
  return rows.map((row) => formatIssueKey(row.projectKey, row.number));
}
