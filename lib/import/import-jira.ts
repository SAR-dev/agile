/**
 * Write stage for a Jira CSV import.
 *
 * Each issue is imported in its own transaction and recorded in import_refs,
 * so re-running skips what already exists and one bad row does not poison the
 * run. Historical authors/timestamps are kept with direct inserts; the service
 * layer always stamps the caller and `now()`.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { importRefs } from "@/db/schema/import";
import { issueEvents, issueLabels, issues, issueWatchers } from "@/db/schema/issues";
import { labels, projects } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import { wikiMarkupToHtml } from "@/lib/import/convert/wiki-markup";
import type { CsvIssue, CsvReadResult } from "@/lib/import/sources/jira-csv";
import type { ImportWarning } from "@/lib/import/types";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";

type IssueStatus = "todo" | "in_progress" | "done";
type IssuePriority = "highest" | "high" | "medium" | "low" | "lowest";
type IssueType = "epic" | "story" | "task" | "bug" | "subtask";

const STATUS: Record<string, IssueStatus> = {
  "to do": "todo",
  open: "todo",
  backlog: "todo",
  "in progress": "in_progress",
  "in review": "in_progress",
  done: "done",
  closed: "done",
  resolved: "done",
};
const PRIORITY: Record<string, IssuePriority> = {
  highest: "highest",
  blocker: "highest",
  critical: "highest",
  high: "high",
  major: "high",
  medium: "medium",
  normal: "medium",
  low: "low",
  minor: "low",
  lowest: "lowest",
  trivial: "lowest",
};
const TYPE: Record<string, IssueType> = {
  epic: "epic",
  story: "story",
  bug: "bug",
  task: "task",
  improvement: "task",
  "sub-task": "subtask",
  subtask: "subtask",
};

export type ImportContext = {
  /** The operator running the import (an owner of the workspace). */
  ctx: Ctx;
  workspace: { id: string; slug: string; name: string };
  update: boolean;
  fallbackUserEmail?: string;
};

export type ImportOutcome = {
  created: number;
  skipped: number;
  failed: number;
  warnings: ImportWarning[];
  counts: Record<string, number>;
};

function richText(source: string): { json: unknown; text: string } {
  const { html } = wikiMarkupToHtml(source);
  const { json } = htmlToTiptap(html);
  const text = json.content
    .map((block) => (block.content ?? []).map((node) => node.text ?? "").join(""))
    .join(" ")
    .trim();
  return { json, text };
}

async function refFor(workspaceId: string, source: string, externalId: string): Promise<string | null> {
  const [row] = await db
    .select({ entityId: importRefs.entityId })
    .from(importRefs)
    .where(and(eq(importRefs.workspaceId, workspaceId), eq(importRefs.source, source), eq(importRefs.externalId, externalId)))
    .limit(1);
  return row?.entityId ?? null;
}

