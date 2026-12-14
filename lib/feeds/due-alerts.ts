import { and, eq, gte, isNotNull, isNull, lte, ne } from "drizzle-orm";
import { db } from "@/db/index";
import { issues as I } from "@/db/schema/issues";
import { issueDueAlerts } from "@/db/schema/notifications";
import { projects as P } from "@/db/schema/projects";
import { statuses as ST } from "@/db/schema/workspaces";
import { logger } from "@/lib/logger";
import { notifyUser } from "@/lib/notifications/bus";
import { type Ctx, can } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { formatIssueKey } from "@/lib/utils";
import { addDaysISO } from "./ical";

/**
 * Personal due-date alerts (D7): once a day, assignees of open issues due
 * today or tomorrow get one `due_soon` notification per (user, issue, due
 * date). The claim row in `issue_due_alerts` is inserted first (the A11a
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
      if (!can(ctx, "issue:view", { workspaceId: candidate.workspaceId, projectId: candidate.projectId })) continue;

      const [claimed] = await db
        .insert(issueDueAlerts)
        .values({ userId, issueId: candidate.id, dueDate: candidate.dueDate })
        .onConflictDoNothing()
        .returning({ id: issueDueAlerts.id });
      if (!claimed) continue;

      const actorId = candidate.reporterId && candidate.reporterId !== userId ? candidate.reporterId : userId;
      try {
        await notifyUser({
          userId,
          workspaceId: candidate.workspaceId,
          actorId,
          type: "due_soon",
          issueId: candidate.id,
          payload: { dueDate: candidate.dueDate, issueKey: formatIssueKey(candidate.projectKey, candidate.number) },
        });
      } catch (error) {
        // Release the claim so tomorrow's scan retries instead of the
        // alert being lost with the claim row kept.
        await db
          .delete(issueDueAlerts)
          .where(
            and(eq(issueDueAlerts.userId, userId), eq(issueDueAlerts.issueId, candidate.id), eq(issueDueAlerts.dueDate, candidate.dueDate)),
          )
          .catch(() => undefined);
        throw error;
      }
      alerted += 1;
    } catch (error) {
      logger.error({ err: error, issueId: candidate.id }, "due-date alert failed for issue");
    }
  }
  return { alerted };
}
