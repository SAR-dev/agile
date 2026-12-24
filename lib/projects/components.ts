import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { projectComponents } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { isUniqueViolation } from "@/lib/db/unique";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import * as projectService from "./service";

export type ComponentView = {
  id: string;
  name: string;
  leadId: string | null;
  leadName: string | null;
};

type ComponentRow = typeof projectComponents.$inferSelect;

async function assertLeadMember(workspaceId: string, leadId: string | null | undefined) {
  if (!leadId) return;
  const [member] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, leadId)))
    .limit(1);
  if (!member) throw new ValidationError("Component lead must be a workspace member", { leadId: "invalid" });
}

async function assertNameFree(projectId: string, name: string, exceptId?: string) {
  const [existing] = await db
    .select({ id: projectComponents.id })
    .from(projectComponents)
    .where(and(eq(projectComponents.projectId, projectId), eq(projectComponents.name, name)))
    .limit(1);
  if (existing && existing.id !== exceptId) throw new ValidationError("A component with this name already exists", { name: "taken" });
}

async function scopedComponent(projectId: string, componentId: string): Promise<ComponentRow> {
  const [row] = await db
    .select()
    .from(projectComponents)
    .where(and(eq(projectComponents.id, componentId), eq(projectComponents.projectId, projectId)))
    .limit(1);
  if (!row) throw new NotFoundError("Component not found");
  return row;
}

function toViews(rows: (ComponentRow & { leadName: string | null })[]): ComponentView[] {
  return rows.map((row) => ({ id: row.id, name: row.name, leadId: row.leadId, leadName: row.leadName }));
}

/** All components for one project, alphabetical, with component leads. */
export async function listComponents(ctx: Ctx, workspaceId: string, projectKey: string): Promise<ComponentView[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const rows = await db
    .select({
      id: projectComponents.id,
      projectId: projectComponents.projectId,
      name: projectComponents.name,
      leadId: projectComponents.leadId,
      createdAt: projectComponents.createdAt,
      updatedAt: projectComponents.updatedAt,
      leadName: U.name,
    })
    .from(projectComponents)
    .leftJoin(U, eq(U.id, projectComponents.leadId))
    .where(eq(projectComponents.projectId, project.id))
    .orderBy(asc(projectComponents.name));
  return toViews(rows);
}

export async function createComponent(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  input: { name: string; leadId?: string | null },
): Promise<ComponentView> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  await assertNameFree(project.id, input.name);
  await assertLeadMember(workspaceId, input.leadId);
  const [row] = await db
    .insert(projectComponents)
    .values({ projectId: project.id, name: input.name, leadId: input.leadId ?? null })
    .onConflictDoNothing({ target: [projectComponents.projectId, projectComponents.name] })
    .returning();
  if (!row) throw new ValidationError("A component with this name already exists", { name: "taken" });
  const [lead] = row.leadId ? await db.select({ name: U.name }).from(U).where(eq(U.id, row.leadId)).limit(1) : [];
  return { id: row.id, name: row.name, leadId: row.leadId, leadName: lead?.name ?? null };
}

export async function updateComponent(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  componentId: string,
  input: { name?: string; leadId?: string | null },
): Promise<ComponentView> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const row = await scopedComponent(project.id, componentId);
  if (input.name !== undefined && input.name !== row.name) await assertNameFree(project.id, input.name, row.id);
  if (input.leadId !== undefined) await assertLeadMember(workspaceId, input.leadId);
  let updated: ComponentRow | undefined;
  try {
    [updated] = await db
      .update(projectComponents)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.leadId !== undefined ? { leadId: input.leadId } : {}),
        updatedAt: now(),
      })
      .where(eq(projectComponents.id, row.id))
      .returning();
  } catch (error) {
    if (isUniqueViolation(error)) throw new ValidationError("A component with this name already exists", { name: "taken" });
    throw error;
  }
  if (!updated) throw new NotFoundError("Component not found");
  const [lead] = updated.leadId ? await db.select({ name: U.name }).from(U).where(eq(U.id, updated.leadId)).limit(1) : [];
  return { id: updated.id, name: updated.name, leadId: updated.leadId, leadName: lead?.name ?? null };
}

/** Deleting a component unassigns its tickets (`component_id` goes null), like deleting a label. */
export async function deleteComponent(ctx: Ctx, workspaceId: string, projectKey: string, componentId: string): Promise<{ id: string }> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const row = await scopedComponent(project.id, componentId);
  await db.delete(projectComponents).where(eq(projectComponents.id, row.id));
  return { id: row.id };
}
