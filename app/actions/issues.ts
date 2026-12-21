"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { type BaselineView, createBaseline, deleteBaseline } from "@/lib/issues/baselines";
import { type BulkIssueResult, bulkUpdateIssues } from "@/lib/issues/bulk";
import {
  addChecklistItem,
  moveChecklistItem,
  removeChecklistItem,
  renameChecklistItem,
  setChecklistItemDone,
} from "@/lib/issues/checklists";
import { cloneIssue } from "@/lib/issues/clone";
import { create } from "@/lib/issues/create";
import { linkIssue, searchIssues, unlinkIssue } from "@/lib/issues/links";
import { moveIssue } from "@/lib/issues/move";
import { createIssueOptions } from "@/lib/issues/options";
import { buildPageFilters, toIssueListRow } from "@/lib/issues/page-filters";
import { ISSUE_SORTS, parseIssueSort } from "@/lib/issues/pagination";
import { countIssues, listIssuesPage } from "@/lib/issues/read-model";
import { type RescheduleResult, rescheduleIssue } from "@/lib/issues/reschedule";
import {
  deleteSavedFilter,
  listSavedFilters,
  type SavedFilterView,
  saveSavedFilter,
  setSavedFilterShared,
} from "@/lib/issues/saved-filters";
import {
  addChecklistItemSchema,
  addWorklogSchema,
  archiveIssueSchema,
  bulkUpdateIssuesSchema,
  createBaselineSchema,
  createIssueOptionsSchema,
  createIssueSchema,
  createIssueTemplateSchema,
  deleteBaselineSchema,
  deleteIssueTemplateSchema,
  deleteSavedFilterSchema,
  deleteWorklogSchema,
  issueKeySchema,
  labelMutationSchema,
  linkIssueSchema,
  listSavedFiltersSchema,
  moveChecklistItemSchema,
  moveIssueSchema,
  removeChecklistItemSchema,
  renameChecklistItemSchema,
  rescheduleIssueSchema,
  saveSavedFilterSchema,
  searchIssuesSchema,
  setChecklistItemDoneSchema,
  setDefaultIssueTemplateSchema,
  setSavedFilterSharedSchema,
  setStatusSchema,
  setWatcherSchema,
  unlinkIssueSchema,
  updateIssueSchema,
  updateIssueTemplateSchema,
  watcherSchema,
} from "@/lib/issues/schemas";
import {
  createIssueTemplate,
  deleteIssueTemplate,
  type IssueTemplateView,
  setDefaultIssueTemplate,
  updateIssueTemplate,
} from "@/lib/issues/templates";
import { acceptTriage, declineTriage, mergeTriageDuplicate, snoozeTriage } from "@/lib/issues/triage";
import type { ChecklistItemView, CreateIssueOptions, IssueDetail, LinkableIssue } from "@/lib/issues/types";
import { addLabel, archive, removeLabel, restoreIssue, setStatus, setWatcher, toggleWatcher, update } from "@/lib/issues/update";
import { getIssueViewData, type IssueViewData } from "@/lib/issues/view-data";
import { addWorklog, deleteWorklog, type WorklogView } from "@/lib/issues/worklogs";
import { assertCan } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

const issueViewSchema = z.object({ workspaceId: z.uuid(), key: issueKeySchema, commentId: z.uuid().optional() });

/** Bulk update across selected issues of one project (A5); results are per issue. */
export async function bulkUpdateIssuesAction(input: unknown): Promise<ActionResult<BulkIssueResult[]>> {
  return runAction(async () => {
    const data = bulkUpdateIssuesSchema.parse(input);
    const ctx = await requireCtx();
    const results = await bulkUpdateIssues(ctx, data.workspaceId, data.projectKey, data.keys, data.change);
    refreshWorkspacePages();
    return results;
  });
}

/**
 * One loader for both containers: the full page loads it during render, the side
 * sheet loads it on open. Same data, same component, no drift.
 */
export async function getIssueViewAction(input: unknown): Promise<ActionResult<IssueViewData>> {
  return runAction(async () => {
    const data = issueViewSchema.parse(input);
    const ctx = await requireCtx();
    return getIssueViewData(ctx, data.workspaceId, data.key, { commentId: data.commentId });
  });
}

