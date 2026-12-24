import { and, desc, inArray, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { sprintTicketHistory as H, sprints as S } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import type { AnalyticsInputs } from "./analytics-context";
import type { SprintCommitmentRow } from "./analytics-types";

/**
 * Sprint commitment across recent sprints: planned, added, removed, completed
 * and carried-over counts and points, derived from sprint history rows.
 * Only started sprints carry commitment data - planned ones have a null
 * `started_at`, which sorts first under DESC and would fill the 12 slots.
 */
export async function sprintCommitmentReport({
  canView,
  tickets,
  statusById,
  projectKeyById,
}: AnalyticsInputs): Promise<SprintCommitmentRow[]> {
  const sprintRows =
    canView.length === 0
      ? []
      : await db
          .select({ id: S.id, projectId: S.projectId, name: S.name, state: S.state, startDate: S.startDate, startedAt: S.startedAt })
          .from(S)
          .where(
            and(
              inArray(
                S.projectId,
                canView.map((p) => p.id),
              ),
              inArray(S.state, ["active", "completed"]),
            ),
          )
          .orderBy(sql`${S.startedAt} desc nulls last`, desc(S.createdAt))
          .limit(12);
  let sprintCommitment: SprintCommitmentRow[] = [];
  if (sprintRows.length > 0) {
    const historyRows = await db
      .select({
        sprintId: H.sprintId,
        ticketId: H.ticketId,
        addedAt: H.addedAt,
        removedAt: H.removedAt,
        outcome: H.outcome,
        estimateAtAdd: H.estimateAtAdd,
        estimateAtEnd: H.estimateAtEnd,
      })
      .from(H)
      .where(
        inArray(
          H.sprintId,
          sprintRows.map((s) => s.id),
        ),
      );
    // Current category for active-sprint completions (outcome not stamped yet).
    const historyTicketIds = [...new Set(historyRows.map((row) => row.ticketId))];
    const categoryByTicket = new Map<string, string>();
    if (historyTicketIds.length > 0) {
      const memberRows = await db.select({ id: I.id, statusId: I.statusId }).from(I).where(inArray(I.id, historyTicketIds));
      for (const member of memberRows) categoryByTicket.set(member.id, statusById.get(member.statusId)?.category ?? "todo");
    }
    const inScopeTicket = new Set(tickets.map((row) => row.id));
    for (const sprint of sprintRows) {
      const boundary = sprint.startedAt ?? (sprint.startDate ? new Date(`${sprint.startDate}T00:00:00Z`) : new Date(0));
      const row: SprintCommitmentRow = {
        sprintId: sprint.id,
        projectKey: projectKeyById.get(sprint.projectId) ?? "",
        sprintName: sprint.name,
        state: sprint.state === "active" ? "active" : "completed",
        planned: 0,
        added: 0,
        removed: 0,
        completed: 0,
        carriedOver: 0,
        plannedPoints: 0,
        completedPoints: 0,
      };
      for (const history of historyRows.filter((h) => h.sprintId === sprint.id)) {
        if (!inScopeTicket.has(history.ticketId)) continue;
        const points = (value: string | null) => (value ? Number(value) : 0);
        if (history.addedAt < boundary) {
          row.planned += 1;
          row.plannedPoints += points(history.estimateAtAdd);
        } else {
          row.added += 1;
        }
        if (history.removedAt && history.outcome === null) row.removed += 1;
        const completed =
          history.outcome === "completed" ||
          (sprint.state === "active" && !history.removedAt && categoryByTicket.get(history.ticketId) === "done");
        if (completed) {
          row.completed += 1;
          row.completedPoints += points(history.estimateAtEnd ?? history.estimateAtAdd);
        }
        if (history.outcome === "incomplete_to_backlog" || history.outcome === "incomplete_to_sprint") row.carriedOver += 1;
      }
      sprintCommitment.push(row);
    }
    // Sprints with no in-scope history (e.g. sprints whose tickets were all
    // deleted) carry no commitment signal — skip zero rows.
    sprintCommitment = sprintCommitment.filter((row) => row.planned + row.added + row.removed + row.completed + row.carriedOver > 0);
  }
  return sprintCommitment;
}
