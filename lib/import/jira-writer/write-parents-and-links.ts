import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { importRefs } from "@/db/schema/import";
import { issueLinks, issues } from "@/db/schema/issues";
import { sprintIssueHistory, sprints } from "@/db/schema/sprints";
import { statuses as ST } from "@/db/schema/workspaces";
import type { JiraSourceIssue } from "@/lib/import/jira-model";
import { refFor } from "./refs";
import type { ImportContext, ImportOutcome, WarnFn } from "./types";

export async function applyParentsSprintsAndLinks(
  context: ImportContext,
  outcome: ImportOutcome,
  ordered: JiraSourceIssue[],
  projectId: string,
  sourceKey: string,
  sprintById: Map<string, typeof sprints.$inferSelect>,
  projectIssues: JiraSourceIssue[],
  reporterId: string,
  warn: WarnFn,
): Promise<void> {
  // --- second pass: parents and sprints ---------------------------------------
  for (const source of ordered) {
    const issueId = await refFor(context.workspace.id, "jira", `issue:${source.key}`);
    if (!issueId) continue;
    const [existingParent] = await db.select({ parentId: issues.parentId }).from(issues).where(eq(issues.id, issueId)).limit(1);
    if (source.parentKey && !existingParent?.parentId) {
      const parentId = await refFor(context.workspace.id, "jira", `issue:${source.parentKey}`);
      if (!parentId) warn({ code: "parent.missing", message: `Parent ${source.parentKey} was not imported`, item: source.key });
      else {
        try {
          await db.update(issues).set({ parentId }).where(eq(issues.id, issueId));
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
        await db.update(issues).set({ sprintId }).where(eq(issues.id, issueId));
        const done = sprint.state === "completed";
        await db
          .insert(sprintIssueHistory)
          .values({
            sprintId,
            issueId,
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
      if (sprintId) await db.update(issues).set({ sprintId }).where(eq(issues.id, issueId));
    }
  }

  if (context.update) {
    // Source deletions are reported, never applied.
    const refs = await db
      .select({ externalId: importRefs.externalId })
      .from(importRefs)
      .innerJoin(issues, eq(issues.id, importRefs.entityId))
      .where(and(eq(importRefs.workspaceId, context.workspace.id), eq(importRefs.source, "jira"), eq(issues.projectId, projectId)));
    const sourceKeys = new Set(projectIssues.map((issue) => `issue:${issue.key}`));
    for (const ref of refs) {
      if (ref.externalId.startsWith("issue:") && !sourceKeys.has(ref.externalId)) {
        warn({
          code: "issue.missing-in-source",
          message: `${ref.externalId.slice(6)} is no longer in the source; not deleted`,
          item: ref.externalId.slice(6),
        });
      }
    }
  }

  // Decision D5: views show 50 issues and there is no pagination UI.
  const [active] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(issues)
    .innerJoin(ST, eq(ST.id, issues.statusId))
    .where(and(eq(issues.projectId, projectId), isNull(issues.deletedAt), ne(ST.category, "done")));
  if ((active?.n ?? 0) > 500) {
    warn({
      code: "project.large",
      message: `Project ${sourceKey} has ${active?.n} active issues; views are limited to 50 without pagination. Split the project or archive old work (decision D5).`,
    });
  }

  for (const source of ordered) {
    const issueId = await refFor(context.workspace.id, "jira", `issue:${source.key}`);
    if (!issueId) continue;
    for (const link of source.links ?? []) {
      const targetId = await refFor(context.workspace.id, "jira", `issue:${link.targetKey}`);
      if (!targetId) {
        warn({ code: "link.missing", message: `Linked issue ${link.targetKey} was not imported`, item: source.key });
        continue;
      }
      const [from, to] = link.reverse ? [targetId, issueId] : [issueId, targetId];
      try {
        if (link.type === "relates") {
          const [first, second] = [from, to].sort();
          await db
            .insert(issueLinks)
            .values({ sourceIssueId: first, targetIssueId: second, type: "relates", createdBy: reporterId })
            .onConflictDoNothing();
        } else {
          await db
            .insert(issueLinks)
            .values({ sourceIssueId: from, targetIssueId: to, type: link.type, createdBy: reporterId })
            .onConflictDoNothing();
        }
        outcome.counts.links = (outcome.counts.links ?? 0) + 1;
      } catch (error) {
        warn({ code: "link.failed", message: (error as Error).message.slice(0, 120), item: source.key });
      }
    }
  }
}
