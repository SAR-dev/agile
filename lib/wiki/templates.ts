import { asc, desc, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db/index";
import { pageTemplates } from "@/db/schema/wiki";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import type { CreateTemplateInput } from "./schemas";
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
