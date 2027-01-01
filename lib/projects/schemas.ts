import { z } from "zod";
import { MAX_CHAT_NAME } from "@/lib/ai/chat-name";
import { LABEL_COLORS } from "./constants";
import { MAX_PROJECT_ICON_UPLOAD_BYTES, PROJECT_ICON_PRESETS } from "./icons";

/** Project key: 2-4 characters, uppercase letters and digits, starting with a letter (e.g. VEGA). */
export const projectKeySchema = z.string().refine((value) => /^[A-Z][A-Z0-9]{1,3}$/.test(value), {
  message: "Project key must be 2-4 characters of uppercase letters and digits, starting with a letter",
});

const projectScope = z.object({
  workspaceId: z.uuid(),
  key: projectKeySchema,
});

export const createProjectSchema = projectScope.extend({
  name: z.string().trim().min(1).max(15),
  description: z.string().max(2000).optional(),
  leadId: z.uuid().nullable().optional(),
  /** Start from a project template's structure (D5). */
  templateId: z.uuid().nullable().optional(),
  iconPreset: z.enum(PROJECT_ICON_PRESETS).nullable().optional(),
  /** Role preset applied at creation (E4); omitted keeps the legacy open default. */
  rolePreset: z.enum(["open", "core-team", "stakeholders"]).nullable().optional(),
});

export const requestProjectAccessSchema = projectScope.extend({
  message: z.string().trim().max(500).nullable().optional(),
});

export const decideAccessRequestSchema = projectScope.extend({
  requestId: z.uuid(),
  approve: z.boolean(),
});

export const setProjectRestrictedSchema = projectScope.extend({
  restricted: z.boolean(),
});

export const applyRolePresetSchema = projectScope.extend({
  preset: z.enum(["open", "core-team", "stakeholders"]),
});

export const createProjectTemplateSchema = z.object({
  workspaceId: z.uuid(),
  name: z.string().trim().min(1).max(80),
  sourceProjectKey: projectKeySchema,
});

export const deleteProjectTemplateSchema = z.object({
  workspaceId: z.uuid(),
  templateId: z.uuid(),
});

export const updateProjectSchema = projectScope.extend({
  name: z.string().trim().min(1).max(15).optional(),
  description: z.string().max(2000).nullable().optional(),
  leadId: z.uuid().nullable().optional(),
  cycleEnabled: z.boolean().optional(),
  cycleWeeks: z.number().int().min(1).max(12).optional(),
  triageEnabled: z.boolean().optional(),
  triageRequirePriority: z.boolean().optional(),
  triageAssigneeIds: z.array(z.uuid()).max(50).optional(),
});

export const archiveProjectSchema = projectScope;

export const setProjectSpaceSchema = z.object({
  workspaceId: z.uuid(),
  projectKey: projectKeySchema,
  spaceId: z.uuid(),
  linked: z.boolean(),
});

export const setProjectIconSchema = projectScope.extend({ preset: z.enum(PROJECT_ICON_PRESETS).nullable() });

/** One line of text. Empty puts the default name back. */
export const setProjectChatNameSchema = projectScope.extend({
  name: z
    .string()
    .trim()
    .max(MAX_CHAT_NAME)
    .regex(/^[^\p{Cc}\u2028\u2029]*$/u),
});

export const requestIconUploadSchema = projectScope.extend({
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  sizeBytes: z.number().int().positive().max(MAX_PROJECT_ICON_UPLOAD_BYTES),
});

export const confirmIconUploadSchema = projectScope.extend({ storageKey: z.string().min(1).max(200) });

const labelScope = z.object({ workspaceId: z.uuid(), projectKey: projectKeySchema });

const labelFields = z.object({
  name: z.string().min(1).max(60),
  // Design-token names (A13); legacy hex rows are resolved at render time.
  color: z.enum(LABEL_COLORS),
});

export const createLabelSchema = labelScope.extend(labelFields.shape);
export const renameLabelSchema = labelScope.extend({
  labelId: z.uuid(),
  name: labelFields.shape.name,
  color: labelFields.shape.color.optional(),
});
export const deleteLabelSchema = labelScope.extend({ labelId: z.uuid() });

export const fieldKindSchema = z.enum(["text", "number", "select", "user", "date", "checkbox"]);

const fieldScope = z.object({ workspaceId: z.uuid(), projectKey: projectKeySchema });

export const createFieldSchema = fieldScope.extend({
  label: z.string().trim().min(1).max(80),
  kind: fieldKindSchema,
  required: z.boolean().optional(),
  options: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
});

/** Kind is immutable after creation; label, required and select options can change. */
export const updateFieldSchema = fieldScope.extend({
  fieldId: z.uuid(),
  label: z.string().trim().min(1).max(80).optional(),
  required: z.boolean().optional(),
  options: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
});

export const fieldTargetSchema = fieldScope.extend({ fieldId: z.uuid() });

export const reorderFieldsSchema = fieldScope.extend({
  orderedIds: z.array(z.uuid()).max(100),
});

export const releaseStateSchema = z.enum(["planned", "active", "released", "archived"]);

const releaseDateSchema = z.iso.date().nullable();

export const createReleaseSchema = fieldScope.extend({
  name: z.string().trim().min(1).max(120),
  state: releaseStateSchema.optional(),
  startDate: releaseDateSchema.optional(),
  releaseDate: releaseDateSchema.optional(),
});

export const updateReleaseSchema = fieldScope.extend({
  releaseId: z.uuid(),
  name: z.string().trim().min(1).max(120).optional(),
  state: releaseStateSchema.optional(),
  startDate: releaseDateSchema.optional(),
  releaseDate: releaseDateSchema.optional(),
});

export const releaseTargetSchema = fieldScope.extend({ releaseId: z.uuid() });

export const createComponentSchema = fieldScope.extend({
  name: z.string().trim().min(1).max(120),
  leadId: z.uuid().nullable().optional(),
});

export const updateComponentSchema = fieldScope.extend({
  componentId: z.uuid(),
  name: z.string().trim().min(1).max(120).optional(),
  leadId: z.uuid().nullable().optional(),
});

export const componentTargetSchema = fieldScope.extend({ componentId: z.uuid() });

export const setProjectMemberSchema = fieldScope.extend({
  userId: z.uuid(),
  /** Null removes the row (the user is no longer listed). */
  role: z.enum(["lead", "member", "viewer"]).nullable(),
});

/** Bulk add (E9): emails stay unvalidated strings here — bad rows fail per-row, not as a whole batch. */
export const bulkProjectMembersSchema = fieldScope.extend({
  entries: z
    .array(z.object({ email: z.string().trim().min(1).max(254), role: z.enum(["lead", "member", "viewer"]) }))
    .min(1)
    .max(100),
});

export const copyProjectTeamSchema = fieldScope.extend({
  fromProjectKey: projectKeySchema,
});

export const toggleStarSchema = z.object({
  workspaceId: z.uuid(),
  targetType: z.enum(["project", "space", "page"]),
  targetId: z.uuid(),
});