const issuesPageSchema = z.object({
  workspaceId: z.uuid(),
  projectKey: z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/),
  params: z.record(z.string(), z.string()).refine((value) => Object.keys(value).length <= 30, "too many params"),
  cursor: z.string().max(2000).nullable().optional(),
  sort: z.enum(ISSUE_SORTS).optional(),
});

export type IssuesPageResult = {
  rows: ReturnType<typeof toIssueListRow>[];
  nextCursor: string | null;
  total: number;
};

/** Next cursor page for the issues list load-more (A2b); filters rebuilt server-side from the same params. */
export async function listIssuesPageAction(input: unknown): Promise<ActionResult<IssuesPageResult>> {
  return runAction(async () => {
    const data = issuesPageSchema.parse(input);
    const ctx = await requireCtx();
    const project = await projectService.getScoped(ctx, data.workspaceId, data.projectKey);
    const { filters } = await buildPageFilters(ctx, data.workspaceId, project.key, data.params, { jql: true });
    const sort = parseIssueSort(data.sort ?? data.params.sort);
    const pageFilters = { ...filters, sort, cursor: data.cursor ?? undefined, limit: 50 };
    const [page, total] = await Promise.all([
      listIssuesPage(ctx, data.workspaceId, project.key, pageFilters),
      countIssues(ctx, data.workspaceId, project.key, pageFilters),
    ]);
    const locale = await getLocale().catch(() => "en");
    return { rows: page.items.map((issue) => toIssueListRow(issue, locale)), nextCursor: page.nextCursor, total };
  });
}

const triageKeySchema = z.object({ workspaceId: z.uuid(), key: issueKeySchema });
const triageMergeSchema = triageKeySchema.extend({ targetKey: issueKeySchema });
const triageSnoozeSchema = triageKeySchema.extend({ until: z.iso.datetime().nullable() });

/** Accept a triage issue into the project (B1). */
export async function acceptTriageAction(input: unknown) {
  return runAction(async () => {
    const data = triageKeySchema.parse(input);
    const ctx = await requireCtx();
    const accepted = await acceptTriage(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return accepted;
  });
}

/** Decline a triage issue (archives it; restorable from trash). */
export async function declineTriageAction(input: unknown): Promise<ActionResult<{ id: string; key: string }>> {
  return runAction(async () => {
    const data = triageKeySchema.parse(input);
    const ctx = await requireCtx();
    const declined = await declineTriage(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return declined;
  });
}

/** Merge a triage issue into an existing issue as a duplicate, then archive it. */
export async function mergeTriageAction(input: unknown): Promise<ActionResult<{ sourceKey: string; targetKey: string }>> {
  return runAction(async () => {
    const data = triageMergeSchema.parse(input);
    const ctx = await requireCtx();
    const merged = await mergeTriageDuplicate(ctx, data.workspaceId, data.key, data.targetKey);
    refreshWorkspacePages();
    return merged;
  });
}

/** Snooze a queued triage issue until an instant (or unsnooze with null). */
export async function snoozeTriageAction(input: unknown) {
  return runAction(async () => {
    const data = triageSnoozeSchema.parse(input);
    const ctx = await requireCtx();
    return snoozeTriage(ctx, data.workspaceId, data.key, data.until);
  });
}

/** Members, sprints, labels and parents for the create dialog; refetched on open. */
export async function createIssueOptionsAction(input: unknown): Promise<ActionResult<CreateIssueOptions>> {
  return runAction(async () => {
    const data = createIssueOptionsSchema.parse(input);
    const ctx = await requireCtx();
    return createIssueOptions(ctx, data.workspaceId, data.projectKey);
  });
}

export async function createIssueAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = createIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:create", { workspaceId: data.workspaceId });
    const created = await create(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateIssueAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = updateIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await update(ctx, data.workspaceId, data.key, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function setIssueStatusAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = setStatusSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await setStatus(ctx, data.workspaceId, data.key, data.status, { confirmBlocked: data.confirmBlocked });
    refreshWorkspacePages();
    return updated;
  });
}

/** Drag-to-reschedule a Gantt bar (moved issue + shifted successors, one transaction). */
export async function rescheduleIssueAction(input: unknown): Promise<ActionResult<RescheduleResult>> {
  return runAction(async () => {
    const data = rescheduleIssueSchema.parse(input);
    const ctx = await requireCtx();
    const result = await rescheduleIssue(ctx, data.workspaceId, data.key, data);
    refreshWorkspacePages();
    return result;
  });
}

export async function listSavedFiltersAction(input: unknown): Promise<ActionResult<SavedFilterView[]>> {
  return runAction(async () => {
    const data = listSavedFiltersSchema.parse(input);
    const ctx = await requireCtx();
    return listSavedFilters(ctx, data.workspaceId, data.projectId);
  });
}

export async function saveSavedFilterAction(input: unknown): Promise<ActionResult<SavedFilterView>> {
  return runAction(async () => {
    const data = saveSavedFilterSchema.parse(input);
    const ctx = await requireCtx();
    return saveSavedFilter(ctx, data);
  });
}

export async function deleteSavedFilterAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteSavedFilterSchema.parse(input);
    const ctx = await requireCtx();
    return deleteSavedFilter(ctx, data.workspaceId, data.id);
  });
}

