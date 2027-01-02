/** Managing workflows and which projects use them. */
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { workflows as W, workflowAssignments as WA, workflowStatuses as WS, workflowTransitions as WT } from "@/db/schema/workflows";
import { memberships, statuses, ticketTypes } from "@/db/schema/workspaces";
import { unknownInAction } from "@/lib/automations/placeholders";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import type { Tx } from "@/lib/tickets/types";
import { transitionConditionsSchema, type Workflow } from "./workflow-conditions";
import { changeWithMapping, type StatusMapping, type WorkflowImpact } from "./workflow-mapping";
import { loadWorkflows } from "./workflow-resolve";

export const workflowInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  /** In board order. */
  statusIds: z.array(z.uuid()).min(1).max(100),
  transitions: z
    .array(
      z.object({
        fromStatusId: z.uuid().nullable().default(null),
        toStatusId: z.uuid(),
        name: z.string().trim().min(1).max(60).nullable().default(null),
        conditions: transitionConditionsSchema.default({}),
      }),
    )
    .max(1000),
});
export type WorkflowInput = z.input<typeof workflowInputSchema>;

export type WorkflowView = {
  id: string;
  name: string;
  isDefault: boolean;
  /** The default and per-type workflows are shown in the Statuses page order, not their own. */
  followsStatusOrder: boolean;
  statusIds: string[];
  transitions: Workflow["edges"];
  assignments: { projectId: string; typeId: string | null }[];
};

const invalid = (message: string) => new ValidationError(message, { workflow: "invalid" });

export async function listWorkflows(ctx: Ctx, workspaceId: string): Promise<WorkflowView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .select({ id: W.id, name: W.name, isDefault: W.isDefault, legacyTypeId: W.legacyTypeId })
    .from(W)
    .where(eq(W.workspaceId, workspaceId))
    .orderBy(desc(W.isDefault), asc(W.createdAt));
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const loaded = await loadWorkflows(db, ids);
  const members = await db.select().from(WS).where(inArray(WS.workflowId, ids)).orderBy(asc(WS.rank));
  const assigned = await db.select().from(WA).where(inArray(WA.workflowId, ids));
  return rows.map(({ legacyTypeId, ...row }) => ({
    ...row,
    followsStatusOrder: row.isDefault || legacyTypeId !== null,
    statusIds: members.filter((member) => member.workflowId === row.id).map((member) => member.statusId),
    transitions: loaded.get(row.id)?.edges ?? [],
    assignments: assigned.filter((item) => item.workflowId === row.id).map(({ projectId, typeId }) => ({ projectId, typeId })),
  }));
}

/** Validates against the workspace, then replaces the workflow's statuses and transitions. */
async function writeContents(tx: Tx, workspaceId: string, workflowId: string, data: z.output<typeof workflowInputSchema>) {
  const statusIds = new Set(data.statusIds);
  if (statusIds.size !== data.statusIds.length) throw invalid("A status is listed twice");
  const known = await tx
    .select({ id: statuses.id })
    .from(statuses)
    .where(and(eq(statuses.workspaceId, workspaceId), inArray(statuses.id, data.statusIds)));
  if (known.length !== statusIds.size) throw invalid("Workflow statuses must belong to this workspace");

  const seen = new Set<string>();
  const people = new Set<string>();
  for (const { fromStatusId, toStatusId, conditions } of data.transitions) {
    if (fromStatusId === toStatusId) throw invalid("A transition cannot point at the same status");
    if (!statusIds.has(toStatusId) || (fromStatusId !== null && !statusIds.has(fromStatusId))) {
      throw invalid("A transition names a status the workflow does not use");
    }
    const key = `${fromStatusId}→${toStatusId}`;
    if (seen.has(key)) throw invalid("Duplicate transition");
    seen.add(key);
    for (const action of conditions.after ?? []) {
      if (action.type === "assign" && action.assigneeId !== "reporter") people.add(action.assigneeId);
      const unknown = unknownInAction(action.type, action);
      if (unknown.length > 0) throw invalid(`Unknown placeholder: ${unknown.join(", ")}`);
    }
  }
  if (people.size > 0) {
    const found = await tx
      .select({ id: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), inArray(memberships.userId, [...people])));
    if (found.length !== people.size) throw invalid("A transition names a person outside this workspace");
  }

  await tx.delete(WS).where(eq(WS.workflowId, workflowId));
  let rank: string | null = null;
  const members = data.statusIds.map((statusId) => {
    rank = rankBetween(rank, null);
    return { workflowId, statusId, rank };
  });
  await tx.insert(WS).values(members);
  if (data.transitions.length > 0) await tx.insert(WT).values(data.transitions.map((edge) => ({ workflowId, ...edge })));
}

async function view(ctx: Ctx, workspaceId: string, id: string): Promise<WorkflowView> {
  const found = (await listWorkflows(ctx, workspaceId)).find((workflow) => workflow.id === id);
  if (!found) throw new NotFoundError("Workflow not found");
  return found;
}

