import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { projects as P } from "@/db/schema/projects";
import { tickets as I, ticketLinks as IK } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import { type Ctx, effectiveProjectRole } from "@/lib/permissions/can";
import { formatTicketKey } from "@/lib/utils";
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
 * Tickets still blocking `ticketId`: canonical `blocks` rows pointing at it whose
 * source ticket is not deleted and not in a Done-category status, scoped to the
 * workspace. This is the write-side twin of the `blocked` badge query in
 * `read-model-context.ts`.
 */
export async function listOpenBlockers(tx: Tx, workspaceId: string, ticketId: string): Promise<OpenBlocker[]> {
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
    .innerJoin(I, eq(IK.sourceTicketId, I.id))
    .innerJoin(P, eq(I.projectId, P.id))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .where(
      and(
        eq(IK.targetTicketId, ticketId),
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
 * tickets never leak to unlisted members.
 */
export function visibleBlockers(ctx: Ctx, workspaceId: string, blockers: readonly OpenBlocker[]): OpenBlocker[] {
  return blockers.filter((blocker) => effectiveProjectRole(ctx, { workspaceId, projectId: blocker.projectId }) !== null);
}

export function blockerKey(blocker: OpenBlocker): string {
  return formatTicketKey(blocker.projectKey, blocker.number);
}
