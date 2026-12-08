import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I, issueEvents as IE, issueLinks as IK, issueLabels as IL, issueWatchers as IW } from "@/db/schema/issues";
import { labels as L, projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { memberships as M } from "@/db/schema/workspaces";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { recordSprintJoin, recordSprintLeave } from "@/lib/sprints/service";
import { now } from "@/lib/time";
import { formatIssueKey } from "@/lib/utils";
import type { CreateIssueInput, UpdateIssueInput } from "./schemas";

const LIST = {
  id: I.id,
  projectId: I.projectId,
  createdAt: I.createdAt,
  number: I.number,
  type: I.type,
  parentId: I.parentId,
  title: I.title,
  status: I.status,
  priority: I.priority,
  assigneeId: I.assigneeId,
  reporterId: I.reporterId,
  sprintId: I.sprintId,
  estimate: I.estimate,
  rank: I.rank,
  updatedAt: I.updatedAt,
};
const DETAIL = {
  ...LIST,
  descriptionText: I.descriptionText,
  descriptionJson: I.descriptionJson,
  dueDate: I.dueDate,
  resolvedAt: I.resolvedAt,
};
type Row = Pick<typeof I.$inferSelect, keyof typeof LIST>;
type DetailRow = Row & {
  descriptionText: string | null;
  descriptionJson: Record<string, unknown> | null;
  dueDate: string | null;
  resolvedAt: Date | null;
};
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type EventType = typeof IE.$inferSelect.type;
type Person = { id: string; name: string };
type Label = { id: string; name: string; color: string };
type Change = { type: EventType; payload: Record<string, unknown> };
const one = async <T>(q: Promise<T[]>): Promise<T | undefined> => (await q)[0];

export type IssueEvent = { id: string; actor: Person; type: string; payload: Record<string, unknown>; createdAt: string };
export type IssueFilters = {
  status?: Row["status"];
  type?: Row["type"];
  assigneeId?: string | null;
  sprintId?: string | null;
  search?: string;
  limit?: number;
  before?: string;
};
type Base = {
  id: string;
  key: string;
  createdAt: string;
  projectKey: string;
  number: number;
  title: string;
  type: Row["type"];
  status: Row["status"];
  priority: Row["priority"];
};
type Meta = {
  assignee: Person | null;
  reporter: Person;
  points: number | null;
  labels: Label[];
  epicTitle: string | null;
  sprintId: string | null;
  sprintName: string | null;
  /** Fractional index inside its list; needed to re-order without a full reload. */
  rank: string | null;
  updatedAt: string;
  childDone: number;
  childTotal: number;
  blocked: boolean;
};
type Extra = {
  description: string;
  descriptionJson: Record<string, unknown> | null;
  dueDate: string | null;
  /** When the issue first reached `done`, not the last time anything changed. */
  resolvedAt: string | null;
  parentKey: string | null;
  watchers: Person[];
  watching: boolean;
  events: IssueEvent[];
  children: IssueSummary[];
  linked: { type: string; issue: IssueSummary }[];
};
export type IssueSummary = Base & Meta;
export type IssueDetail = IssueSummary & Extra;

type Context = {
  people: Map<string, Person>;
  labelMap: Map<string, Label[]>;
  parents: Map<string, { title: string; parentId: string | null }>;
  keys: Map<string, string>;
  sprints: Map<string, string>;
  stats: Map<string, { done: number; total: number }>;
  blocked: Set<string>;
};
function splitKey(key: string): { projectKey: string; number: number } {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(key);
  if (!match) throw new NotFoundError("Issue not found");
  return { projectKey: match[1] ?? "", number: Number(match[2] ?? "0") };
}
async function projectByKey(ctx: Ctx, workspaceId: string, projectKey: string, action: "issue:view" | "issue:create") {
  const project = await one(
    db
      .select()
      .from(P)
      .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)))
      .limit(1),
  );
  if (!project) throw new NotFoundError("Project not found");
  assertCan(ctx, action, { workspaceId: project.workspaceId });
  return project;
}

