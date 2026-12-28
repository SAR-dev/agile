/**
 * Write stage for a Jira CSV import.
 *
 * Each ticket is imported in its own transaction and recorded in import_refs,
 * so re-running skips what already exists and one bad row does not poison the
 * run. Historical authors/timestamps are kept with direct inserts; the service
 * layer always stamps the caller and `now()`. The per-project phases live in
 * `./jira-writer/`; this file orchestrates them in order.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { tickets, ticketWatchers } from "@/db/schema/tickets";
import type { JiraReadResult, JiraSourceTicket } from "@/lib/import/jira-model";
import { PRIORITY, richText, STATUS, TYPE } from "@/lib/import/jira-writer/mapping";
import { refFor } from "@/lib/import/jira-writer/refs";
import { resolveAssignee, resolveAuthor } from "@/lib/import/jira-writer/resolve-author";
import type { ImportContext, ImportOutcome } from "@/lib/import/jira-writer/types";
import { importComments } from "@/lib/import/jira-writer/write-comments";
import { applyParentsSprintsAndLinks } from "@/lib/import/jira-writer/write-parents-and-links";
import { resolveProject } from "@/lib/import/jira-writer/write-project";
import { writeSourceSprints } from "@/lib/import/jira-writer/write-sprints";
import { writeTicket } from "@/lib/import/jira-writer/write-ticket";
import type { ImportWarning } from "@/lib/import/types";
import { defaultStatus, ensureDefaultStatuses, resolveStatus } from "@/lib/workspaces/statuses";

export { verifyJiraImport } from "@/lib/import/jira-writer/verify";
export type { ImportContext, ImportOutcome };

export async function importJiraTickets(context: ImportContext, csv: JiraReadResult): Promise<ImportOutcome> {
  const outcome: ImportOutcome = {
    created: 0,
    skipped: 0,
    failed: 0,
    warnings: [...csv.warnings],
    counts: { tickets: 0, comments: 0, labels: 0, links: 0, sprints: 0 },
  };
  const reporterId = context.ctx.userId;
  const warn = (warning: ImportWarning) => outcome.warnings.push(warning);

  const byProject = new Map<string, JiraSourceTicket[]>();
  for (const ticket of csv.tickets) {
    const list = byProject.get(ticket.projectKey) ?? [];
    list.push(ticket);
    byProject.set(ticket.projectKey, list);
  }

  for (const [sourceKey, projectTickets] of byProject) {
    const projectId = await resolveProject(context, sourceKey, projectTickets, outcome, warn);
    if (!projectId) continue;

    const sprintById = await writeSourceSprints(context, csv.sprints ?? [], sourceKey, projectId, outcome, warn);

    // Sub-tasks need their parent at insert time (a DB check), so they go last.
    const isSubtask = (ticket: JiraSourceTicket) => (TYPE[ticket.typeName.toLowerCase()] ?? "task") === "subtask";
    const ordered = [...projectTickets].sort(
      (a, b) => Number(isSubtask(a)) - Number(isSubtask(b)) || (a.created ?? "").localeCompare(b.created ?? "") || a.number - b.number,
    );
    const authorOptions = { createUsers: context.createUsers ?? false, workspaceId: context.workspace.id };
    for (const source of ordered) {
      const description = source.descriptionJson
        ? { json: source.descriptionJson, text: source.descriptionText ?? "" }
        : source.description
          ? richText(source.description)
          : null;
      // No reporter: the operator stands in. An empty name derives no email,
      // so resolveAuthor falls back without minting a placeholder.
      const ticketReporterId = source.reporter
        ? await resolveAuthor(source.reporter.email, source.reporter.displayName ?? "", reporterId, authorOptions)
        : reporterId;
      const assigneeId = source.assignee
        ? await resolveAssignee(source.assignee.email, source.assignee.displayName ?? "", authorOptions)
        : null;
      if (source.assignee && !assigneeId) {
        warn({ code: "assignee.unresolved", message: "Assignee has no matching workspace member", item: source.key });
      }
      // --- ticket -----------------------------------------------------------------
      const existingTicketId = await refFor(context.workspace.id, "jira", `ticket:${source.key}`);
      if (existingTicketId) {
        if (!context.update) {
          outcome.skipped += 1;
          continue;
        }
        // --update re-applies the source fields; history rows stay as they are.
        await ensureDefaultStatuses(context.workspace.id);
        const statusRow =
          (await resolveStatus(context.workspace.id, STATUS[source.statusName.toLowerCase()] ?? "todo")) ??
          (await defaultStatus(context.workspace.id));
        await db
          .update(tickets)
          .set({
            title: source.summary.slice(0, 255),
            statusId: statusRow.id,
            priority: PRIORITY[source.priorityName.toLowerCase()] ?? "medium",
            descriptionJson: description?.json as Record<string, unknown> | null,
            descriptionText: description?.text ?? null,
            estimate: source.storyPoints === null ? null : source.storyPoints.toFixed(1),
            reporterId: ticketReporterId,
            // A named but unresolved assignee leaves the current one in place.
            ...(source.assignee && !assigneeId ? {} : { assigneeId }),
          })
          .where(eq(tickets.id, existingTicketId));
        if (assigneeId) {
          await db
            .insert(ticketWatchers)
            .values({ ticketId: existingTicketId, userId: assigneeId, reason: "assignee" })
            .onConflictDoNothing();
        }
        await importComments(context, outcome, source, existingTicketId, ticketReporterId);
        outcome.counts.updated = (outcome.counts.updated ?? 0) + 1;
        continue;
      }

      try {
        await writeTicket(context, outcome, source, projectId, reporterId, ticketReporterId, assigneeId, description, warn);

        await importComments(
          context,
          outcome,
          source,
          (await refFor(context.workspace.id, "jira", `ticket:${source.key}`)) ?? "",
          ticketReporterId,
        );
        outcome.created += 1;
      } catch (error) {
        outcome.failed += 1;
        warn({ code: "ticket.failed", message: (error as Error).message.slice(0, 200), item: source.key });
      }
    }

    await applyParentsSprintsAndLinks(context, outcome, ordered, projectId, sourceKey, sprintById, projectTickets, reporterId, warn);
  }

  return outcome;
}
