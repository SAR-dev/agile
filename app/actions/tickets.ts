"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { assertCan } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { type BaselineView, createBaseline, deleteBaseline } from "@/lib/tickets/baselines";
import { type BulkTicketResult, bulkUpdateTickets } from "@/lib/tickets/bulk";
import {
  addChecklistItem,
  moveChecklistItem,
  removeChecklistItem,
  renameChecklistItem,
  setChecklistItemDone,
} from "@/lib/tickets/checklists";
import { cloneTicket } from "@/lib/tickets/clone";
import { create } from "@/lib/tickets/create";
import { linkTicket, searchTickets, unlinkTicket } from "@/lib/tickets/links";
import { moveTicket } from "@/lib/tickets/move";
import { createTicketOptions } from "@/lib/tickets/options";
import { buildPageFilters, toTicketListRow } from "@/lib/tickets/page-filters";
import { parseTicketSort, TICKET_SORTS } from "@/lib/tickets/pagination";
import { countTickets, listTicketsPage } from "@/lib/tickets/read-model";
import { type RescheduleResult, rescheduleTicket } from "@/lib/tickets/reschedule";
import {
  deleteSavedFilter,
  listSavedFilters,
  type SavedFilterView,
  saveSavedFilter,
  setSavedFilterShared,
} from "@/lib/tickets/saved-filters";
import {
  addChecklistItemSchema,
  addWorklogSchema,
  archiveTicketSchema,
  bulkUpdateTicketsSchema,
  createBaselineSchema,
  createTicketOptionsSchema,
  createTicketSchema,
  createTicketTemplateSchema,
  deleteBaselineSchema,
  deleteSavedFilterSchema,
  deleteTicketTemplateSchema,
  deleteWorklogSchema,
  labelMutationSchema,
  linkTicketSchema,
  listSavedFiltersSchema,
  moveChecklistItemSchema,
  moveTicketSchema,
  removeChecklistItemSchema,
  renameChecklistItemSchema,
  rescheduleTicketSchema,
  saveSavedFilterSchema,
  searchTicketsSchema,
  setChecklistItemDoneSchema,
  setDefaultTicketTemplateSchema,
  setSavedFilterSharedSchema,
  setStatusSchema,
  setWatcherSchema,
  ticketKeySchema,
  unlinkTicketSchema,
  updateTicketSchema,
  updateTicketTemplateSchema,
  watcherSchema,
} from "@/lib/tickets/schemas";
import {
  createTicketTemplate,
  deleteTicketTemplate,
  setDefaultTicketTemplate,
  type TicketTemplateView,
  updateTicketTemplate,
} from "@/lib/tickets/templates";
import { acceptTriage, declineTriage, mergeTriageDuplicate, snoozeTriage } from "@/lib/tickets/triage";
import type { ChecklistItemView, CreateTicketOptions, LinkableTicket, TicketDetail } from "@/lib/tickets/types";
import { addLabel, archive, removeLabel, restoreTicket, setStatus, setWatcher, toggleWatcher, update } from "@/lib/tickets/update";
import { getTicketViewData, type TicketViewData } from "@/lib/tickets/view-data";
import { addWorklog, deleteWorklog, type WorklogView } from "@/lib/tickets/worklogs";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

const ticketViewSchema = z.object({
  workspaceId: z.uuid(),
  key: ticketKeySchema,
  commentId: z.uuid().optional(),
  mode: z.enum(["page", "panel"]).optional(),
});

/** Bulk update across selected tickets of one project (A5); results are per ticket. */
export async function bulkUpdateTicketsAction(input: unknown): Promise<ActionResult<BulkTicketResult[]>> {
  return runAction(async () => {
    const data = bulkUpdateTicketsSchema.parse(input);
    const ctx = await requireCtx();
    const results = await bulkUpdateTickets(ctx, data.workspaceId, data.projectKey, data.keys, data.change);
    refreshWorkspacePages();
    return results;
  });
}

/**
 * One loader for both containers: the full page loads it during render, the side
 * sheet loads it on open. Same data, same component, no drift.
 */
export async function getTicketViewAction(input: unknown): Promise<ActionResult<TicketViewData>> {
  return runAction(async () => {
    const data = ticketViewSchema.parse(input);
    const ctx = await requireCtx();
    return getTicketViewData(ctx, data.workspaceId, data.key, { commentId: data.commentId, mode: data.mode });
  });
}

const ticketsPageSchema = z.object({
  workspaceId: z.uuid(),
  projectKey: z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/),
  params: z.record(z.string(), z.string()).refine((value) => Object.keys(value).length <= 30, "too many params"),
  cursor: z.string().max(2000).nullable().optional(),
  sort: z.enum(TICKET_SORTS).optional(),
});

