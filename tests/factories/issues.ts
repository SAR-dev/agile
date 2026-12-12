import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { issueChecklistItems, issueEvents, issueLabels, issueLinks, issues, issueWatchers } from "@/db/schema/issues";
import { issueTemplates, labels, projects } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import { defaultType, ensureDefaultTypes, resolveType } from "@/lib/workspaces/issue-types";
import { defaultStatus, ensureDefaultStatuses, resolveStatus } from "@/lib/workspaces/statuses";
import { createUser } from "./workspaces";

function suffix(): string {
  return randomBytes(3).toString("hex");
}

export async function createIssue(input: {
  projectId: string;
  reporterId?: string;
  number?: number;
  title?: string;
  /** Issue type key (stable slug), e.g. `epic`. Resolved to a type row. */
  type?: string;
  status?: string;
  priority?: "highest" | "high" | "medium" | "low" | "lowest";
  parentId?: string | null;
  assigneeId?: string | null;
  sprintId?: string | null;
  releaseId?: string | null;
  componentId?: string | null;
  estimate?: number | null;
  dueDate?: string | null;
  rank?: string;
}) {
  const reporterId = input.reporterId ?? (await createUser()).id;
  const [project] = await db.select().from(projects).where(eq(projects.id, input.projectId)).limit(1);
  const workspaceId = project?.workspaceId ?? "";
  await ensureDefaultStatuses(workspaceId);
  await ensureDefaultTypes(workspaceId);
  const statusRow = (input.status ? await resolveStatus(workspaceId, input.status) : null) ?? (await defaultStatus(workspaceId));
  const typeRow = (input.type ? await resolveType(workspaceId, input.type) : null) ?? (await defaultType(workspaceId));
  const number = input.number ?? project?.nextIssueNumber ?? 1;
  await db
    .update(projects)
    .set({ nextIssueNumber: Math.max(number + 1, project?.nextIssueNumber ?? 1) })
    .where(eq(projects.id, input.projectId));
  const [row] = await db
    .insert(issues)
    .values({
      projectId: input.projectId,
      number,
      typeId: typeRow.id,
      parentId: input.parentId ?? null,
      title: input.title ?? `Issue ${suffix()}`,
      statusId: statusRow.id,
      priority: input.priority ?? "medium",
      assigneeId: input.assigneeId ?? null,
      reporterId,
      sprintId: input.sprintId ?? null,
      releaseId: input.releaseId ?? null,
      componentId: input.componentId ?? null,
      estimate: input.estimate === undefined || input.estimate === null ? null : input.estimate.toFixed(1),
      dueDate: input.dueDate ?? null,
      rank: input.rank ?? rankBetween(null, null),
    })
    .returning();
  if (!row) throw new Error("Could not create test issue");
  return row;
}

export async function createLabel(input: { projectId: string; name?: string; color?: string }) {
  const [row] = await db
    .insert(labels)
    .values({ projectId: input.projectId, name: input.name ?? `label-${suffix()}`, color: input.color ?? "#3B82F6" })
    .returning();
  if (!row) throw new Error("Could not create test label");
  return row;
}

export async function createIssueEvent(input: {
  issueId: string;
  actorId?: string;
  type?: "created" | "field_changed" | "status_changed" | "label_added" | "label_removed";
  payload?: Record<string, unknown>;
}) {
  const actorId = input.actorId ?? (await createUser()).id;
  const [row] = await db
    .insert(issueEvents)
    .values({ issueId: input.issueId, actorId, type: input.type ?? "created", payload: input.payload ?? {}, createdAt: now() })
    .returning();
  if (!row) throw new Error("Could not create test event");
  return row;
}

export async function createIssueLink(input: {
  sourceId: string;
  targetId: string;
  type?: "blocks" | "relates" | "duplicates";
  createdBy?: string;
}) {
  const createdBy = input.createdBy ?? (await createUser()).id;
  const [row] = await db
    .insert(issueLinks)
    .values({ sourceIssueId: input.sourceId, targetIssueId: input.targetId, type: input.type ?? "relates", createdBy })
    .returning();
  if (!row) throw new Error("Could not create test link");
  return row;
}

export async function createWatcher(input: { issueId: string; userId?: string }) {
  const userId = input.userId ?? (await createUser()).id;
  const [row] = await db.insert(issueWatchers).values({ issueId: input.issueId, userId }).onConflictDoNothing().returning();
  return row;
}

export async function createChecklistItem(input: { issueId: string; label?: string; done?: boolean; rank?: string }) {
  const [row] = await db
    .insert(issueChecklistItems)
    .values({
      issueId: input.issueId,
      label: input.label ?? `step-${suffix()}`,
      done: input.done ?? false,
      rank: input.rank ?? rankBetween(null, null),
    })
    .returning();
  if (!row) throw new Error("Could not create test checklist item");
  return row;
}

export async function createIssueTemplate(input: {
  workspaceId: string;
  projectId: string;
  createdBy: string;
  name?: string;
  typeKey?: string;
  title?: string;
  isDefault?: boolean;
}) {
  await ensureDefaultTypes(input.workspaceId);
  const typeRow = await resolveType(input.workspaceId, input.typeKey ?? "task");
  if (!typeRow) throw new Error("Unknown issue type for test template");
  const [row] = await db
    .insert(issueTemplates)
    .values({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      typeId: typeRow.id,
      name: input.name ?? `template-${suffix()}`,
      title: input.title ?? "",
      isDefault: input.isDefault ?? false,
      createdBy: input.createdBy,
    })
    .returning();
  if (!row) throw new Error("Could not create test issue template");
  return row;
}

export async function createSprint(input: { projectId: string; name?: string }) {
  const [row] = await db
    .insert(sprints)
    .values({ projectId: input.projectId, name: input.name ?? `Sprint ${suffix()}` })
    .returning();
  if (!row) throw new Error("Could not create test sprint");
  return row;
}

export async function attachLabel(issueId: string, labelId: string) {
  const [row] = await db.insert(issueLabels).values({ issueId, labelId }).onConflictDoNothing().returning();
  return row;
}
