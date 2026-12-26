import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { importRefs } from "@/db/schema/import";
import { sprints, sprintTicketHistory } from "@/db/schema/sprints";
import { ticketLinks, tickets } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import type { JiraSourceTicket } from "@/lib/import/jira-model";
import { refFor } from "./refs";
import type { ImportContext, ImportOutcome, WarnFn } from "./types";

export async function applyParentsSprintsAndLinks(
  context: ImportContext,
  outcome: ImportOutcome,
  ordered: JiraSourceTicket[],
  projectId: string,
  sourceKey: string,
  sprintById: Map<string, typeof sprints.$inferSelect>,
  projectTickets: JiraSourceTicket[],
  reporterId: string,
  warn: WarnFn,
): Promise<void> {
  // --- second pass: parents and sprints ---------------------------------------
  for (const source of ordered) {
    const ticketId = await refFor(context.workspace.id, "jira", `ticket:${source.key}`);
    if (!ticketId) continue;
    const [existingParent] = await db.select({ parentId: tickets.parentId }).from(tickets).where(eq(tickets.id, ticketId)).limit(1);
    if (source.parentKey && !existingParent?.parentId) {
      const parentId = await refFor(context.workspace.id, "jira", `ticket:${source.parentKey}`);
      if (!parentId) warn({ code: "parent.missing", message: `Parent ${source.parentKey} was not imported`, item: source.key });
      else {
        try {
          await db.update(tickets).set({ parentId }).where(eq(tickets.id, ticketId));
        } catch {
          warn({
            code: "parent.invalid",
            message: `Parent ${source.parentKey} is not a valid parent; imported top-level`,
            item: source.key,
          });
        }
      }
    }
    if (source.sprintExternalId) {
      const sprintId = await refFor(context.workspace.id, "jira", `sprint:${sourceKey}:${source.sprintExternalId}`);
      const sprint = sprintId ? sprintById.get(sprintId) : undefined;
      if (sprintId && sprint) {
        await db.update(tickets).set({ sprintId }).where(eq(tickets.id, ticketId));
        const done = sprint.state === "completed";
        await db
          .insert(sprintTicketHistory)
          .values({
            sprintId,
            ticketId,
            addedAt: sprint.startedAt ?? new Date(source.created ?? Date.now()),
            removedAt: done ? (sprint.completedAt ?? sprint.updatedAt) : null,
            outcome: done ? "incomplete_to_backlog" : null,
            estimateAtAdd: source.storyPoints === null ? null : source.storyPoints.toFixed(1),
          })
          .onConflictDoNothing();
        outcome.counts.sprintHistory = (outcome.counts.sprintHistory ?? 0) + 1;
      }
    } else if (source.sprintName) {
      let sprintId = await refFor(context.workspace.id, "jira", `sprint:${sourceKey}:${source.sprintName}`);
      if (!sprintId) {
        const [sprint] = await db
          .insert(sprints)
          .values({ projectId, name: source.sprintName, state: "planned" })
          .returning({ id: sprints.id });
        sprintId = sprint?.id ?? null;
        if (sprintId) {
          await db
            .insert(importRefs)
            .values({
              workspaceId: context.workspace.id,
              source: "jira",
              externalId: `sprint:${sourceKey}:${source.sprintName}`,
              entityType: "sprint",
              entityId: sprintId,
            })
            .onConflictDoNothing();
          outcome.counts.sprints = (outcome.counts.sprints ?? 0) + 1;
        }
      }
      if (sprintId) await db.update(tickets).set({ sprintId }).where(eq(tickets.id, ticketId));
    }
  }

  if (context.update) {
    // Source deletions are reported, never applied.
    const refs = await db
      .select({ externalId: importRefs.externalId })
      .from(importRefs)
      .innerJoin(tickets, eq(tickets.id, importRefs.entityId))
      .where(and(eq(importRefs.workspaceId, context.workspace.id), eq(importRefs.source, "jira"), eq(tickets.projectId, projectId)));
    const sourceKeys = new Set(projectTickets.map((ticket) => `ticket:${ticket.key}`));
    for (const ref of refs) {
      if (ref.externalId.startsWith("ticket:") && !sourceKeys.has(ref.externalId)) {
        warn({
          code: "ticket.missing-in-source",
          message: `${ref.externalId.slice(6)} is no longer in the source; not deleted`,
          item: ref.externalId.slice(6),
        });
      }
    }
  }

  // Decision D5: views show 50 tickets and there is no pagination UI.
  const [active] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(tickets)
    .innerJoin(ST, eq(ST.id, tickets.statusId))
    .where(and(eq(tickets.projectId, projectId), isNull(tickets.deletedAt), ne(ST.category, "done")));
  if ((active?.n ?? 0) > 500) {
    warn({
      code: "project.large",
      message: `Project ${sourceKey} has ${active?.n} active tickets; views are limited to 50 without pagination. Split the project or archive old work (decision D5).`,
    });
  }

  for (const source of ordered) {
    const ticketId = await refFor(context.workspace.id, "jira", `ticket:${source.key}`);
    if (!ticketId) continue;
    for (const link of source.links ?? []) {
      const targetId = await refFor(context.workspace.id, "jira", `ticket:${link.targetKey}`);
      if (!targetId) {
        warn({ code: "link.missing", message: `Linked ticket ${link.targetKey} was not imported`, item: source.key });
        continue;
      }
      const [from, to] = link.reverse ? [targetId, ticketId] : [ticketId, targetId];
      try {
        if (link.type === "relates") {
          const [first, second] = [from, to].sort();
          await db
            .insert(ticketLinks)
            .values({ sourceTicketId: first, targetTicketId: second, type: "relates", createdBy: reporterId })
            .onConflictDoNothing();
        } else {
          await db
            .insert(ticketLinks)
            .values({ sourceTicketId: from, targetTicketId: to, type: link.type, createdBy: reporterId })
            .onConflictDoNothing();
        }
        outcome.counts.links = (outcome.counts.links ?? 0) + 1;
      } catch (error) {
        warn({ code: "link.failed", message: (error as Error).message.slice(0, 120), item: source.key });
      }
    }
  }
}