async function issueByKey(ctx: Ctx, workspaceId: string, key: string, action: "issue:view" | "issue:edit" | "issue:delete") {
  const { projectKey, number } = splitKey(key);
  const project = await projectByKey(ctx, workspaceId, projectKey, "issue:view");
  const issue = await one(
    db
      .select(DETAIL)
      .from(I)
      .where(and(eq(I.projectId, project.id), eq(I.number, number), isNull(I.deletedAt)))
      .limit(1),
  );
  if (!issue) throw new NotFoundError("Issue not found");
  assertCan(ctx, action, { workspaceId: project.workspaceId, ownerId: issue.reporterId });
  return { issue, project };
}
async function contextFor(rows: Row[]): Promise<Context> {
  const ids = rows.map((row) => row.id);
  const userIds = [...new Set(rows.flatMap((row) => [row.reporterId, row.assigneeId]).filter((id): id is string => id !== null))];
  const parentIds = [...new Set(rows.map((row) => row.parentId).filter((id): id is string => id !== null))];
  const sprintIds = [...new Set(rows.map((row) => row.sprintId).filter((id): id is string => id !== null))];
  const projectIds = [...new Set(rows.map((row) => row.projectId))];
  const [people, labelRows, parentRows, sprintRows, projectRows, childRows, blockedRows] = await Promise.all([
    db.select({ id: U.id, name: U.name }).from(U).where(inArray(U.id, userIds)),
    db
      .select({ issueId: IL.issueId, id: L.id, name: L.name, color: L.color })
      .from(IL)
      .innerJoin(L, eq(IL.labelId, L.id))
      .where(inArray(IL.issueId, ids))
      .orderBy(L.name),
    db
      .select({ id: I.id, title: I.title, parentId: I.parentId })
      .from(I)
      .where(and(inArray(I.projectId, projectIds), or(inArray(I.id, parentIds), eq(I.type, "epic")))),
    db.select({ id: S.id, name: S.name }).from(S).where(inArray(S.id, sprintIds)),
    db.select({ id: P.id, key: P.key }).from(P).where(inArray(P.id, projectIds)),
    db
      .select({
        parentId: I.parentId,
        done: sql<number>`count(*) filter (where ${I.status} = 'done')::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(I)
      .where(and(inArray(I.parentId, ids), isNull(I.deletedAt)))
      .groupBy(I.parentId),
    // A done blocker no longer blocks, so resolved issues clear the badge.
    db
      .select({ target: IK.targetIssueId })
      .from(IK)
      .innerJoin(I, eq(IK.sourceIssueId, I.id))
      .where(and(eq(IK.type, "blocks"), inArray(IK.targetIssueId, ids), isNull(I.deletedAt), ne(I.status, "done"))),
  ]);
  const labelMap = new Map<string, Label[]>();
  for (const row of labelRows) {
    const list = labelMap.get(row.issueId) ?? [];
    list.push({ id: row.id, name: row.name, color: row.color });
    labelMap.set(row.issueId, list);
  }
  return {
    people: new Map(people.map((row) => [row.id, { id: row.id, name: row.name }])),
    labelMap,
    parents: new Map(parentRows.map((row) => [row.id, { title: row.title, parentId: row.parentId }])),
    keys: new Map(projectRows.map((row) => [row.id, row.key])),
    sprints: new Map(sprintRows.map((row) => [row.id, row.name])),
    stats: new Map(
      childRows
        .filter((row): row is typeof row & { parentId: string } => row.parentId !== null)
        .map((row) => [row.parentId, { done: row.done, total: row.total }]),
    ),
    blocked: new Set(blockedRows.map((row) => row.target)),
  };
}

function toSummary(row: Row, ctx: Context): IssueSummary {
  const projectKey = ctx.keys.get(row.projectId) ?? "";
  let epicTitle: string | null = null;
  let cursor = row.parentId;
  for (let depth = 0; cursor && depth < 10; depth += 1) {
    const parent = ctx.parents.get(cursor);
    if (!parent) break;
    epicTitle = parent.title;
    cursor = parent.parentId;
  }
  const stats = ctx.stats.get(row.id) ?? { done: 0, total: 0 };
  return {
    id: row.id,
    key: formatIssueKey(projectKey, row.number),
    createdAt: row.createdAt.toISOString(),
    projectKey,
    number: row.number,
    title: row.title,
    type: row.type,
    status: row.status,
    priority: row.priority,
    assignee: row.assigneeId ? (ctx.people.get(row.assigneeId) ?? null) : null,
    reporter: ctx.people.get(row.reporterId) ?? { id: row.reporterId, name: "Unknown" },
    points: row.estimate === null ? null : Number(row.estimate),
    labels: ctx.labelMap.get(row.id) ?? [],
    epicTitle,
    sprintId: row.sprintId ?? null,
    sprintName: row.sprintId ? (ctx.sprints.get(row.sprintId) ?? null) : null,
    rank: row.rank ?? null,
    updatedAt: row.updatedAt.toISOString(),
    childDone: stats.done,
    childTotal: stats.total,
    blocked: ctx.blocked.has(row.id),
  };
}

async function toSummaries(rows: Row[]): Promise<IssueSummary[]> {
  const ctx = await contextFor(rows);
  return rows.map((row) => toSummary(row, ctx));
}
async function eventsFor(issueId: string): Promise<IssueEvent[]> {
  const rows = await db
    .select({ id: IE.id, actorId: IE.actorId, name: U.name, type: IE.type, payload: IE.payload, createdAt: IE.createdAt })
    .from(IE)
    .innerJoin(U, eq(IE.actorId, U.id))
    .where(eq(IE.issueId, issueId))
    .orderBy(desc(IE.id));
  return rows.map((row) => ({
    id: String(row.id),
    actor: { id: row.actorId, name: row.name },
    type: row.type === "field_changed" && row.payload.field === "deleted" ? "deleted" : row.type,
    payload: row.payload,
    createdAt: row.createdAt.toISOString(),
  }));
}
async function writeEvent(tx: Tx, issueId: string, actorId: string, type: EventType, payload: Record<string, unknown>) {
  await tx.insert(IE).values({ issueId, actorId, type, payload });
}

function plainText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(plainText).filter(Boolean).join(" ");
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return [typeof record.text === "string" ? record.text : "", Array.isArray(record.content) ? plainText(record.content) : ""]
      .filter(Boolean)
      .join(" ");
  }
  return "";
}

function descriptionValues(input: { description?: string | null; descriptionJson?: Record<string, unknown> | null }) {
  const descriptionJson = input.descriptionJson === undefined ? null : input.descriptionJson;
  return {
    descriptionJson,
    descriptionText: input.description === undefined ? (descriptionJson ? plainText(descriptionJson) : null) : input.description,
  };
}

async function validateLabels(tx: Tx, labelIds: string[], projectId: string) {
  const unique = [...new Set(labelIds)];
  if (unique.length === 0) return;
  const rows = await tx
    .select({ id: L.id })
    .from(L)
    .where(and(inArray(L.id, unique), eq(L.projectId, projectId)));
  if (rows.length !== unique.length) throw new ValidationError("Labels must belong to the issue's project", { labelIds: "invalid" });
}

async function validateParent(tx: Tx, type: Row["type"], parentId: string | null, projectId: string, currentId?: string) {
  if (type === "epic" && parentId) throw new ValidationError("An epic cannot have a parent", { parentId: "invalid" });
  if (type === "subtask" && !parentId) throw new ValidationError("A subtask needs a parent", { parentId: "required" });
  if (type === "epic" || !parentId) return;
  if (parentId === currentId) throw new ValidationError("An issue cannot be its own parent", { parentId: "invalid" });
  const parent = await one(
    tx
      .select({ type: I.type, projectId: I.projectId })
      .from(I)
      .where(and(eq(I.id, parentId), isNull(I.deletedAt)))
      .limit(1),
  );
  if (!parent || parent.projectId !== projectId) throw new ValidationError("Parent must be in the same project", { parentId: "invalid" });
  const valid = type === "subtask" ? ["story", "task", "bug"].includes(parent.type) : parent.type === "epic";
  if (!valid) throw new ValidationError("Invalid parent type for this issue", { parentId: "invalid" });
  let cursor: string | null = parentId;
  for (let depth = 0; cursor && depth < 20; depth += 1) {
    if (cursor === currentId) throw new ValidationError("Parent cycle detected", { parentId: "invalid" });
    const [ancestor] = await tx.select({ parentId: I.parentId }).from(I).where(eq(I.id, cursor)).limit(1);
    cursor = ancestor?.parentId ?? null;
  }
}

async function validateRefs(
  tx: Tx,
  input: { assigneeId?: string | null; sprintId?: string | null },
  projectId: string,
  workspaceId: string,
) {
  if (input.assigneeId) {
    const member = await one(
      tx
        .select({ userId: M.userId })
        .from(M)
        .where(and(eq(M.workspaceId, workspaceId), eq(M.userId, input.assigneeId)))
        .limit(1),
    );
    if (!member) throw new ValidationError("Assignee must be a workspace member", { assigneeId: "invalid" });
  }
  if (input.sprintId) {
    const sprint = await one(
      tx
        .select({ id: S.id })
        .from(S)
        .where(and(eq(S.id, input.sprintId), eq(S.projectId, projectId)))
        .limit(1),
    );
    if (!sprint) throw new ValidationError("Sprint must belong to the project", { sprintId: "invalid" });
  }
}

async function buildDetail(ctx: Ctx, workspaceId: string, issue: DetailRow): Promise<IssueDetail> {
  const [children, links] = await Promise.all([
    db
      .select(DETAIL)
      .from(I)
      .where(and(eq(I.parentId, issue.id), isNull(I.deletedAt)))
      .orderBy(asc(I.rank)),
    db
      .select({ type: IK.type, source: IK.sourceIssueId, target: IK.targetIssueId })
      .from(IK)
      .where(or(eq(IK.sourceIssueId, issue.id), eq(IK.targetIssueId, issue.id)))
      .orderBy(IK.id),
  ]);
  const linkedIds = [...new Set(links.map((link) => (link.source === issue.id ? link.target : link.source)))];
  const linkedRows = linkedIds.length
    ? await db
        .select(DETAIL)
        .from(I)
        .innerJoin(P, eq(I.projectId, P.id))
        .where(and(inArray(I.id, linkedIds), eq(P.workspaceId, workspaceId), isNull(I.deletedAt)))
    : [];
  const [summaries, watchers, watching, parents] = await Promise.all([
    toSummaries([issue, ...children, ...linkedRows]),
    db.select({ id: U.id, name: U.name }).from(IW).innerJoin(U, eq(IW.userId, U.id)).where(eq(IW.issueId, issue.id)),
    db
      .select({ userId: IW.userId })
      .from(IW)
      .where(and(eq(IW.issueId, issue.id), eq(IW.userId, ctx.userId))),
    issue.parentId
      ? db.select({ key: P.key, number: I.number }).from(I).innerJoin(P, eq(I.projectId, P.id)).where(eq(I.id, issue.parentId)).limit(1)
      : Promise.resolve([]),
  ]);
  const summary = summaries[0];
  if (!summary) throw new NotFoundError("Issue not found");
  const childrenSummaries = summaries.slice(1, 1 + children.length);
  const linkedById = new Map(summaries.slice(1 + children.length).map((item) => [item.id, item]));
  return {
    ...summary,
    description: issue.descriptionText ?? "",
    descriptionJson: issue.descriptionJson ?? null,
    resolvedAt: issue.resolvedAt ? issue.resolvedAt.toISOString() : null,
    dueDate: issue.dueDate,
    parentKey: parents[0] ? formatIssueKey(parents[0].key, parents[0].number) : null,
    watchers: watchers.map((row) => ({ id: row.id, name: row.name })),
    watching: watching.length > 0,
    events: await eventsFor(issue.id),
    children: childrenSummaries,
    linked: links.flatMap((link) => {
      const linked = linkedById.get(link.source === issue.id ? link.target : link.source);
      if (!linked) return [];
      const type =
        link.source === issue.id
          ? link.type === "relates"
            ? "relates to"
            : link.type
          : link.type === "blocks"
            ? "is blocked by"
            : link.type === "duplicates"
              ? "is duplicated by"
              : "relates to";
      return [{ type, issue: linked }];
    }),
  };
}

export async function getByKey(ctx: Ctx, workspaceId: string, key: string): Promise<IssueDetail> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  return buildDetail(ctx, workspaceId, issue);
}

export async function listIssues(ctx: Ctx, workspaceId: string, projectKey?: string, filters: IssueFilters = {}): Promise<IssueSummary[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const project = projectKey ? await projectByKey(ctx, workspaceId, projectKey, "issue:view") : null;
  const conditions = [eq(P.workspaceId, workspaceId), isNull(I.deletedAt)];
  if (project) conditions.push(eq(I.projectId, project.id));
  if (filters.status) conditions.push(eq(I.status, filters.status));
  if (filters.type) conditions.push(eq(I.type, filters.type));
  if (filters.assigneeId) conditions.push(eq(I.assigneeId, filters.assigneeId));
  if (filters.sprintId === null) conditions.push(isNull(I.sprintId));
  else if (filters.sprintId) conditions.push(eq(I.sprintId, filters.sprintId));
  if (filters.search) conditions.push(ilike(I.title, `%${filters.search}%`));
  if (filters.before) conditions.push(sql`${I.rank} < ${filters.before}`);
  const rows = await db
    .select(LIST)
    .from(I)
    .innerJoin(P, eq(I.projectId, P.id))
    .where(and(...conditions))
    .orderBy(desc(I.rank))
    .limit(Math.min(Math.max(filters.limit ?? 50, 1), 200));
  return toSummaries(rows);
}

export async function create(ctx: Ctx, workspaceId: string, input: Omit<CreateIssueInput, "workspaceId">): Promise<IssueDetail> {
  const project = await projectByKey(ctx, workspaceId, input.projectKey, "issue:create");
  const key = await db.transaction(async (tx) => {
    const type = input.type ?? "task";
    const parentId = input.parentId ?? null;
    await validateParent(tx, type, parentId, project.id);
    await validateLabels(tx, input.labelIds ?? [], project.id);
    await validateRefs(tx, input, project.id, workspaceId);
    const last = await one(
      tx
        .select({ rank: I.rank })
        .from(I)
        .where(and(eq(I.projectId, project.id), isNull(I.deletedAt)))
        .orderBy(desc(I.rank))
        .limit(1),
    );
    const allocated = await one(
      tx
        .update(P)
        .set({ nextIssueNumber: sql`${P.nextIssueNumber} + 1` })
        .where(eq(P.id, project.id))
        .returning({ number: sql<number>`${P.nextIssueNumber} - 1` }),
    );
    if (!allocated) throw new NotFoundError("Project not found");
    const values = descriptionValues(input);
    // A subtask follows its parent's sprint unless the caller says otherwise.
    let sprintId = input.sprintId;
    if (sprintId === undefined && parentId) {
      const parent = await one(tx.select({ sprintId: I.sprintId }).from(I).where(eq(I.id, parentId)).limit(1));
      sprintId = parent?.sprintId ?? null;
    }
    const issue = await one(
      tx
        .insert(I)
        .values({
          projectId: project.id,
          number: allocated.number,
          type,
          parentId,
          title: input.title,
          descriptionJson: values.descriptionJson,
          descriptionText: values.descriptionText,
          status: input.status ?? "todo",
          priority: input.priority ?? "medium",
          assigneeId: input.assigneeId ?? null,
          reporterId: ctx.userId,
          sprintId,
          estimate: input.estimate === undefined || input.estimate === null ? null : input.estimate.toFixed(1),
          dueDate: input.dueDate ?? null,
          rank: rankBetween(last?.rank ?? null, null),
        })
        .returning(),
    );
    if (!issue) throw new NotFoundError("Issue could not be created");
    // A subtask belongs to the same sprint as its parent unless told otherwise.
    if (issue.sprintId) await recordSprintJoin(tx, issue.sprintId, issue.id, issue.estimate);
    const labelIds = [...new Set(input.labelIds ?? [])];
    if (labelIds.length > 0) await tx.insert(IL).values(labelIds.map((labelId) => ({ issueId: issue.id, labelId })));
    const watcherIds = [...new Set([ctx.userId, input.assigneeId].filter((id): id is string => typeof id === "string"))];
    await tx.insert(IW).values(watcherIds.map((userId) => ({ issueId: issue.id, userId })));
    await writeEvent(tx, issue.id, ctx.userId, "created", { type, title: input.title });
    return formatIssueKey(project.key, issue.number);
  });
  return getByKey(ctx, workspaceId, key);
}

export async function update(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  input: Omit<UpdateIssueInput, "workspaceId" | "key">,
): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  const expected = input.expectedUpdatedAt ? new Date(input.expectedUpdatedAt) : null;
  if (expected && Number.isNaN(expected.getTime())) throw new ValidationError("Invalid save marker");
  const updatedKey = await db.transaction(async (tx) => {
    const type = input.type ?? issue.type;
    const parentId = input.parentId === undefined ? issue.parentId : input.parentId;
    await validateParent(tx, type, parentId, project.id, issue.id);
    await validateLabels(tx, input.labelIds ?? [], project.id);
    await validateRefs(
      tx,
      {
        assigneeId: input.assigneeId === undefined ? issue.assigneeId : input.assigneeId,
        sprintId: input.sprintId === undefined ? issue.sprintId : input.sprintId,
      },
      project.id,
      workspaceId,
    );
    const changes: Partial<DetailRow> = {};
    const events: Change[] = [];
    const field = (name: string, from: unknown, to: unknown) => events.push({ type: "field_changed", payload: { field: name, from, to } });
    if (input.title !== undefined && input.title !== issue.title) {
      changes.title = input.title;
      field("title", issue.title, input.title);
    }
    if (input.type !== undefined && input.type !== issue.type) {
      changes.type = input.type;
      field("type", issue.type, input.type);
    }
    if (input.parentId !== undefined && input.parentId !== issue.parentId) {
      changes.parentId = parentId;
      field("parentId", issue.parentId, parentId);
    }
    if (input.priority !== undefined && input.priority !== issue.priority) {
      changes.priority = input.priority;
      field("priority", issue.priority, input.priority);
    }
    if (input.status !== undefined && input.status !== issue.status) {
      changes.status = input.status;
      changes.resolvedAt = input.status === "done" ? new Date() : null;
      events.push({ type: "status_changed", payload: { field: "status", from: issue.status, to: input.status } });
    }
    if (input.assigneeId !== undefined && input.assigneeId !== issue.assigneeId) {
      changes.assigneeId = input.assigneeId;
      field("assigneeId", issue.assigneeId, input.assigneeId);
      if (input.assigneeId) await tx.insert(IW).values({ issueId: issue.id, userId: input.assigneeId }).onConflictDoNothing();
    }
    if (input.sprintId !== undefined && input.sprintId !== issue.sprintId) {
      changes.sprintId = input.sprintId;
      field("sprintId", issue.sprintId, input.sprintId);
      // Moving closes the open history row and opens one for the new sprint, so the
      // sprint's history always says which issues belonged to it and when.
      const estimate = "estimate" in changes ? (changes.estimate ?? null) : (issue.estimate ?? null);
      if (input.sprintId) await recordSprintJoin(tx, input.sprintId, issue.id, estimate);
      else await recordSprintLeave(tx, issue.id);
    }

    if (input.rank !== undefined && input.rank !== issue.rank) {
      changes.rank = input.rank;
      field("rank", issue.rank, input.rank);
    }
    if (input.estimate !== undefined && (issue.estimate === null ? null : Number(issue.estimate)) !== input.estimate) {
      changes.estimate = input.estimate.toFixed(1);
      field("estimate", issue.estimate, input.estimate);
    }
    if (input.dueDate !== undefined && input.dueDate !== issue.dueDate) {
      changes.dueDate = input.dueDate;
      field("dueDate", issue.dueDate, input.dueDate);
    }
    if (input.description !== undefined || input.descriptionJson !== undefined) {
      const values = descriptionValues(input);
      if (
        values.descriptionText !== issue.descriptionText ||
        JSON.stringify(values.descriptionJson) !== JSON.stringify(issue.descriptionJson)
      ) {
        changes.descriptionText = values.descriptionText;
        changes.descriptionJson = values.descriptionJson;
        field("description", issue.descriptionText, values.descriptionText);
      }
    }
    if (Object.keys(changes).length > 0) {
      const conditions = [eq(I.id, issue.id), eq(I.projectId, project.id), isNull(I.deletedAt)];
      if (expected) {
        // The save marker is compared inside the UPDATE itself, so two writers cannot
        // both win. Milliseconds only: a JS Date cannot carry Postgres microseconds.
        conditions.push(sql`date_trunc('millisecond', ${I.updatedAt}) = date_trunc('millisecond', ${expected}::timestamptz)`);
      }
      const updated = await tx
        .update(I)
        .set(changes)
        .where(and(...conditions))
        .returning({ id: I.id });
      if (updated.length === 0) {
        throw new ConflictError(
          "This issue changed while you were editing. Your text is still here — reload to see the other change, then save again.",
        );
      }
    }
    if (input.labelIds) {
      const next = [...new Set(input.labelIds)];
      const current = new Set(
        (await tx.select({ labelId: IL.labelId }).from(IL).where(eq(IL.issueId, issue.id))).map((row) => row.labelId),
      );
      const added = next.filter((id) => !current.has(id));
      const removed = [...current].filter((id) => !next.includes(id));
      if (added.length > 0) await tx.insert(IL).values(added.map((labelId) => ({ issueId: issue.id, labelId })));
      for (const labelId of removed) await tx.delete(IL).where(and(eq(IL.issueId, issue.id), eq(IL.labelId, labelId)));
      for (const labelId of added) events.push({ type: "label_added", payload: { labelId } });
      for (const labelId of removed) events.push({ type: "label_removed", payload: { labelId } });
    }
    for (const event of events) await writeEvent(tx, issue.id, ctx.userId, event.type, event.payload);
    return key;
  });
  const recipients: { userId: string; type: "assigned" | "status_changed" }[] = [];
  if (input.assigneeId && input.assigneeId !== issue.assigneeId && input.assigneeId !== ctx.userId) {
    recipients.push({ userId: input.assigneeId, type: "assigned" });
  }
  if (input.status !== undefined && input.status !== issue.status) {
    const watchers = await db.select({ userId: IW.userId }).from(IW).where(eq(IW.issueId, issue.id));
    for (const watcher of watchers) {
      if (watcher.userId !== ctx.userId) recipients.push({ userId: watcher.userId, type: "status_changed" });
    }
  }
  for (const recipient of recipients) {
    await notifyUser({
      userId: recipient.userId,
      workspaceId,
      actorId: ctx.userId,
      type: recipient.type,
      issueId: issue.id,
      payload: { key: formatIssueKey(project.key, issue.number), title: issue.title },
    });
  }
  return getByKey(ctx, workspaceId, updatedKey);
}

export async function setStatus(ctx: Ctx, workspaceId: string, key: string, status: Row["status"]): Promise<IssueDetail> {
  return update(ctx, workspaceId, key, { status });
}

export async function archive(ctx: Ctx, workspaceId: string, key: string): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:delete");
  const detail = await buildDetail(ctx, workspaceId, issue);
  const actor = await one(db.select({ name: U.name }).from(U).where(eq(U.id, ctx.userId)).limit(1));
  await db.transaction(async (tx) => {
    await tx
      .update(I)
      .set({ deletedAt: now() })
      .where(and(eq(I.id, issue.id), eq(I.projectId, project.id), isNull(I.deletedAt)));
    await writeEvent(tx, issue.id, ctx.userId, "field_changed", { field: "deleted", from: false, to: true });
  });
  const deleted: IssueEvent = {
    id: "deleted",
    actor: { id: ctx.userId, name: actor?.name ?? "Unknown" },
    type: "deleted",
    payload: {},
    createdAt: now().toISOString(),
  };
  return { ...detail, events: [deleted, ...detail.events] };
}

export async function toggleWatcher(ctx: Ctx, workspaceId: string, key: string): Promise<IssueDetail> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  const existing = await one(
    db
      .select({ userId: IW.userId })
      .from(IW)
      .where(and(eq(IW.issueId, issue.id), eq(IW.userId, ctx.userId)))
      .limit(1),
  );
  if (existing) await db.delete(IW).where(and(eq(IW.issueId, issue.id), eq(IW.userId, ctx.userId)));
  else await db.insert(IW).values({ issueId: issue.id, userId: ctx.userId }).onConflictDoNothing();
  return getByKey(ctx, workspaceId, key);
}

async function labelMutation(ctx: Ctx, workspaceId: string, key: string, labelId: string, add: boolean): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  const label = await one(
    db
      .select({ id: L.id })
      .from(L)
      .where(and(eq(L.id, labelId), eq(L.projectId, project.id)))
      .limit(1),
  );
  if (!label) throw new ValidationError("Label must belong to the issue's project", { labelId: "invalid" });
  await db.transaction(async (tx) => {
    if (add) await tx.insert(IL).values({ issueId: issue.id, labelId }).onConflictDoNothing();
    else await tx.delete(IL).where(and(eq(IL.issueId, issue.id), eq(IL.labelId, labelId)));
    await writeEvent(tx, issue.id, ctx.userId, add ? "label_added" : "label_removed", { labelId });
  });
  return getByKey(ctx, workspaceId, key);
}

export async function addLabel(ctx: Ctx, workspaceId: string, key: string, labelId: string): Promise<IssueDetail> {
  return labelMutation(ctx, workspaceId, key, labelId, true);
}

export async function removeLabel(ctx: Ctx, workspaceId: string, key: string, labelId: string): Promise<IssueDetail> {
  return labelMutation(ctx, workspaceId, key, labelId, false);
}

export type LinkRelation = "blocks" | "is blocked by" | "relates to" | "duplicates" | "is duplicated by";

// Stored rows are canonical: `blocks` points blocker → blocked, `duplicates`
// points dup → original, and `relates` is symmetric. The other wording of a
// relation stores the row from the opposite side.
const RELATION_STORAGE: Record<LinkRelation, { source: "self" | "other"; type: "blocks" | "relates" | "duplicates" }> = {
  blocks: { source: "self", type: "blocks" },
  "is blocked by": { source: "other", type: "blocks" },
  "relates to": { source: "self", type: "relates" },
  duplicates: { source: "self", type: "duplicates" },
  "is duplicated by": { source: "other", type: "duplicates" },
};
const INVERSE_RELATION: Record<LinkRelation, LinkRelation> = {
  blocks: "is blocked by",
  "is blocked by": "blocks",
  "relates to": "relates to",
  duplicates: "is duplicated by",
  "is duplicated by": "duplicates",
};

type LinkTarget = { id: string; projectKey: string; number: number; title: string };

async function issueInWorkspace(q: Tx | typeof db, workspaceId: string, match: { id: string } | { key: string }): Promise<LinkTarget> {
  const conditions = [eq(P.workspaceId, workspaceId), isNull(I.deletedAt)];
  if ("id" in match) conditions.push(eq(I.id, match.id));
  else {
    const { projectKey, number } = splitKey(match.key);
    conditions.push(eq(P.key, projectKey), eq(I.number, number));
  }
  const row = await one(
    q
      .select({ id: I.id, projectKey: P.key, number: I.number, title: I.title })
      .from(I)
      .innerJoin(P, eq(I.projectId, P.id))
      .where(and(...conditions))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Issue not found");
  return row;
}

export async function linkIssue(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  targetKey: string,
  relation: LinkRelation,
): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  const storage = RELATION_STORAGE[relation];
  await db.transaction(async (tx) => {
    const target = await issueInWorkspace(tx, workspaceId, { key: targetKey });
    if (target.id === issue.id) throw new ValidationError("An issue cannot link to itself", { targetKey: "invalid" });
    // The DB keeps relates rows canonical: the lower id is the source.
    let sourceId = storage.source === "self" ? issue.id : target.id;
    let targetId = storage.source === "self" ? target.id : issue.id;
    if (storage.type === "relates" && sourceId > targetId) [sourceId, targetId] = [targetId, sourceId];
    const forward = await one(
      tx
        .select({ id: IK.id })
        .from(IK)
        .where(and(eq(IK.sourceIssueId, sourceId), eq(IK.targetIssueId, targetId), eq(IK.type, storage.type)))
        .limit(1),
    );
    if (forward) throw new ValidationError("These issues are already linked", { targetKey: "invalid" });
    const backward = await one(
      tx
        .select({ id: IK.id })
        .from(IK)
        .where(and(eq(IK.sourceIssueId, targetId), eq(IK.targetIssueId, sourceId), eq(IK.type, storage.type)))
        .limit(1),
    );
    if (backward) {
      throw new ValidationError(
        storage.type === "relates" ? "These issues are already linked" : "The opposite link already exists; remove it first",
        { targetKey: "invalid" },
      );
    }
    await tx.insert(IK).values({ sourceIssueId: sourceId, targetIssueId: targetId, type: storage.type, createdBy: ctx.userId });
    await writeEvent(tx, issue.id, ctx.userId, "link_added", { issueKey: formatIssueKey(target.projectKey, target.number), relation });
    await writeEvent(tx, target.id, ctx.userId, "link_added", {
      issueKey: formatIssueKey(project.key, issue.number),
      relation: INVERSE_RELATION[relation],
    });
  });
  return getByKey(ctx, workspaceId, key);
}

export async function unlinkIssue(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  targetId: string,
  relation: LinkRelation,
): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  const storage = RELATION_STORAGE[relation];
  const target = await issueInWorkspace(db, workspaceId, { id: targetId });
  if (target.id === issue.id) throw new ValidationError("An issue cannot link to itself", { targetId: "invalid" });
  const sourceId = storage.source === "self" ? issue.id : target.id;
  const targetLinkId = storage.source === "self" ? target.id : issue.id;
  const conditions =
    storage.type === "relates"
      ? and(
          or(
            and(eq(IK.sourceIssueId, issue.id), eq(IK.targetIssueId, target.id)),
            and(eq(IK.sourceIssueId, target.id), eq(IK.targetIssueId, issue.id)),
          ),
          eq(IK.type, "relates"),
        )
      : and(eq(IK.sourceIssueId, sourceId), eq(IK.targetIssueId, targetLinkId), eq(IK.type, storage.type));
  const row = await one(db.select({ id: IK.id }).from(IK).where(conditions).limit(1));
  if (!row) throw new NotFoundError("Link not found");
  await db.transaction(async (tx) => {
    await tx.delete(IK).where(eq(IK.id, row.id));
    await writeEvent(tx, issue.id, ctx.userId, "link_removed", { issueKey: formatIssueKey(target.projectKey, target.number), relation });
    await writeEvent(tx, target.id, ctx.userId, "link_removed", {
      issueKey: formatIssueKey(project.key, issue.number),
      relation: INVERSE_RELATION[relation],
    });
  });
  return getByKey(ctx, workspaceId, key);
}

export type LinkableIssue = { id: string; projectKey: string; number: number; title: string; status: Row["status"]; type: Row["type"] };

/** Workspace-scoped search for the "link issue" dialog; newest first. */
export async function searchIssues(ctx: Ctx, workspaceId: string, query: string, limit = 20): Promise<LinkableIssue[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const term = query.trim();
  return db
    .select({ id: I.id, projectKey: P.key, number: I.number, title: I.title, status: I.status, type: I.type })
    .from(I)
    .innerJoin(P, eq(I.projectId, P.id))
    .where(
      and(
        eq(P.workspaceId, workspaceId),
        isNull(I.deletedAt),
        term ? or(ilike(I.title, `%${term}%`), ilike(sql`${P.key} || '-' || ${I.number}::text`, `%${term}%`)) : undefined,
      ),
    )
    .orderBy(desc(I.updatedAt))
    .limit(Math.min(Math.max(limit, 1), 50));
}

export async function listEvents(ctx: Ctx, workspaceId: string, key: string): Promise<IssueEvent[]> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  return eventsFor(issue.id);
}

export type CreateIssueOptions = {
  projects: { key: string; name: string }[];
  people: { id: string; name: string }[];
  sprints: { id: string; name: string; state: "planned" | "active" | "completed" }[];
  labels: { id: string; name: string }[];
  parents: { id: string; projectKey: string; number: number; title: string }[];
};

/**
 * Everything the create dialog needs for a workspace and project, loaded fresh when
 * the dialog opens or the project changes. Every entry point (global `C`, a board
 * column, a backlog section, the issues list) goes through this, so none of them can
 * offer a stale or missing set of members, sprints, labels and parents.
 */
export async function createIssueOptions(ctx: Ctx, workspaceId: string, projectKey?: string | null): Promise<CreateIssueOptions> {
  assertCan(ctx, "issue:create", { workspaceId });
  const scoped = projectKey ? and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)) : null;
  const [projects, people, sprints, labels, epics] = await Promise.all([
    db.select({ key: P.key, name: P.name }).from(P).where(eq(P.workspaceId, workspaceId)).orderBy(P.key),
    db.select({ id: U.id, name: U.name }).from(U).innerJoin(M, eq(M.userId, U.id)).where(eq(M.workspaceId, workspaceId)).orderBy(U.name),
    scoped
      ? db
          .select({ id: S.id, name: S.name, state: S.state })
          .from(S)
          .innerJoin(P, eq(P.id, S.projectId))
          .where(scoped)
          .orderBy(asc(S.startDate))
      : Promise.resolve([]),
    scoped
      ? db.select({ id: L.id, name: L.name }).from(L).innerJoin(P, eq(P.id, L.projectId)).where(scoped).orderBy(L.name)
      : Promise.resolve([]),
    scoped && projectKey ? listIssues(ctx, workspaceId, projectKey, { limit: 200 }) : Promise.resolve([]),
  ]);
  return {
    projects,
    people,
    sprints,
    labels,
    parents: epics
      .filter((row) => row.type === "epic")
      .map((row) => ({ id: row.id, projectKey: row.projectKey, number: row.number, title: row.title })),
  };
}
