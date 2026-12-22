import { z } from "zod";
import { isValidRank } from "@/lib/rank";
import { descriptionJsonSchema } from "./description";
import { MAX_FILTER_VALUES } from "./saved-view-params";

export const projectKeySchema = z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/);
export const issueKeySchema = z.string().regex(/^[A-Z][A-Z0-9]*-\d+$/);

const scope = z.object({ workspaceId: z.uuid() });
const keyScope = scope.extend({ key: issueKeySchema });

/** ISO calendar date restricted to a plausible year, shared by due/start dates. */
export const plausibleDateSchema = (message: string) =>
  z.iso
    .date()
    .refine((value) => {
      const year = Number(value.slice(0, 4));
      return year >= 1900 && year <= 2999;
    }, message)
    .nullable();

/** True when an ISO date is well-formed and in the plausible year range (service-layer mirror). */
export function isPlausibleIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 1900 || year > 2999) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const issueFields = z.object({
  title: z.string().min(1).max(255),
  type: z.string().min(1).max(64),
  priority: z.enum(["highest", "high", "medium", "low", "lowest"]),
  status: z.string().min(1).max(64),
  assigneeId: z.uuid().nullable(),
  parentId: z.uuid().nullable(),
  sprintId: z.uuid().nullable(),
  releaseId: z.uuid().nullable(),
  componentId: z.uuid().nullable(),
  labelIds: z.array(z.uuid()),
  estimate: z.number().finite().min(0).max(99999),
  /** Fractional index within its list; the client computes it with `rankBetween`. */
  rank: z
    .string()
    .min(1)
    .max(64)
    .refine((value) => isValidRank(value), "Invalid rank")
    .optional(),
  startDate: plausibleDateSchema("Start date must be a plausible year"),
  dueDate: plausibleDateSchema("Due date must be a plausible year"),
  /** Custom field values by field id; validated against the project's field definitions. */
  customFields: z.record(z.uuid(), z.unknown()).optional(),
  description: z.string().max(20000).nullable(),
  descriptionJson: descriptionJsonSchema.nullable(),
  /** The `updatedAt` the editor was seeded with; a mismatch means somebody else saved first. */
  expectedUpdatedAt: z.iso.datetime().optional(),
});

/** One checklist item supplied at creation (B11/B3): label plus optional done state. */
export const checklistItemInputSchema = z.object({
  label: z.string().trim().min(1).max(500),
  done: z.boolean().optional(),
});

export const createIssueSchema = scope.extend({ projectKey: projectKeySchema }).extend(
  issueFields.partial().extend({
    title: issueFields.shape.title,
    watcherIds: z.array(z.uuid()).max(50).optional(),
    /** Checklist items seeded at creation (B11); templates (B3) reuse this. */
    checklist: z.array(checklistItemInputSchema).max(100).optional(),
    /** Apply this issue template under the caller's explicit values (B3). */
    templateId: z.uuid().optional(),
  }).shape,
);

export const updateIssueSchema = keyScope.extend(issueFields.partial().shape).extend({
  /**
   * Hand-confirm a move to a Done-category status past open blockers
   * (enforced blocking). Honoured only for callers who pass
   * `issue:overrideBlocked` (project leads / workspace owners); ignored
   * when there are no open blockers.
   */
  confirmBlocked: z.boolean().optional(),
});

/**
 * Gantt drag-to-reschedule: the client proposes the moved issue's new span
 * (and the `updatedAt` markers it saw for itself and every displayed
 * successor); the service recomputes successors server-side, so no
 * client-supplied successor dates are trusted.
 */
export const rescheduleIssueSchema = keyScope.extend({
  startDate: plausibleDateSchema("Start date must be a plausible year"),
  dueDate: plausibleDateSchema("Due date must be a plausible year"),
  expectedUpdatedAt: z.iso.datetime(),
  /** Issue key → the `updatedAt` the client saw for that successor. */
  successorExpectedUpdatedAt: z
    .record(issueKeySchema, z.iso.datetime())
    .refine((value) => Object.keys(value).length <= 200, "too many successors")
    .optional(),
});

export type RescheduleIssueInput = z.infer<typeof rescheduleIssueSchema>;

export const createIssueOptionsSchema = scope.extend({
  projectKey: projectKeySchema.nullable().optional(),
});

/** Bulk change (A5): one selected-keys list plus a single-field-group change, executed per issue server-side. */
export const bulkUpdateIssuesSchema = z.object({
  workspaceId: z.uuid(),
  projectKey: projectKeySchema,
  keys: z.array(issueKeySchema).min(1).max(100),
  change: z.object({
    status: issueFields.shape.status.optional(),
    assigneeId: z.uuid().nullable().optional(),
    priority: issueFields.shape.priority.optional(),
    sprintId: z.uuid().nullable().optional(),
    releaseId: z.uuid().nullable().optional(),
    componentId: z.uuid().nullable().optional(),
    dueDate: issueFields.shape.dueDate.optional(),
    labelIds: z.array(z.uuid()).max(100).optional(),
    customFields: z.record(z.uuid(), z.unknown()).optional(),
  }),
});

