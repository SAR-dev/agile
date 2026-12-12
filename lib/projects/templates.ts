import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import {
  labels as L,
  projectComponents as PC,
  projectFields as PF,
  projectReleases as PR,
  type ProjectTemplateStructure,
  projectTemplates as PT,
} from "@/db/schema/projects";
import { spaces as SP } from "@/db/schema/wiki";
import { memberships as M } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { projectByKey } from "@/lib/issues/lookup";
import type { Tx } from "@/lib/issues/types";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";

/**
 * Project templates (D5): workspace-owned snapshots of a project's structure
 * (custom fields, labels, components, release skeleton, wiki spaces) applied
 * when a new project is created from the template. Owners manage templates;
 * snapshotting a project needs project:update on the source (lead or owner).
 */
export type ProjectTemplateView = {
  id: string;
  name: string;
  fieldCount: number;
  labelCount: number;
  componentCount: number;
  releaseCount: number;
  spaceCount: number;
  createdAt: string;
};

type TemplateRow = typeof PT.$inferSelect;

function toView(row: TemplateRow): ProjectTemplateView {
  return {
    id: row.id,
    name: row.name,
    fieldCount: row.structure.fields.length,
    labelCount: row.structure.labels.length,
    componentCount: row.structure.components.length,
    releaseCount: row.structure.releases.length,
    spaceCount: row.structure.spaces.length,
    createdAt: row.createdAt.toISOString(),
  };
}

async function snapshotStructure(workspaceId: string, projectId: string): Promise<ProjectTemplateStructure> {
  const [fields, labels, components, releases, spaces] = await Promise.all([
    db
      .select({ key: PF.key, label: PF.label, kind: PF.kind, required: PF.required, options: PF.options })
      .from(PF)
      .where(and(eq(PF.projectId, projectId), isNull(PF.archivedAt)))
      .orderBy(sql`${PF.rank} ASC NULLS LAST`, asc(PF.createdAt)),
    db.select({ name: L.name, color: L.color }).from(L).where(eq(L.projectId, projectId)).orderBy(asc(L.name)),
    db.select({ name: PC.name, leadId: PC.leadId }).from(PC).where(eq(PC.projectId, projectId)).orderBy(asc(PC.name)),
    db
      .select({ name: PR.name, state: PR.state, startDate: PR.startDate, releaseDate: PR.releaseDate })
      .from(PR)
      .where(and(eq(PR.projectId, projectId), inArray(PR.state, ["planned", "active"])))
      .orderBy(sql`${PR.startDate} ASC NULLS LAST`, asc(PR.name)),
    db
      .select({ key: SP.key, name: SP.name, description: SP.description, defaultAccess: SP.defaultAccess })
      .from(SP)
      .where(and(eq(SP.workspaceId, workspaceId), isNull(SP.archivedAt)))
      .orderBy(asc(SP.key)),
  ]);
  return {
    fields: fields.map((field) => ({ ...field, kind: field.kind, options: field.options ?? null })),
    labels,
    components,
    releases: releases.map((release) => ({ ...release, state: release.state })),
    spaces: spaces.map((space) => ({ ...space, defaultAccess: space.defaultAccess })),
  };
}

export async function createProjectTemplate(
  ctx: Ctx,
  workspaceId: string,
  name: string,
  sourceProjectKey: string,
): Promise<ProjectTemplateView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80) throw new ValidationError("Template name must be 1–80 characters", { name: "invalid" });
  const source = await projectByKey(ctx, workspaceId, sourceProjectKey, "issue:view");
  assertCan(ctx, "project:update", { workspaceId, projectId: source.id });
  const clash = await one(
    db
      .select({ id: PT.id })
      .from(PT)
      .where(and(eq(PT.workspaceId, workspaceId), eq(PT.name, trimmed)))
      .limit(1),
  );
  if (clash) throw new ValidationError("A project template with this name already exists", { name: "taken" });
  const structure = await snapshotStructure(workspaceId, source.id);
  const [row] = await db.insert(PT).values({ workspaceId, name: trimmed, structure, createdBy: ctx.userId }).returning();
  if (!row) throw new ValidationError("Template could not be created");
  return toView(row);
}

export async function listProjectTemplates(ctx: Ctx, workspaceId: string): Promise<ProjectTemplateView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db.select().from(PT).where(eq(PT.workspaceId, workspaceId)).orderBy(asc(PT.name));
  return rows.map(toView);
}