export async function setSavedFilterSharedAction(input: unknown): Promise<ActionResult<SavedFilterView>> {
  return runAction(async () => {
    const data = setSavedFilterSharedSchema.parse(input);
    const ctx = await requireCtx();
    return setSavedFilterShared(ctx, data.workspaceId, data.id, data.shared);
  });
}

export async function addWorklogAction(input: unknown): Promise<ActionResult<WorklogView>> {
  return runAction(async () => {
    const data = addWorklogSchema.parse(input);
    const ctx = await requireCtx();
    const created = await addWorklog(ctx, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function deleteWorklogAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteWorklogSchema.parse(input);
    const ctx = await requireCtx();
    const removed = await deleteWorklog(ctx, data.workspaceId, data.key, data.worklogId);
    refreshWorkspacePages();
    return removed;
  });
}

/** Append a checklist item (B11); returns the fresh ordered list. */
export async function addChecklistItemAction(input: unknown): Promise<ActionResult<ChecklistItemView[]>> {
  return runAction(async () => {
    const data = addChecklistItemSchema.parse(input);
    const ctx = await requireCtx();
    const items = await addChecklistItem(ctx, data.workspaceId, data.key, data.label);
    refreshWorkspacePages();
    return items;
  });
}

/** Rename a checklist item (B11); returns the fresh ordered list. */
export async function renameChecklistItemAction(input: unknown): Promise<ActionResult<ChecklistItemView[]>> {
  return runAction(async () => {
    const data = renameChecklistItemSchema.parse(input);
    const ctx = await requireCtx();
    const items = await renameChecklistItem(ctx, data.workspaceId, data.key, data.itemId, data.label);
    refreshWorkspacePages();
    return items;
  });
}

/** Check/uncheck a checklist item (B11); returns the fresh ordered list. */
export async function setChecklistItemDoneAction(input: unknown): Promise<ActionResult<ChecklistItemView[]>> {
  return runAction(async () => {
    const data = setChecklistItemDoneSchema.parse(input);
    const ctx = await requireCtx();
    const items = await setChecklistItemDone(ctx, data.workspaceId, data.key, data.itemId, data.done);
    refreshWorkspacePages();
    return items;
  });
}

/** Remove a checklist item (B11); returns the fresh ordered list. */
export async function removeChecklistItemAction(input: unknown): Promise<ActionResult<ChecklistItemView[]>> {
  return runAction(async () => {
    const data = removeChecklistItemSchema.parse(input);
    const ctx = await requireCtx();
    const items = await removeChecklistItem(ctx, data.workspaceId, data.key, data.itemId);
    refreshWorkspacePages();
    return items;
  });
}

/** Move a checklist item one step (B11); returns the fresh ordered list. */
export async function moveChecklistItemAction(input: unknown): Promise<ActionResult<ChecklistItemView[]>> {
  return runAction(async () => {
    const data = moveChecklistItemSchema.parse(input);
    const ctx = await requireCtx();
    const items = await moveChecklistItem(ctx, data.workspaceId, data.key, data.itemId, data.direction);
    refreshWorkspacePages();
    return items;
  });
}

/** Create an issue template in a project (B3; leads only, enforced in the service). */
export async function createIssueTemplateAction(input: unknown): Promise<ActionResult<IssueTemplateView>> {
  return runAction(async () => {
    const data = createIssueTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createIssueTemplate(ctx, data.workspaceId, data.projectKey, data);
    refreshWorkspacePages();
    return created;
  });
}

/** Update an issue template (B3). */
export async function updateIssueTemplateAction(input: unknown): Promise<ActionResult<IssueTemplateView>> {
  return runAction(async () => {
    const data = updateIssueTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateIssueTemplate(ctx, data.workspaceId, data.projectKey, data.templateId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Delete an issue template (B3). */
export async function deleteIssueTemplateAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteIssueTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const removed = await deleteIssueTemplate(ctx, data.workspaceId, data.projectKey, data.templateId);
    refreshWorkspacePages();
    return removed;
  });
}

/** Mark a template the default for its issue type in the project (B3). */
export async function setDefaultIssueTemplateAction(input: unknown): Promise<ActionResult<IssueTemplateView>> {
  return runAction(async () => {
    const data = setDefaultIssueTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await setDefaultIssueTemplate(ctx, data.workspaceId, data.projectKey, data.templateId);
    refreshWorkspacePages();
    return updated;
  });
}

export async function archiveIssueAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = archiveIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const archived = await archive(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return archived;
  });
}