export type TicketsPageResult = {
  rows: ReturnType<typeof toTicketListRow>[];
  nextCursor: string | null;
  total: number;
};

/** Next cursor page for the tickets list load-more (A2b); filters rebuilt server-side from the same params. */
export async function listTicketsPageAction(input: unknown): Promise<ActionResult<TicketsPageResult>> {
  return runAction(async () => {
    const data = ticketsPageSchema.parse(input);
    const ctx = await requireCtx();
    const project = await projectService.getScoped(ctx, data.workspaceId, data.projectKey);
    const { filters } = await buildPageFilters(ctx, data.workspaceId, project.key, data.params);
    const sort = parseTicketSort(data.sort ?? data.params.sort);
    const pageFilters = { ...filters, sort, cursor: data.cursor ?? undefined, limit: 50 };
    const [page, total] = await Promise.all([
      listTicketsPage(ctx, data.workspaceId, project.key, pageFilters),
      countTickets(ctx, data.workspaceId, project.key, pageFilters),
    ]);
    const locale = await getLocale().catch(() => "en");
    return { rows: page.items.map((ticket) => toTicketListRow(ticket, locale)), nextCursor: page.nextCursor, total };
  });
}

const triageKeySchema = z.object({ workspaceId: z.uuid(), key: ticketKeySchema });
const triageMergeSchema = triageKeySchema.extend({ targetKey: ticketKeySchema });
const triageSnoozeSchema = triageKeySchema.extend({ until: z.iso.datetime().nullable() });

/** Accept a triage ticket into the project (B1). */
export async function acceptTriageAction(input: unknown) {
  return runAction(async () => {
    const data = triageKeySchema.parse(input);
    const ctx = await requireCtx();
    const accepted = await acceptTriage(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return accepted;
  });
}

/** Decline a triage ticket (archives it; restorable from trash). */
export async function declineTriageAction(input: unknown): Promise<ActionResult<{ id: string; key: string }>> {
  return runAction(async () => {
    const data = triageKeySchema.parse(input);
    const ctx = await requireCtx();
    const declined = await declineTriage(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return declined;
  });
}

/** Merge a triage ticket into an existing ticket as a duplicate, then archive it. */
export async function mergeTriageAction(input: unknown): Promise<ActionResult<{ sourceKey: string; targetKey: string }>> {
  return runAction(async () => {
    const data = triageMergeSchema.parse(input);
    const ctx = await requireCtx();
    const merged = await mergeTriageDuplicate(ctx, data.workspaceId, data.key, data.targetKey);
    refreshWorkspacePages();
    return merged;
  });
}

/** Snooze a queued triage ticket until an instant (or unsnooze with null). */
export async function snoozeTriageAction(input: unknown) {
  return runAction(async () => {
    const data = triageSnoozeSchema.parse(input);
    const ctx = await requireCtx();
    return snoozeTriage(ctx, data.workspaceId, data.key, data.until);
  });
}

/** Members, sprints, labels and parents for the create dialog; refetched on open. */
export async function createTicketOptionsAction(input: unknown): Promise<ActionResult<CreateTicketOptions>> {
  return runAction(async () => {
    const data = createTicketOptionsSchema.parse(input);
    const ctx = await requireCtx();
    return createTicketOptions(ctx, data.workspaceId, data.projectKey);
  });
}

export async function createTicketAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = createTicketSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:create", { workspaceId: data.workspaceId });
    const created = await create(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateTicketAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = updateTicketSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:view", { workspaceId: data.workspaceId });
    const updated = await update(ctx, data.workspaceId, data.key, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function setTicketStatusAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = setStatusSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:view", { workspaceId: data.workspaceId });
    const updated = await setStatus(ctx, data.workspaceId, data.key, data.status, { confirmBlocked: data.confirmBlocked });
    refreshWorkspacePages();
    return updated;
  });
}

/** Drag-to-reschedule a Gantt bar (moved ticket + shifted successors, one transaction). */
export async function rescheduleTicketAction(input: unknown): Promise<ActionResult<RescheduleResult>> {
  return runAction(async () => {
    const data = rescheduleTicketSchema.parse(input);
    const ctx = await requireCtx();
    const result = await rescheduleTicket(ctx, data.workspaceId, data.key, data);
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

/** Create an ticket template in a project (B3; leads only, enforced in the service). */
export async function createTicketTemplateAction(input: unknown): Promise<ActionResult<TicketTemplateView>> {
  return runAction(async () => {
    const data = createTicketTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createTicketTemplate(ctx, data.workspaceId, data.projectKey, data);
    refreshWorkspacePages();
    return created;
  });
}

/** Update an ticket template (B3). */
export async function updateTicketTemplateAction(input: unknown): Promise<ActionResult<TicketTemplateView>> {
  return runAction(async () => {
    const data = updateTicketTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateTicketTemplate(ctx, data.workspaceId, data.projectKey, data.templateId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Delete an ticket template (B3). */
export async function deleteTicketTemplateAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = deleteTicketTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const removed = await deleteTicketTemplate(ctx, data.workspaceId, data.projectKey, data.templateId);
    refreshWorkspacePages();
    return removed;
  });
}

/** Mark a template the default for its ticket type in the project (B3). */
export async function setDefaultTicketTemplateAction(input: unknown): Promise<ActionResult<TicketTemplateView>> {
  return runAction(async () => {
    const data = setDefaultTicketTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await setDefaultTicketTemplate(ctx, data.workspaceId, data.projectKey, data.templateId);
    refreshWorkspacePages();
    return updated;
  });
}

export async function archiveTicketAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = archiveTicketSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:view", { workspaceId: data.workspaceId });
    const archived = await archive(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return archived;
  });
}

export async function cloneTicketAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = watcherSchema.parse(input);
    const ctx = await requireCtx();
    const cloned = await cloneTicket(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return cloned;
  });
}

/** Move an ticket (and its subtasks) to another project (A12b); returns the ticket under its new key. */
export async function moveTicketAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = moveTicketSchema.parse(input);
    const ctx = await requireCtx();
    const moved = await moveTicket(ctx, data.workspaceId, data.key, data.targetProjectKey);
    refreshWorkspacePages();
    return moved.ticket;
  });
}

