import { and, asc, desc, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db/index";
import { pageTemplates } from "@/db/schema/wiki";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import type { CreateTemplateFromPageInput, CreateTemplateInput, UpdateTemplateInput } from "./schemas";
import { pageWithSpace } from "./shared";
import type { TemplateView } from "./types";

function toTemplateView(row: {
  id: string;
  name: string;
  description: string | null;
  isBuiltin: boolean;
  contentJson: Record<string, unknown> | null;
  createdAt: Date;
}): TemplateView {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isBuiltin: row.isBuiltin,
    contentJson: row.contentJson,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Workspace templates plus the global built-ins, built-ins first. */
export async function listTemplates(ctx: Ctx, workspaceId: string): Promise<TemplateView[]> {
  assertCan(ctx, "project:view", { workspaceId });
  const rows = await db
    .select({
      id: pageTemplates.id,
      name: pageTemplates.name,
      description: pageTemplates.description,
      isBuiltin: pageTemplates.isBuiltin,
      contentJson: pageTemplates.contentJson,
      createdAt: pageTemplates.createdAt,
    })
    .from(pageTemplates)
    .where(or(isNull(pageTemplates.workspaceId), eq(pageTemplates.workspaceId, workspaceId)))
    .orderBy(desc(pageTemplates.isBuiltin), asc(pageTemplates.name));
  return rows.map(toTemplateView);
}

/** A workspace-owned (never built-in) template row, or NotFound — built-ins are immutable. */
async function customTemplateScoped(workspaceId: string, templateId: string) {
  const row = await one(
    db
      .select()
      .from(pageTemplates)
      .where(and(eq(pageTemplates.id, templateId), eq(pageTemplates.workspaceId, workspaceId), eq(pageTemplates.isBuiltin, false)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Template not found");
  return row;
}

export async function updateTemplate(ctx: Ctx, workspaceId: string, templateId: string, input: UpdateTemplateInput): Promise<TemplateView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const existing = await customTemplateScoped(workspaceId, templateId);
  const [row] = await db
    .update(pageTemplates)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.contentJson !== undefined ? { contentJson: input.contentJson } : {}),
    })
    .where(eq(pageTemplates.id, existing.id))
    .returning();
  if (!row) throw new NotFoundError("Template not found");
  return toTemplateView(row);
}

export async function deleteTemplate(ctx: Ctx, workspaceId: string, templateId: string): Promise<{ id: string }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const existing = await customTemplateScoped(workspaceId, templateId);
  await db.delete(pageTemplates).where(eq(pageTemplates.id, existing.id));
  return { id: existing.id };
}

/**
 * Save the page editor's current content as a workspace template (A7). The
 * caller must be able to edit the page and manage the workspace: page content
 * can be restricted, and templates are visible workspace-wide (they are the
 * same owner-only gate as the settings CRUD, so nothing leaks).
 */
export async function createTemplateFromPage(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  input: CreateTemplateFromPageInput,
): Promise<TemplateView> {
  await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  assertCan(ctx, "workspace:manage", { workspaceId });
  const [row] = await db
    .insert(pageTemplates)
    .values({
      workspaceId,
      name: input.name,
      description: input.description,
      contentJson: input.contentJson,
      isBuiltin: false,
      createdBy: ctx.userId,
    })
    .returning();
  if (!row) throw new ValidationError("Template could not be created");
  return toTemplateView(row);
}

export async function createTemplate(ctx: Ctx, workspaceId: string, input: CreateTemplateInput): Promise<TemplateView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const [row] = await db
    .insert(pageTemplates)
    .values({
      workspaceId,
      name: input.name,
      description: input.description,
      contentJson: input.contentJson,
      isBuiltin: false,
      createdBy: ctx.userId,
    })
    .returning();
  if (!row) throw new ValidationError("Template could not be created");
  return toTemplateView(row);
}
