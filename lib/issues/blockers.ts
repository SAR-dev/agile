import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { issues as I, issueLinks as IK } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { statuses as ST } from "@/db/schema/workspaces";
import { type Ctx, effectiveProjectRole } from "@/lib/permissions/can";
import { formatIssueKey } from "@/lib/utils";
import type { Tx } from "./types";

export type OpenBlocker = {
  id: string;
  projectId: string;
  projectKey: string;
  number: number;
  title: string;
  statusName: string;
};

/**
 * Issues still blocking `issueId`: canonical `blocks` rows pointing at it whose
 * source issue is not deleted and not in a Done-category status, scoped to the
 * workspace. This is the write-side twin of the `blocked` badge query in
 * `read-model-context.ts`.
 */
export async function listOpenBlockers(tx: Tx, workspaceId: string, issueId: string): Promise<OpenBlocker[]> {
  return tx
    .select({
      id: I.id,
      projectId: I.projectId,
      projectKey: P.key,
      number: I.number,
      title: I.title,
      statusName: ST.name,
    })
    .from(IK)
    .innerJoin(I, eq(IK.sourceIssueId, I.id))
    .innerJoin(P, eq(I.projectId, P.id))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .where(
      and(
        eq(IK.targetIssueId, issueId),
        eq(IK.type, "blocks"),
        eq(P.workspaceId, workspaceId),
        isNull(I.deletedAt),
        ne(ST.category, "done"),
      ),
    )
    .orderBy(asc(P.key), asc(I.number));
}

/**
 * Blockers the caller may be shown (key/title): those in projects they can
 * still view. Enforcement counts every open blocker; only the display list
 * (error message, override event) is narrowed so a restricted project's
 * issues never leak to unlisted members.
 */
export function visibleBlockers(ctx: Ctx, workspaceId: string, blockers: readonly OpenBlocker[]): OpenBlocker[] {
  return blockers.filter((blocker) => effectiveProjectRole(ctx, { workspaceId, projectId: blocker.projectId }) !== null);
}

export function blockerKey(blocker: OpenBlocker): string {
  return formatIssueKey(blocker.projectKey, blocker.number);
}
