/**
 * Write stage for a Jira CSV import.
 *
 * Each issue is imported in its own transaction and recorded in import_refs,
 * so re-running skips what already exists and one bad row does not poison the
 * run. Historical authors/timestamps are kept with direct inserts; the service
 * layer always stamps the caller and `now()`.
 */
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { db } from "@/db/index";
import { attachments as attachmentTable } from "@/db/schema/attachments";
import { comments } from "@/db/schema/comments";
import { users } from "@/db/schema/identity";
import { importRefs } from "@/db/schema/import";
import { issueEvents, issueLabels, issueLinks, issues, issueWatchers } from "@/db/schema/issues";
import { labels, projects } from "@/db/schema/projects";
import { sprintIssueHistory, sprints } from "@/db/schema/sprints";
import { memberships } from "@/db/schema/workspaces";
import { EXTENSION_MIME, SNIFFED_BLOCKED_EXTENSIONS } from "@/lib/attachments/limits";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import { wikiMarkupToHtml } from "@/lib/import/convert/wiki-markup";
import type { JiraReadResult, JiraSourceIssue } from "@/lib/import/jira-model";
import type { ImportWarning } from "@/lib/import/types";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { putObject } from "@/lib/storage/s3";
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
  /** Create deactivated placeholder users for unknown authors (decision D2). */
  createUsers?: boolean;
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

/**
 * Existing account for an email; with --create-users, a deactivated
 * placeholder account with a membership (decision D2); otherwise the operator.
 */
async function resolveAuthor(
  email: string | undefined,
  displayName: string,
  fallbackId: string,
  options: { createUsers: boolean; workspaceId: string },
): Promise<string> {
  const normalised = email?.trim().toLowerCase();
  if (!normalised) return fallbackId;
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, normalised)).limit(1);
  if (user) return user.id;
  if (!options.createUsers) return fallbackId;

  const [created] = await db
    .insert(users)
    .values({ email: normalised, name: displayName.slice(0, 80) || "Imported user", deactivatedAt: now() })
    .onConflictDoNothing()
    .returning({ id: users.id });
  const id = created?.id ?? (await db.select({ id: users.id }).from(users).where(eq(users.email, normalised)).limit(1))[0]?.id;
  if (!id) return fallbackId;
  await db
    .insert(memberships)
    .values({ workspaceId: options.workspaceId, userId: id, role: "member", joinedAt: now() })
    .onConflictDoNothing();
  return id;
}

/** New comments only: per-comment refs keep --update incremental. */
async function importComments(
  context: ImportContext,
  outcome: ImportOutcome,
  source: JiraSourceIssue,
  issueId: string,
  operatorId: string,
): Promise<void> {
  const authorOptions = { createUsers: context.createUsers ?? false, workspaceId: context.workspace.id };
  const rows = source.commentDetails?.length
    ? source.commentDetails.map((comment) => ({
        externalId: comment.externalId,
        bodyJson: comment.bodyJson,
        bodyText: comment.bodyText,
        authorEmail: comment.author?.email,
        authorName: comment.author?.displayName,
        createdAt: comment.createdAt ? new Date(comment.createdAt) : now(),
      }))
    : source.comments.map((body) => {
        const rich = richText(body);
        return {
          externalId: undefined,
          bodyJson: rich.json as Record<string, unknown>,
          bodyText: rich.text || body,
          authorEmail: undefined,
          authorName: undefined,
          createdAt: source.updated ? new Date(source.updated) : now(),
        };
      });
  for (const comment of rows) {
    const commentRef = comment.externalId ? `comment:${source.key}:${comment.externalId}` : null;
    if (commentRef && (await refFor(context.workspace.id, "jira", commentRef))) continue;
    const authorId = await resolveAuthor(comment.authorEmail, comment.authorName ?? "Unknown", operatorId, authorOptions);
    const [row] = await db
      .insert(comments)
      .values({ issueId, authorId, bodyJson: comment.bodyJson, bodyText: comment.bodyText, createdAt: comment.createdAt })
      .returning({ id: comments.id });
    if (commentRef && row) {
      await db
        .insert(importRefs)
        .values({ workspaceId: context.workspace.id, source: "jira", externalId: commentRef, entityType: "comment", entityId: row.id })
        .onConflictDoNothing();
    }
    outcome.counts.comments = (outcome.counts.comments ?? 0) + 1;
  }
}

async function refFor(workspaceId: string, source: string, externalId: string): Promise<string | null> {
  const [row] = await db
    .select({ entityId: importRefs.entityId })
    .from(importRefs)
    .where(and(eq(importRefs.workspaceId, workspaceId), eq(importRefs.source, source), eq(importRefs.externalId, externalId)))
    .limit(1);
  return row?.entityId ?? null;
}