export const setStatusSchema = keyScope.extend({
  status: issueFields.shape.status,
  /** Same hand-confirm override as `updateIssueSchema.confirmBlocked`. */
  confirmBlocked: z.boolean().optional(),
});
export const moveIssueSchema = keyScope.extend({ targetProjectKey: projectKeySchema });
export const createBaselineSchema = scope.extend({
  projectKey: projectKeySchema,
  name: z.string().trim().min(1).max(80),
  /** Current issues-list URL params; resolved server-side like the list itself. */
  params: z.record(z.string(), z.string()).refine((value) => Object.keys(value).length <= 30, "too many params"),
});
export const deleteBaselineSchema = scope.extend({ projectKey: projectKeySchema, id: z.uuid() });
export const archiveIssueSchema = keyScope;
export const watcherSchema = keyScope;
/** Subscribe/unsubscribe another user (F2); self-service toggling keeps watcherSchema. */
export const setWatcherSchema = keyScope.extend({ userId: z.uuid(), watching: z.boolean() });
export const labelMutationSchema = keyScope.extend({ labelId: z.uuid() });

/**
 * What a saved view restores (A10): v2 stores the full URL param record
 * (`{ version: 2, params }` — every filter incl. sort/group/columns/custom
 * fields); the legacy `{ chips, query }` shape is still accepted on input
 * and converted server-side.
 */
export const savedFilterQuerySchema = z.union([
  z.object({
    version: z.literal(2),
    // A list is a filter with several values selected (board).
    params: z
      .record(z.string().max(64), z.union([z.string().max(500), z.array(z.string().max(500)).max(MAX_FILTER_VALUES)]))
      .refine((value) => Object.keys(value).length <= 40, "too many params"),
  }),
  z.object({
    chips: z.array(z.string().min(1).max(64)).max(20),
    query: z.string().max(500),
  }),
]);
export const listSavedFiltersSchema = scope.extend({ projectId: z.uuid().nullable().optional() });
export const saveSavedFilterSchema = scope.extend({
  /** Null/omitted = workspace-scope saved search (A10). */
  projectId: z.uuid().nullable().optional(),
  name: z.string().trim().min(1).max(80),
  query: savedFilterQuerySchema,
  /** Phase 5: share this view with everyone in the workspace. */
  shared: z.boolean().optional(),
});
export type SavedFilterInput = z.infer<typeof saveSavedFilterSchema>;

export const deleteSavedFilterSchema = scope.extend({ id: z.uuid() });
export const setSavedFilterSharedSchema = scope.extend({ id: z.uuid(), shared: z.boolean() });

export const addChecklistItemSchema = keyScope.extend({ label: checklistItemInputSchema.shape.label });
export const renameChecklistItemSchema = keyScope.extend({ itemId: z.uuid(), label: checklistItemInputSchema.shape.label });
export const setChecklistItemDoneSchema = keyScope.extend({ itemId: z.uuid(), done: z.boolean() });
export const removeChecklistItemSchema = keyScope.extend({ itemId: z.uuid() });
export const moveChecklistItemSchema = keyScope.extend({ itemId: z.uuid(), direction: z.enum(["up", "down"]) });

/** Issue template authoring (B3): one named starting shape per project/type. */
export const templateSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(255),
  checklist: z.array(checklistItemInputSchema).max(100).default([]),
});

export const issueTemplateFields = z.object({
  name: z.string().trim().min(1).max(80),
  typeId: z.uuid(),
  title: z.string().trim().max(255).default(""),
  description: z.string().max(20000).default(""),
  descriptionJson: descriptionJsonSchema.nullable().optional(),
  checklist: z.array(checklistItemInputSchema).max(100).default([]),
  subtasks: z.array(templateSubtaskSchema).max(20).default([]),
  customFields: z.record(z.uuid(), z.unknown()).default({}),
  isDefault: z.boolean().default(false),
});

export const createIssueTemplateSchema = scope.extend({ projectKey: projectKeySchema }).extend(issueTemplateFields.shape);
export const updateIssueTemplateSchema = scope
  .extend({ projectKey: projectKeySchema, templateId: z.uuid() })
  .extend(issueTemplateFields.partial().shape);
export const deleteIssueTemplateSchema = scope.extend({ projectKey: projectKeySchema, templateId: z.uuid() });
export const setDefaultIssueTemplateSchema = scope.extend({ projectKey: projectKeySchema, templateId: z.uuid() });

export type IssueTemplateInput = z.infer<typeof createIssueTemplateSchema>;
export type UpdateIssueTemplateInput = z.infer<typeof updateIssueTemplateSchema>;

export const addWorklogSchema = keyScope.extend({
  minutes: z.number().int().min(1).max(60000),
  startedOn: z.iso.date(),
  comment: z.string().trim().max(1000).default(""),
});
export const deleteWorklogSchema = keyScope.extend({ worklogId: z.uuid() });
export type AddWorklogInput = z.infer<typeof addWorklogSchema>;

export const linkRelation = z.enum(["blocks", "is blocked by", "relates to", "duplicates", "is duplicated by"]);
export const linkIssueSchema = keyScope.extend({ targetKey: issueKeySchema, relation: linkRelation });
export const unlinkIssueSchema = keyScope.extend({ targetId: z.uuid(), relation: linkRelation });
export const searchIssuesSchema = scope.extend({ query: z.string().max(100).default("") });

export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;

/** One page of issue activity older than the event with id `before` (event ids are increasing integers). */
export const listActivityPageSchema = keyScope.extend({ before: z.string().regex(/^\d{1,18}$/) });