/** Snapshot the current tickets-list filters as a named baseline (D4). */
export async function createBaselineAction(input: unknown): Promise<ActionResult<BaselineView>> {
  return runAction(async () => {
    const data = createBaselineSchema.parse(input);
    const ctx = await requireCtx();
    const project = await projectService.getScoped(ctx, data.workspaceId, data.projectKey);
    const { filters } = await buildPageFilters(ctx, data.workspaceId, project.key, data.params);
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

export async function restoreTicketAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = watcherSchema.parse(input);
    const ctx = await requireCtx();
    const restored = await restoreTicket(ctx, data.workspaceId, data.key);
    refreshWorkspacePages();
    return restored;
  });
}

export async function setTicketWatcherAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = setWatcherSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:edit", { workspaceId: data.workspaceId });
    const updated = await setWatcher(ctx, data.workspaceId, data.key, data.userId, data.watching);
    refreshWorkspacePages();
    return updated;
  });
}

export async function toggleWatcherAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = watcherSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:view", { workspaceId: data.workspaceId });
    const updated = await toggleWatcher(ctx, data.workspaceId, data.key);
    revalidatePath("/w/[ws]/tickets/[KEY-N]", "page");
    revalidatePath("/w/[ws]/p/[key]/board", "page");
    refreshWorkspacePages();
    return updated;
  });
}

export async function addTicketLabelAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = labelMutationSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:view", { workspaceId: data.workspaceId });
    const updated = await addLabel(ctx, data.workspaceId, data.key, data.labelId);
    refreshWorkspacePages();
    return updated;
  });
}

export async function removeTicketLabelAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = labelMutationSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:view", { workspaceId: data.workspaceId });
    const updated = await removeLabel(ctx, data.workspaceId, data.key, data.labelId);
    refreshWorkspacePages();
    return updated;
  });
}

export async function createTicketLinkAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = linkTicketSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:view", { workspaceId: data.workspaceId });
    const updated = await linkTicket(ctx, data.workspaceId, data.key, data.targetKey, data.relation);
    refreshWorkspacePages();
    return updated;
  });
}

export async function removeTicketLinkAction(input: unknown): Promise<ActionResult<TicketDetail>> {
  return runAction(async () => {
    const data = unlinkTicketSchema.parse(input);
    const ctx = await requireCtx();
    assertCan(ctx, "ticket:view", { workspaceId: data.workspaceId });
    const updated = await unlinkTicket(ctx, data.workspaceId, data.key, data.targetId, data.relation);
    refreshWorkspacePages();
    return updated;
  });
}

export async function searchLinkableTicketsAction(input: unknown): Promise<ActionResult<LinkableTicket[]>> {
  return runAction(async () => {
    const data = searchTicketsSchema.parse(input);
    const ctx = await requireCtx();
    return searchTickets(ctx, data.workspaceId, data.query);
  });
}