export async function importJiraIssues(context: ImportContext, csv: JiraReadResult): Promise<ImportOutcome> {
  const outcome: ImportOutcome = {
    created: 0,
    skipped: 0,
    failed: 0,
    warnings: [...csv.warnings],
    counts: { issues: 0, comments: 0, labels: 0, links: 0, sprints: 0 },
  };
  const reporterId = context.ctx.userId;
  const warn = (warning: ImportWarning) => outcome.warnings.push(warning);

  const byProject = new Map<string, JiraSourceIssue[]>();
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

    // --- sprints from the source (Agile API) ------------------------------------
    const sprintById = new Map<string, typeof sprints.$inferSelect>();
    let activeSeen = false;
    for (const source of csv.sprints ?? []) {
      const externalId = `sprint:${sourceKey}:${source.externalId}`;
      let sprintId = await refFor(context.workspace.id, "jira", externalId);
      if (!sprintId) {
        let state: "planned" | "active" | "completed" =
          source.state === "closed" ? "completed" : source.state === "active" ? "active" : "planned";
        if (state === "active" && activeSeen) {
          state = "planned";
          warn({
            code: "sprint.multiple-active",
            message: `"${source.name}" is a second active sprint; imported as planned`,
            item: source.name,
          });
        }
        if (state === "active") activeSeen = true;
        const [sprint] = await db
          .insert(sprints)
          .values({
            projectId,
            name: source.name,
            goal: source.goal ?? null,
            startDate: source.startDate ? source.startDate.slice(0, 10) : null,
            endDate: source.endDate ? source.endDate.slice(0, 10) : null,
            state,
            startedAt: source.startDate ? new Date(source.startDate) : null,
            completedAt: source.completeDate ? new Date(source.completeDate) : null,
          })
          .returning();
        if (sprint) {
          sprintId = sprint.id;
          await db
            .insert(importRefs)
            .values({ workspaceId: context.workspace.id, source: "jira", externalId, entityType: "sprint", entityId: sprintId })
            .onConflictDoNothing();
          outcome.counts.sprints = (outcome.counts.sprints ?? 0) + 1;
        }
      }
      if (sprintId) {
        const [row] = await db.select().from(sprints).where(eq(sprints.id, sprintId)).limit(1);
        if (row) sprintById.set(sprintId, row);
      }
    }

    // Sub-tasks need their parent at insert time (a DB check), so they go last.
    const isSubtask = (issue: JiraSourceIssue) => (TYPE[issue.typeName.toLowerCase()] ?? "task") === "subtask";
    const ordered = [...projectIssues].sort(
      (a, b) => Number(isSubtask(a)) - Number(isSubtask(b)) || (a.created ?? "").localeCompare(b.created ?? "") || a.number - b.number,
    );
    const authorOptions = { createUsers: context.createUsers ?? false, workspaceId: context.workspace.id };
    for (const source of ordered) {
      const description = source.descriptionJson
        ? { json: source.descriptionJson, text: source.descriptionText ?? "" }
        : source.description
          ? richText(source.description)
          : null;
      const issueReporterId = await resolveAuthor(
        source.reporter?.email,
        source.reporter?.displayName ?? "Unknown",
        reporterId,
        authorOptions,
      );
      // --- issue -----------------------------------------------------------------
      const existingIssueId = await refFor(context.workspace.id, "jira", `issue:${source.key}`);
      if (existingIssueId) {
        if (!context.update) {
          outcome.skipped += 1;
          continue;
        }
        // --update re-applies the source fields; history rows stay as they are.
        await db
          .update(issues)
          .set({
            title: source.summary.slice(0, 255),
            status: STATUS[source.statusName.toLowerCase()] ?? "todo",
            priority: PRIORITY[source.priorityName.toLowerCase()] ?? "medium",
            descriptionJson: description?.json as Record<string, unknown> | null,
            descriptionText: description?.text ?? null,
            estimate: source.storyPoints === null ? null : source.storyPoints.toFixed(1),
            reporterId: issueReporterId,
          })
          .where(eq(issues.id, existingIssueId));
        await importComments(context, outcome, source, existingIssueId, issueReporterId);
        outcome.counts.updated = (outcome.counts.updated ?? 0) + 1;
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
              reporterId: issueReporterId,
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
          const status = STATUS[source.statusName.toLowerCase()] ?? "todo";
          if (status !== "todo") {
            // Burndown reads status events, so keep the source timestamp.
            await tx.insert(issueEvents).values({
              issueId,
              actorId: reporterId,
              type: "status_changed",
              payload: { from: "todo", to: status, source: "jira" },
              createdAt: source.updated ? new Date(source.updated) : now(),
            });
          }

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

          for (const attachment of source.attachments ?? []) {
            try {
              const sniffed = await fileTypeFromBuffer(attachment.bytes);
              if (sniffed && SNIFFED_BLOCKED_EXTENSIONS.has(sniffed.ext)) {
                warn({ code: "attachment.blocked", message: `${attachment.filename} is an executable file`, item: source.key });
                continue;
              }
              const id = randomUUID();
              const storageKey = `${context.workspace.id}/${issueId}/${id}-${attachment.filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120)}`;
              const mime =
                sniffed?.mime ?? EXTENSION_MIME[attachment.filename.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
              await putObject(storageKey, attachment.bytes, mime);
              await tx.insert(attachmentTable).values({
                id,
                workspaceId: context.workspace.id,
                uploaderId: reporterId,
                issueId,
                filename: attachment.filename,
                mimeType: mime,
                sizeBytes: attachment.bytes.length,
                storageKey,
                status: "ready",
              });
              outcome.counts.attachments = (outcome.counts.attachments ?? 0) + 1;
            } catch (error) {
              warn({ code: "attachment.failed", message: (error as Error).message.slice(0, 120), item: source.key });
            }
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
        await importComments(
          context,
          outcome,
          source,
          (await refFor(context.workspace.id, "jira", `issue:${source.key}`)) ?? "",
          issueReporterId,
        );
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
      .where(and(eq(issues.projectId, projectId), isNull(issues.deletedAt), ne(issues.status, "done")));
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
