import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { workPlanItems } from "@/db/schema/day-plan";
import { projects } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { tickets } from "@/db/schema/tickets";
import { todos } from "@/db/schema/todos";
import { statuses } from "@/db/schema/workspaces";
import type { Ctx } from "@/lib/permissions/can";
import type { SourceSearchHit } from "./search";
import { scope, timeZoneFor, todayIn } from "./shared";
import { loadPlanSources, sourceKey } from "./sources";
import type { WorkPlanSourceType } from "./types";

/** Quick ways to fill a day: work already in motion around the caller. */
export type PlanSuggestions = {
  inProgress: SourceSearchHit[];
  sprint: SourceSearchHit[];
  overdue: SourceSearchHit[];
  todos: SourceSearchHit[];
};

const GROUP_LIMIT = 5;
/** Assigned tickets read before limits and the not-already-planned filter. */
const CANDIDATES = 100;

/**
 * Suggestions for one day: tickets assigned to the caller that are in
 * progress, in an active sprint, or overdue, plus their open to-dos. Grouped,
 * access-filtered through the same source loaders as search, and excluding
 * anything already on that day's plan.
 */
export async function planSuggestions(
  ctx: Ctx,
  workspaceId: string,
  input: { day?: string; timeZone?: string } = {},
): Promise<PlanSuggestions> {
  scope(ctx, workspaceId);
  const timeZone = await timeZoneFor(ctx, input.timeZone);
  const day = input.day ?? todayIn(timeZone);
  const today = todayIn(timeZone);

  const existing = await db
    .select({ sourceType: workPlanItems.sourceType, sourceId: workPlanItems.sourceId })
    .from(workPlanItems)
    .where(and(eq(workPlanItems.workspaceId, workspaceId), eq(workPlanItems.userId, ctx.userId), eq(workPlanItems.day, day)));
  const plannedKeys = new Set(existing.map((row) => sourceKey(row.sourceType, row.sourceId)));

  const assigned = await db
    .select({
      id: tickets.id,
      dueDate: tickets.dueDate,
      category: statuses.category,
      sprintState: sprints.state,
    })
    .from(tickets)
    .innerJoin(projects, eq(projects.id, tickets.projectId))
    .innerJoin(statuses, eq(statuses.id, tickets.statusId))
    .leftJoin(sprints, eq(sprints.id, tickets.sprintId))
    .where(
      and(
        eq(projects.workspaceId, workspaceId),
        eq(tickets.assigneeId, ctx.userId),
        isNull(tickets.deletedAt),
        eq(tickets.inTriage, false),
      ),
    )
    .orderBy(asc(tickets.dueDate), desc(tickets.updatedAt))
    .limit(CANDIDATES);

  const fresh = assigned.filter((ticket) => !plannedKeys.has(sourceKey("ticket", ticket.id)));
  const sources = await loadPlanSources(
    ctx,
    workspaceId,
    fresh.map((ticket) => ({ sourceType: "ticket" as WorkPlanSourceType, sourceId: ticket.id })),
  );
  const hit = (ticketId: string): SourceSearchHit | null => {
    const source = sources.get(sourceKey("ticket", ticketId));
    return source ? { sourceType: "ticket", ...source } : null;
  };
  const group = (keep: (ticket: (typeof fresh)[number]) => boolean): SourceSearchHit[] =>
    fresh
      .flatMap((ticket) => {
        const found = keep(ticket) ? hit(ticket.id) : null;
        return found ? [found] : [];
      })
      .slice(0, GROUP_LIMIT);

  const todoRows = await db
    .select({ sourceType: todos.sourceType, sourceId: todos.sourceId })
    .from(todos)
    .where(
      and(
        eq(todos.workspaceId, workspaceId),
        eq(todos.userId, ctx.userId),
        isNull(todos.doneAt),
        isNotNull(todos.sourceType),
        isNotNull(todos.sourceId),
      ),
    )
    .orderBy(asc(todos.createdAt))
    .limit(CANDIDATES);
  const todoRefs = todoRows.flatMap((row) =>
    row.sourceType && row.sourceId && !plannedKeys.has(sourceKey(row.sourceType, row.sourceId))
      ? [{ sourceType: row.sourceType, sourceId: row.sourceId }]
      : [],
  );
  const todoSources = await loadPlanSources(ctx, workspaceId, todoRefs);
  const todoHits = todoRefs
    .flatMap((ref) => {
      const source = todoSources.get(sourceKey(ref.sourceType, ref.sourceId));
      return source ? [{ sourceType: ref.sourceType, ...source }] : [];
    })
    .slice(0, GROUP_LIMIT);

  return {
    inProgress: group((ticket) => ticket.category === "doing"),
    sprint: group((ticket) => ticket.sprintState === "active" && ticket.category !== "done"),
    overdue: group((ticket) => ticket.dueDate !== null && ticket.dueDate < today && ticket.category !== "done"),
    todos: todoHits,
  };
}
