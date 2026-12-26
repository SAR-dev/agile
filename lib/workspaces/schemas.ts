import { z } from "zod";
import { MAX_PROJECT_ICON_UPLOAD_BYTES, PROJECT_ICON_PRESETS, presetOf } from "@/lib/projects/icons";

export const searchMembersSchema = z.object({ workspaceId: z.uuid(), query: z.string().max(100).default("") });

export const roleSchema = z.enum(["owner", "member"]);

export const workspaceSlugSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const updateWorkspaceSchema = z.object({
  slug: workspaceSlugSchema,
  name: z.string().min(1).max(80),
  /** `preset:<name>` from the shared icon presets, or null for the initials tile. */
  iconKey: z
    .string()
    .max(200)
    .refine((key) => presetOf(key) !== null)
    .nullable()
    .optional(),
});

export const memberTargetSchema = z.object({
  slug: workspaceSlugSchema,
  userId: z.uuid(),
});

/** Workspace icon management (owner-only in the service): preset, upload request and confirm. */
export const workspaceIconTargetSchema = z.object({ workspaceId: z.uuid() });

export const setWorkspaceIconSchema = workspaceIconTargetSchema.extend({ preset: z.enum(PROJECT_ICON_PRESETS).nullable() });

export const requestWorkspaceIconUploadSchema = workspaceIconTargetSchema.extend({
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  sizeBytes: z.number().int().positive().max(MAX_PROJECT_ICON_UPLOAD_BYTES),
});

export const confirmWorkspaceIconUploadSchema = workspaceIconTargetSchema.extend({ storageKey: z.string().min(1).max(200) });

export const changeRoleSchema = memberTargetSchema.extend({ role: roleSchema });

export const leaveWorkspaceSchema = z.object({ slug: workspaceSlugSchema });

export const inviteMembersSchema = z.object({
  slug: workspaceSlugSchema,
  emails: z.array(z.email()).min(1).max(20),
  role: roleSchema,
});

export const inviteIdSchema = z.object({ id: z.uuid() });

export const statusCategorySchema = z.enum(["todo", "doing", "done"]);
export const statusColorSchema = z.enum(["todo", "progress", "done"]);

export const createStatusSchema = z.object({
  slug: workspaceSlugSchema,
  name: z.string().trim().min(1).max(80),
  category: statusCategorySchema,
  color: statusColorSchema.optional(),
});

export const updateStatusSchema = z.object({
  slug: workspaceSlugSchema,
  statusId: z.uuid(),
  name: z.string().trim().min(1).max(80).optional(),
  category: statusCategorySchema.optional(),
  color: statusColorSchema.optional(),
});

export const statusTargetSchema = z.object({ slug: workspaceSlugSchema, statusId: z.uuid() });

export const reorderStatusesSchema = z.object({
  slug: workspaceSlugSchema,
  orderedIds: z.array(z.uuid()).max(100),
});

export const parentRuleSchema = z.enum(["none", "epic_child", "subtask", "any"]);
/** Type-dot colour tokens shared with the default types. */
export const ticketTypeColorSchema = z.enum(["story", "bug", "task", "epic"]);

export const createTypeSchema = z.object({
  slug: workspaceSlugSchema,
  name: z.string().trim().min(1).max(80),
  color: ticketTypeColorSchema.optional(),
  parentRule: parentRuleSchema,
});

export const updateTypeSchema = z.object({
  slug: workspaceSlugSchema,
  typeId: z.uuid(),
  name: z.string().trim().min(1).max(80).optional(),
  color: ticketTypeColorSchema.optional(),
  parentRule: parentRuleSchema.optional(),
});

export const typeTargetSchema = z.object({ slug: workspaceSlugSchema, typeId: z.uuid() });

export const setTransitionsSchema = z.object({
  slug: workspaceSlugSchema,
  typeId: z.uuid(),
  transitions: z
    .array(
      z.object({
        fromStatusId: z.uuid(),
        toStatusId: z.uuid(),
        requiredFields: z.array(z.string().min(1).max(32)).max(6).default([]),
      }),
    )
    .max(100),
});

export const reorderTypesSchema = z.object({
  slug: workspaceSlugSchema,
  orderedIds: z.array(z.uuid()).max(100),
});