export async function deleteProjectTemplate(ctx: Ctx, workspaceId: string, templateId: string): Promise<{ id: string }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const [row] = await db
    .select({ id: PT.id })
    .from(PT)
    .where(and(eq(PT.id, templateId), eq(PT.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError("Template not found");
  await db.delete(PT).where(eq(PT.id, row.id));
  return { id: row.id };
}

const FIELD_KINDS = ["text", "number", "select", "user", "date", "checkbox"] as const;
const RELEASE_STATES = ["planned", "active"] as const;
const SPACE_ACCESS = ["none", "view", "edit", "admin"] as const;

/**
 * Applies a template's structure to a freshly created project inside the
 * caller's transaction (create()). Duplicates that already exist in the
 * target are skipped; spaces whose key is taken in the workspace (including
 * archived ones) are skipped rather than failing project creation.
 */
export async function applyProjectTemplate(tx: Tx, workspaceId: string, projectId: string, templateId: string, actorId: string) {
  const [template] = await tx
    .select({ structure: PT.structure })
    .from(PT)
    .where(and(eq(PT.id, templateId), eq(PT.workspaceId, workspaceId)))
    .limit(1);
  if (!template) throw new ValidationError("Unknown project template", { templateId: "invalid" });
  const structure: ProjectTemplateStructure = template.structure;

  const memberIds = new Set((await tx.select({ userId: M.userId }).from(M).where(eq(M.workspaceId, workspaceId))).map((row) => row.userId));

  const existingFieldKeys = new Set((await tx.select({ key: PF.key }).from(PF).where(eq(PF.projectId, projectId))).map((row) => row.key));
  let fieldRank: string | null = null;
  for (const field of structure.fields) {
    if (existingFieldKeys.has(field.key)) continue;
    if (!(FIELD_KINDS as readonly string[]).includes(field.kind)) {
      throw new ValidationError(`Template field ${field.key} has an unknown kind`, { templateId: "invalid" });
    }
    fieldRank = rankBetween(fieldRank, null);
    await tx.insert(PF).values({
      projectId,
      key: field.key,
      label: field.label,
      kind: field.kind as (typeof FIELD_KINDS)[number],
      required: field.required,
      options: field.options,
      rank: fieldRank,
    });
  }

  const existingLabelNames = new Set((await tx.select({ name: L.name }).from(L).where(eq(L.projectId, projectId))).map((row) => row.name));
  for (const label of structure.labels) {
    if (existingLabelNames.has(label.name)) continue;
    await tx.insert(L).values({ projectId, name: label.name, color: label.color });
  }

  const existingComponentNames = new Set(
    (await tx.select({ name: PC.name }).from(PC).where(eq(PC.projectId, projectId))).map((row) => row.name),
  );
  for (const component of structure.components) {
    if (existingComponentNames.has(component.name)) continue;
    await tx.insert(PC).values({
      projectId,
      name: component.name,
      leadId: component.leadId && memberIds.has(component.leadId) ? component.leadId : null,
    });
  }

  const existingReleaseNames = new Set(
    (await tx.select({ name: PR.name }).from(PR).where(eq(PR.projectId, projectId))).map((row) => row.name),
  );
  for (const release of structure.releases) {
    if (existingReleaseNames.has(release.name)) continue;
    if (!(RELEASE_STATES as readonly string[]).includes(release.state)) continue;
    await tx.insert(PR).values({
      projectId,
      name: release.name,
      state: release.state as (typeof RELEASE_STATES)[number],
      startDate: release.startDate,
      releaseDate: release.releaseDate,
    });
  }

  const existingSpaceKeys = new Set(
    (await tx.select({ key: SP.key }).from(SP).where(eq(SP.workspaceId, workspaceId))).map((row) => row.key),
  );
  for (const space of structure.spaces) {
    if (existingSpaceKeys.has(space.key)) continue;
    if (!(SPACE_ACCESS as readonly string[]).includes(space.defaultAccess)) continue;
    await tx.insert(SP).values({
      workspaceId,
      key: space.key,
      name: space.name,
      description: space.description,
      defaultAccess: space.defaultAccess as (typeof SPACE_ACCESS)[number],
      createdBy: actorId,
    });
  }
}