export async function cloneIssueAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = watcherSchema.parse(input);
    const ctx = await requireCtx();
    const cloned = await cloneIssue(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return cloned;
  });
}

/** Move an issue (and its subtasks) to another project (A12b); returns the issue under its new key. */
export async function moveIssueAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = moveIssueSchema.parse(input);
    const ctx = await requireCtx();
    const moved = await moveIssue(ctx, data.workspaceId, data.key, data.targetProjectKey);
    refreshWorkspacePages();
    return moved.issue;
  });
}

/** Snapshot the current issues-list filters as a named baseline (D4). */
export async function createBaselineAction(input: unknown): Promise<ActionResult<BaselineView>> {
  return runAction(async () => {
    const data = createBaselineSchema.parse(input);
    const ctx = await requireCtx();
    const project = await projectService.getScoped(ctx, data.workspaceId, data.projectKey);
    const { filters } = await buildPageFilters(ctx, data.workspaceId, project.key, data.params, { jql: true });
    const created = await createBaseline(ctx, data.workspaceId, project.key, data.name, filters);
    refreshWorkspacePages();
    return created;
  });
}

/** Delete a baseline (D4). */
export async function deleteBaselineAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteBaselineSchema.parse(input);
    const ctx = await requireCtx();
    const removed = await deleteBaseline(ctx, data.workspaceId, data.projectKey, data.id);
    refreshWorkspacePages();
    return removed;
  });
}

export async function restoreIssueAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = watcherSchema.parse(input);
    const ctx = await requireCtx();
    const restored = await restoreIssue(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return restored;
  });
}

export async function setIssueWatcherAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = setWatcherSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:edit", { workspaceId: data.workspaceId });
    const updated = await setWatcher(ctx, data.workspaceId, data.key, data.userId, data.watching);
    refreshWorkspacePages();
    return updated;
  });
}

export async function toggleWatcherAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = watcherSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await toggleWatcher(ctx, data.workspaceId, data.key);
    revalidatePath("/w/[ws]/issues/[KEY-N]", "page");
    revalidatePath("/w/[ws]/p/[key]/board", "page");
    refreshWorkspacePages();
    return updated;
  });
}

export async function addIssueLabelAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = labelMutationSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await addLabel(ctx, data.workspaceId, data.key, data.labelId);
    refreshWorkspacePages();
    return updated;
  });
}

export async function removeIssueLabelAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = labelMutationSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await removeLabel(ctx, data.workspaceId, data.key, data.labelId);
    refreshWorkspacePages();
    return updated;
  });
}

export async function createIssueLinkAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = linkIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await linkIssue(ctx, data.workspaceId, data.key, data.targetKey, data.relation);
    refreshWorkspacePages();
    return updated;
  });
}

export async function removeIssueLinkAction(input: unknown): Promise<ActionResult<IssueDetail>> {
  return runAction(async () => {
    const data = unlinkIssueSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "issue:view", { workspaceId: data.workspaceId });
    const updated = await unlinkIssue(ctx, data.workspaceId, data.key, data.targetId, data.relation);
    refreshWorkspacePages();
    return updated;
  });
}

export async function searchLinkableIssuesAction(input: unknown): Promise<ActionResult<LinkableIssue[]>> {
  return runAction(async () => {
    const data = searchIssuesSchema.parse(input);
    const ctx = await requireCtx();
    return searchIssues(ctx, data.workspaceId, data.query);
  });
}