export async function importJiraCsv(context: ImportContext, csv: CsvReadResult): Promise<ImportOutcome> {
  const outcome: ImportOutcome = {
    created: 0,
    skipped: 0,
    failed: 0,
    warnings: [...csv.warnings],
    counts: { issues: 0, comments: 0, labels: 0, links: 0, sprints: 0 },
  };
  const reporterId = context.ctx.userId;
  const warn = (warning: ImportWarning) => outcome.warnings.push(warning);

  const byProject = new Map<string, CsvIssue[]>();
  for (const issue of csv.issues) {
    const list = byProject.get(issue.projectKey) ?? [];
    list.push(issue);
    byProject.set(issue.projectKey, list);
  }

  for (const [sourceKey, projectIssues] of byProject) {
    // --- project -----------------------------------------------------------------
    let projectId = await refFor(context.workspace.id, "jira", `project:${sourceKey}`);
    if (!projectId) {
      const [existing] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.workspaceId, context.workspace.id), eq(projects.key, sourceKey)))
        .limit(1);
      projectId = existing?.id ?? null;
      if (!projectId) {
        const [created] = await db
          .insert(projects)
          .values({ workspaceId: context.workspace.id, key: sourceKey, name: `${sourceKey} (imported from Jira)` })
          .returning({ id: projects.id });
        projectId = created?.id ?? null;
      }
      if (projectId) {
        await db
          .insert(importRefs)
          .values({
            workspaceId: context.workspace.id,
            source: "jira",
            externalId: `project:${sourceKey}`,
            entityType: "project",
            entityId: projectId,
          })
          .onConflictDoNothing();
      }
    }
    if (!projectId) {
      outcome.failed += projectIssues.length;
      warn({ code: "project.failed", message: `Could not resolve project ${sourceKey}` });
      continue;
    }

    // Sub-tasks need their parent at insert time (a DB check), so they go last.
    const isSubtask = (issue: CsvIssue) => (TYPE[issue.typeName.toLowerCase()] ?? "task") === "subtask";
    const ordered = [...projectIssues].sort(
      (a, b) => Number(isSubtask(a)) - Number(isSubtask(b)) || (a.created ?? "").localeCompare(b.created ?? "") || a.number - b.number,
    );
    for (const source of ordered) {
      // --- issue -----------------------------------------------------------------
      if (await refFor(context.workspace.id, "jira", `issue:${source.key}`)) {
        outcome.skipped += 1;
        continue;
      }
      try {
        await db.transaction(async (tx) => {
          const [project] = await tx
            .select({ nextIssueNumber: projects.nextIssueNumber })
            .from(projects)
            .where(eq(projects.id, projectId))
            .for("update");
          const [last] = await tx
            .select({ rank: issues.rank })
            .from(issues)
            .where(eq(issues.projectId, projectId))
            .orderBy(desc(issues.rank))
            .limit(1);
          const rank = rankBetween(last?.rank ?? null, null);
          const allocated = project?.nextIssueNumber ?? 1;
          await tx
            .update(projects)
            .set({ nextIssueNumber: allocated + 1 })
            .where(eq(projects.id, projectId));

          const description = source.description ? richText(source.description) : null;
          let type = TYPE[source.typeName.toLowerCase()] ?? "task";
          let parentId: string | null = null;
          if (type === "subtask") {
            parentId = source.parentKey ? await refFor(context.workspace.id, "jira", `issue:${source.parentKey}`) : null;
            const [parent] = parentId ? await tx.select({ type: issues.type }).from(issues).where(eq(issues.id, parentId)).limit(1) : [];
            if (!parent || !["story", "task", "bug"].includes(parent.type)) {
              warn({
                code: "parent.invalid",
                message: `Sub-task parent ${source.parentKey ?? "?"} is invalid; imported as a task`,
                item: source.key,
              });
              type = "task";
              parentId = null;
            }
          }
          const [created] = await tx
            .insert(issues)
            .values({
              projectId,
              number: allocated,
              type,
              parentId,
              title: source.summary.slice(0, 255),
              descriptionJson: description?.json as Record<string, unknown> | null,
              descriptionText: description?.text ?? null,
              status: STATUS[source.statusName.toLowerCase()] ?? "todo",
              priority: PRIORITY[source.priorityName.toLowerCase()] ?? "medium",
              assigneeId: null,
              reporterId,
              estimate: source.storyPoints === null ? null : source.storyPoints.toFixed(1),
              rank,
              createdAt: source.created ? new Date(source.created) : now(),
              updatedAt: source.updated ? new Date(source.updated) : source.created ? new Date(source.created) : now(),
            })
            .returning({ id: issues.id });
          const issueId = created?.id;
          if (!issueId) throw new Error("issue insert returned no row");
          outcome.counts.issues = (outcome.counts.issues ?? 0) + 1;

          await tx.insert(issueWatchers).values({ issueId, userId: reporterId }).onConflictDoNothing();
          await tx
            .insert(issueEvents)
            .values({ issueId, actorId: reporterId, type: "created", payload: { source: "jira", key: source.key } });

          for (const labelName of [...new Set(source.labels)]) {
            let [label] = await tx
              .select({ id: labels.id })
              .from(labels)
              .where(and(eq(labels.projectId, projectId), eq(labels.name, labelName)))
              .limit(1);
            if (!label) {
              [label] = await tx.insert(labels).values({ projectId, name: labelName, color: "#6B6157" }).returning({ id: labels.id });
              outcome.counts.labels = (outcome.counts.labels ?? 0) + 1;
            }
            if (label) await tx.insert(issueLabels).values({ issueId, labelId: label.id }).onConflictDoNothing();
          }

          for (const body of source.comments) {
            const rich = richText(body);
            await tx.insert(comments).values({
              issueId,
              authorId: reporterId,
              bodyJson: rich.json as Record<string, unknown>,
              bodyText: rich.text || body,
              createdAt: source.updated ? new Date(source.updated) : now(),
            });
            outcome.counts.comments = (outcome.counts.comments ?? 0) + 1;
          }

          await tx
            .insert(importRefs)
            .values({
              workspaceId: context.workspace.id,
              source: "jira",
              externalId: `issue:${source.key}`,
              entityType: "issue",
              entityId: issueId,
            })
            .onConflictDoNothing();
        });
        outcome.created += 1;
      } catch (error) {
        outcome.failed += 1;
        warn({ code: "issue.failed", message: (error as Error).message.slice(0, 200), item: source.key });
      }
    }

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
      if (source.sprintName) {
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
  }

  return outcome;
}

/** Cheap reconciliation for --verify: what the database holds for an imported project. */
export async function verifyJiraImport(workspaceId: string, projectKey: string): Promise<{ issues: number; comments: number }> {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, projectKey)))
    .limit(1);
  if (!project) return { issues: 0, comments: 0 };
  const [issueCount] = await db.select({ n: sql<number>`count(*)::int` }).from(issues).where(eq(issues.projectId, project.id));
  const [commentCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(comments)
    .innerJoin(issues, eq(issues.id, comments.issueId))
    .where(eq(issues.projectId, project.id));
  return { issues: issueCount?.n ?? 0, comments: commentCount?.n ?? 0 };
}
