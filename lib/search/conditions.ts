import { and, eq, ilike, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { labels as L, projects as P, projectComponents as PC, projectFields as PF, projectReleases as PR } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { tickets as I, ticketFieldValues as IFV, ticketLabels as IL } from "@/db/schema/tickets";
import { memberships as M, statuses as ST } from "@/db/schema/workspaces";
import { likePattern } from "@/lib/like";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { typesByKey } from "@/lib/workspaces/ticket-types";
import { coerceFieldValue, type ParsedSearch } from "./query";
import { isUnassignedQuery, matchAssigneeIds, matchStatuses } from "./resolve";

const SPRINT_STATES = ["planned", "active", "completed"] as const;

/**
 * Resolves the name-based JQL-lite model to SQL conditions. Every lookup is
 * workspace-scoped; an unresolvable name matches nothing (`false`) rather
 * than silently widening the search.
 */
export async function parsedConditions(ctx: Ctx, workspaceId: string, parsed: ParsedSearch): Promise<(SQL | undefined)[]> {
  const conditions: (SQL | undefined)[] = [];

  if (parsed.ticketKey) {
    conditions.push(eq(P.key, parsed.ticketKey.projectKey), eq(I.number, parsed.ticketKey.number));
  }
  if (parsed.status) {
    // Tolerant resolution (A14a): display name, key or loose punctuation all
    // land on the same workspace statuses; unknown values match nothing.
    const rows = await db
      .select({ id: ST.id, key: ST.key, name: ST.name, category: ST.category })
      .from(ST)
      .where(and(eq(ST.workspaceId, workspaceId), isNull(ST.archivedAt)));
    const match = matchStatuses(parsed.status, rows);
    if (match.statusIds.length > 0) conditions.push(inArray(ST.id, match.statusIds));
    else if (match.category) conditions.push(eq(ST.category, match.category));
    else conditions.push(sql`false`);
  }
  if (parsed.priority) conditions.push(eq(I.priority, parsed.priority));
  if (parsed.category) conditions.push(eq(ST.category, parsed.category));
  if (parsed.type) {
    const byKey = await typesByKey(workspaceId);
    const found = byKey.get(parsed.type);
    conditions.push(found ? eq(I.typeId, found.id) : sql`false`);
  }
  if (parsed.assignee) {
    if (parsed.assignee.trim().toLowerCase() === "me") {
      conditions.push(eq(I.assigneeId, parsed.meUserId ?? ctx.userId));
    } else if (isUnassignedQuery(parsed.assignee)) {
      conditions.push(isNull(I.assigneeId));
    } else {
      // Tolerant resolution (A14a): full name, first/last token, or email.
      const people = await db
        .select({ id: U.id, name: U.name, email: U.email })
        .from(U)
        .innerJoin(M, eq(M.userId, U.id))
        .where(eq(M.workspaceId, workspaceId));
      const ids = matchAssigneeIds(parsed.assignee, people);
      conditions.push(ids.length > 0 ? inArray(I.assigneeId, ids) : sql`false`);
    }
  }
  for (const label of parsed.labels) {
    conditions.push(
      inArray(
        I.id,
        db
          .select({ id: IL.ticketId })
          .from(IL)
          .innerJoin(L, eq(IL.labelId, L.id))
          .innerJoin(P, eq(L.projectId, P.id))
          .where(and(eq(P.workspaceId, workspaceId), sql`lower(${L.name}) = lower(${label})`)),
      ),
    );
  }
  if (parsed.sprint) {
    if ((SPRINT_STATES as readonly string[]).includes(parsed.sprint)) {
      conditions.push(eq(S.state, parsed.sprint as (typeof SPRINT_STATES)[number]));
    } else {
      const sprints = await db
        .select({ id: S.id })
        .from(S)
        .innerJoin(P, eq(P.id, S.projectId))
        .where(and(eq(P.workspaceId, workspaceId), sql`lower(${S.name}) = lower(${parsed.sprint})`));
      conditions.push(
        sprints.length > 0
          ? inArray(
              I.sprintId,
              sprints.map((row) => row.id),
            )
          : sql`false`,
      );
    }
  }
  if (parsed.release) {
    const rows = await db
      .select({ id: PR.id })
      .from(PR)
      .innerJoin(P, eq(P.id, PR.projectId))
      .where(and(eq(P.workspaceId, workspaceId), sql`lower(${PR.name}) = lower(${parsed.release})`));
    conditions.push(
      rows.length > 0
        ? inArray(
            I.releaseId,
            rows.map((row) => row.id),
          )
        : sql`false`,
    );
  }
  if (parsed.component) {
    const rows = await db
      .select({ id: PC.id })
      .from(PC)
      .innerJoin(P, eq(P.id, PC.projectId))
      .where(and(eq(P.workspaceId, workspaceId), sql`lower(${PC.name}) = lower(${parsed.component})`));
    conditions.push(
      rows.length > 0
        ? inArray(
            I.componentId,
            rows.map((row) => row.id),
          )
        : sql`false`,
    );
  }
  if (parsed.parent) {
    const keyMatch = /^([A-Za-z][A-Za-z0-9]*)-(\d+)$/.exec(parsed.parent);
    if (keyMatch?.[1] && keyMatch[2]) {
      const parents = await db
        .select({ id: I.id })
        .from(I)
        .innerJoin(P, eq(P.id, I.projectId))
        .where(
          and(eq(P.workspaceId, workspaceId), eq(P.key, keyMatch[1].toUpperCase()), eq(I.number, Number(keyMatch[2])), isNull(I.deletedAt)),
        );
      conditions.push(parents[0] ? eq(I.parentId, parents[0].id) : sql`false`);
    } else {
      const parents = await db
        .select({ id: I.id })
        .from(I)
        .innerJoin(P, eq(P.id, I.projectId))
        .where(and(eq(P.workspaceId, workspaceId), ilike(I.title, likePattern(parsed.parent)), isNull(I.deletedAt)));
      conditions.push(
        parents.length > 0
          ? inArray(
              I.parentId,
              parents.map((row) => row.id),
            )
          : sql`false`,
      );
    }
  }
  if (parsed.due) {
    const today = now().toISOString().slice(0, 10);
    const plusDays = (days: number) => {
      const date = new Date(`${today}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + days);
      return date.toISOString().slice(0, 10);
    };
    if (parsed.due === "overdue") conditions.push(sql`${I.dueDate} < ${today}`, sql`${ST.category} <> 'done'`);
    else if (parsed.due === "none") conditions.push(isNull(I.dueDate));
    else if (parsed.due === "today") conditions.push(eq(I.dueDate, today));
    else if (parsed.due === "week") conditions.push(sql`${I.dueDate} >= ${today}`, sql`${I.dueDate} <= ${plusDays(7)}`);
    else conditions.push(eq(I.dueDate, parsed.due));
  }
  for (const field of parsed.fields) {
    const defs = await db
      .select({ id: PF.id, kind: PF.kind })
      .from(PF)
      .innerJoin(P, eq(P.id, PF.projectId))
      .where(and(eq(P.workspaceId, workspaceId), eq(PF.key, field.key)));
    const checks = defs.flatMap((def) => {
      const coerced = coerceFieldValue(def.kind, field.value);
      return coerced.ok
        ? [
            inArray(
              I.id,
              db
                .select({ id: IFV.ticketId })
                .from(IFV)
                .where(
                  and(
                    eq(IFV.fieldId, def.id),
                    typeof coerced.value === "string"
                      ? sql`lower(${IFV.value} #>> '{}') = lower(${coerced.value})`
                      : sql`${IFV.value} = ${JSON.stringify(coerced.value)}::jsonb`,
                  ),
                ),
            ),
          ]
        : [];
    });
    conditions.push(checks.length > 0 ? or(...checks) : sql`false`);
  }
  return conditions;
}
