import { z } from "zod";

export const projectKeySchema = z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/);

const projectScope = z.object({
  workspaceId: z.uuid(),
  key: projectKeySchema,
});

export const createProjectSchema = projectScope.extend({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  leadId: z.uuid().nullable().optional(),
});

export const updateProjectSchema = projectScope.extend({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).nullable().optional(),
  leadId: z.uuid().nullable().optional(),
});

export const archiveProjectSchema = projectScope;

const labelScope = z.object({ workspaceId: z.uuid(), projectKey: projectKeySchema });

const labelFields = z.object({
  name: z.string().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

export const createLabelSchema = labelScope.extend(labelFields.shape);
export const renameLabelSchema = labelScope.extend({ labelId: z.uuid(), name: labelFields.shape.name });
export const deleteLabelSchema = labelScope.extend({ labelId: z.uuid() });

export const toggleStarSchema = z.object({
  workspaceId: z.uuid(),
  targetType: z.enum(["project", "space"]),
  targetId: z.uuid(),
});
