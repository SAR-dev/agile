import { and, eq, gte, isNotNull, isNull, lte, ne } from "drizzle-orm";
import { db } from "@/db/index";
import { ticketDueAlerts } from "@/db/schema/notifications";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import { logger } from "@/lib/logger";
import { notifyUser } from "@/lib/notifications/bus";
import { type Ctx, can } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { formatTicketKey } from "@/lib/utils";
import { addDaysISO } from "./ical";

/**
 * Personal due-date alerts (D7): once a day, assignees of open tickets due
 * today or tomorrow get one `due_soon` notification per (user, ticket, due
 * date). The claim row in `ticket_due_alerts` is inserted first (the A11a
 * pattern), so reruns and concurrent scans cannot double-notify; changing
 * the due date legitimately refires. Runs inside the existing daily
 * automation-due job.
 */
export async function scanDueAlerts(today = new Date()): Promise<{ alerted: number }> {
  const todayISO = today.toISOString().slice(0, 10);
  const candidates = await db
    .select({
      id: I.id,
      workspaceId: P.workspaceId,
      projectId: I.projectId,
      projectKey: P.key,
      number: I.number,
      assigneeId: I.assigneeId,
      reporterId: I.reporterId,
      dueDate: I.dueDate,
    })
    .from(I)
    .innerJoin(P, eq(P.id, I.projectId))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .where(
      and(
        isNotNull(I.assigneeId),
        isNull(I.deletedAt),
        ne(ST.category, "done"),
        gte(I.dueDate, todayISO),
        lte(I.dueDate, addDaysISO(todayISO, 1)),
      ),
    );

  const contexts = new Map<string, Ctx>();
  let alerted = 0;
  for (const candidate of candidates) {
    if (!candidate.assigneeId || !candidate.dueDate) continue;
    try {
      const userId = candidate.assigneeId;
      let ctx = contexts.get(userId);
      if (!ctx) {
        ctx = await loadCtxForUser(userId);
        contexts.set(userId, ctx);
      }
      if (!can(ctx, "ticket:view", { workspaceId: candidate.workspaceId, projectId: candidate.projectId })) continue;

      const [claimed] = await db
        .insert(ticketDueAlerts)
        .values({ userId, ticketId: candidate.id, dueDate: candidate.dueDate })
        .onConflictDoNothing()
        .returning({ id: ticketDueAlerts.id });
      if (!claimed) continue;

      const actorId = candidate.reporterId && candidate.reporterId !== userId ? candidate.reporterId : userId;
      try {
        await notifyUser({
          userId,
          workspaceId: candidate.workspaceId,
          actorId,
          type: "due_soon",
          ticketId: candidate.id,
          payload: { dueDate: candidate.dueDate, ticketKey: formatTicketKey(candidate.projectKey, candidate.number) },
        });
      } catch (error) {
        // Release the claim so tomorrow's scan retries instead of the
        // alert being lost with the claim row kept.
        await db
          .delete(ticketDueAlerts)
          .where(
            and(
              eq(ticketDueAlerts.userId, userId),
              eq(ticketDueAlerts.ticketId, candidate.id),
              eq(ticketDueAlerts.dueDate, candidate.dueDate),
            ),
          )
          .catch(() => undefined);
        throw error;
      }
      alerted += 1;
    } catch (error) {
      logger.error({ err: error, ticketId: candidate.id }, "due-date alert failed for ticket");
    }
  }
  return { alerted };
}
