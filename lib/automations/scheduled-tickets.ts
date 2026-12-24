import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P, projectFields as PF } from "@/db/schema/projects";
import { ticketFieldValues as IFV } from "@/db/schema/tickets";
import type { Ctx } from "@/lib/permissions/can";
import { listTicketsPage } from "@/lib/tickets/read-model";
import type { TicketSummary } from "@/lib/tickets/types";
import { evaluableFromSummary } from "./engine";
import { matchesConditions } from "./evaluate";
import { type ConditionEntry, conditionLeaves } from "./tree";

/** Tickets one scheduled run acts on. */
export const SCHEDULE_TICKET_CAP = 100;

/** Custom field values by field key, for the given tickets. */
async function customValues(ticketIds: string[]): Promise<Map<string, Record<string, unknown>>> {
  const byTicket = new Map<string, Record<string, unknown>>();
  if (ticketIds.length === 0) return byTicket;
  const rows = await db
    .select({ ticketId: IFV.ticketId, key: PF.key, value: IFV.value })
    .from(IFV)
    .innerJoin(PF, eq(PF.id, IFV.fieldId))
    .where(inArray(IFV.ticketId, ticketIds));
  for (const row of rows) byTicket.set(row.ticketId, { ...byTicket.get(row.ticketId), [row.key]: row.value });
  return byTicket;
}

/**
 * The tickets a scheduled rule selects, as far as its actor can see them.
 * Least recently updated first, so tickets left over by the cap come up once the
 * ones acted on have changed. Triage items and archived projects are left out.
 */
export async function selectScheduledTickets(
  actorCtx: Ctx,
  workspaceId: string,
  projectId: string | null,
  conditions: ConditionEntry[],
): Promise<{ keys: string[]; leftOut: number }> {
  const [project] = projectId
    ? await db
        .select({ key: P.key })
        .from(P)
        .where(and(eq(P.id, projectId), eq(P.workspaceId, workspaceId)))
        .limit(1)
    : [];
  if (projectId && !project) return { keys: [], leftOut: 0 };
  const archived = await db
    .select({ key: P.key })
    .from(P)
    .where(and(eq(P.workspaceId, workspaceId), isNotNull(P.archivedAt)));
  const skip = new Set(archived.map((row) => row.key));
  const needsCustom = conditionLeaves(conditions).some((condition) => condition.field.startsWith("custom:"));

  const matched: TicketSummary[] = [];
  let cursor: string | undefined;
  do {
    const page = await listTicketsPage(actorCtx, workspaceId, project?.key, {
      limit: 100,
      sort: "created-asc",
      ...(cursor ? { cursor } : {}),
    });
    const custom = needsCustom ? await customValues(page.items.map((ticket) => ticket.id)) : new Map();
    for (const ticket of page.items) {
      if (skip.has(ticket.projectKey)) continue;
      const evaluable = { ...evaluableFromSummary(ticket), custom: custom.get(ticket.id) ?? {} };
      if (matchesConditions(evaluable, conditions)) matched.push(ticket);
    }
    cursor = page.nextCursor ?? undefined;
  } while (cursor);

  matched.sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)));
  return {
    keys: matched.slice(0, SCHEDULE_TICKET_CAP).map((ticket) => ticket.key),
    leftOut: Math.max(0, matched.length - SCHEDULE_TICKET_CAP),
  };
}