/** Locks the row, so two writers cannot interleave their delete and insert. */
async function scopedWorkflow(tx: Tx, workspaceId: string, id: string) {
  const [row] = await tx
    .select()
    .from(W)
    .where(and(eq(W.id, id), eq(W.workspaceId, workspaceId)))
    .for("update");
  if (!row) throw new NotFoundError("Workflow not found");
  return row;
}

export async function createWorkflow(ctx: Ctx, workspaceId: string, input: WorkflowInput): Promise<WorkflowView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const data = workflowInputSchema.parse(input);
  const id = await db.transaction(async (tx) => {
    const [row] = await tx.insert(W).values({ workspaceId, name: data.name }).returning({ id: W.id });
    if (!row) throw new ValidationError("Workflow could not be created");
    await writeContents(tx, workspaceId, row.id, data);
    return row.id;
  });
  return view(ctx, workspaceId, id);
}

async function changeContents(
  ctx: Ctx,
  workspaceId: string,
  id: string,
  input: WorkflowInput,
  options: { mapping?: StatusMapping; dryRun?: boolean },
): Promise<WorkflowImpact> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const data = workflowInputSchema.parse(input);
  let isDefault = false;
  return changeWithMapping({
    workspaceId,
    actorId: ctx.userId,
    ...options,
    projectIds: async (tx) => {
      isDefault = (await scopedWorkflow(tx, workspaceId, id)).isDefault;
      const owned = await tx.select({ id: projects.id }).from(projects).where(eq(projects.workspaceId, workspaceId));
      return owned.map((project) => project.id);
    },
    change: async (tx) => {
      // The default is the fallback for every new status and unassigned project.
      if (isDefault) {
        const all = await tx.select({ id: statuses.id }).from(statuses).where(eq(statuses.workspaceId, workspaceId));
        const listed = new Set(data.statusIds);
        if (all.some((status) => !listed.has(status.id))) throw invalid("The default workflow uses every status");
      }
      await tx.update(W).set({ name: data.name }).where(eq(W.id, id));
      await writeContents(tx, workspaceId, id, data);
    },
  });
}

/** Which tickets saving these contents would strand. Changes nothing. */
export async function previewWorkflowUpdate(ctx: Ctx, workspaceId: string, id: string, input: WorkflowInput): Promise<WorkflowImpact> {
  return changeContents(ctx, workspaceId, id, input, { dryRun: true });
}

export async function updateWorkflow(
  ctx: Ctx,
  workspaceId: string,
  id: string,
  input: WorkflowInput,
  mapping?: StatusMapping,
): Promise<WorkflowView> {
  await changeContents(ctx, workspaceId, id, input, { mapping });
  return view(ctx, workspaceId, id);
}

/** Only an unused, non-default workflow can go: deleting one in use would silently loosen its projects. */
export async function deleteWorkflow(ctx: Ctx, workspaceId: string, id: string): Promise<void> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  await db.transaction(async (tx) => {
    const row = await scopedWorkflow(tx, workspaceId, id);
    if (row.isDefault) throw invalid("The default workflow cannot be deleted");
    const [used] = await tx.select({ id: WA.id }).from(WA).where(eq(WA.workflowId, id)).limit(1);
    if (used) throw invalid("Unassign this workflow from its projects first");
    await tx.delete(W).where(eq(W.id, id));
  });
}

export type AssignmentInput = { projectId: string; typeId: string | null; workflowId: string | null };

async function changeAssignment(
  ctx: Ctx,
  workspaceId: string,
  { projectId, typeId, workflowId }: AssignmentInput,
  options: { mapping?: StatusMapping; dryRun?: boolean },
): Promise<WorkflowImpact> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  return changeWithMapping({
    workspaceId,
    actorId: ctx.userId,
    ...options,
    projectIds: async (tx) => {
      const [project] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)));
      if (!project) throw new NotFoundError("Project not found");
      if (typeId) {
        const [type] = await tx
          .select({ id: ticketTypes.id })
          .from(ticketTypes)
          .where(and(eq(ticketTypes.id, typeId), eq(ticketTypes.workspaceId, workspaceId)));
        if (!type) throw new NotFoundError("Ticket type not found");
      }
      if (workflowId) await scopedWorkflow(tx, workspaceId, workflowId);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`workflow-assignment:${projectId}`}))`);
      return [projectId];
    },
    change: async (tx) => {
      await tx.delete(WA).where(and(eq(WA.projectId, projectId), typeId ? eq(WA.typeId, typeId) : sql`${WA.typeId} is null`));
      if (workflowId) await tx.insert(WA).values({ projectId, typeId, workflowId });
    },
  });
}

/** Which tickets this choice would strand. Changes nothing. */
export async function previewAssignment(ctx: Ctx, workspaceId: string, input: AssignmentInput): Promise<WorkflowImpact> {
  return changeAssignment(ctx, workspaceId, input, { dryRun: true });
}

/**
 * Chooses a project's workflow, for one ticket type or (`typeId` null) for the
 * types without their own choice. `workflowId` null removes the choice.
 * `mapping` says where tickets in statuses the new workflow lacks should go.
 */
export async function assignWorkflow(ctx: Ctx, workspaceId: string, input: AssignmentInput, mapping?: StatusMapping): Promise<void> {
  await changeAssignment(ctx, workspaceId, input, { mapping });
}
