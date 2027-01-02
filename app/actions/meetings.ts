"use server";

import { getLocale } from "next-intl/server";
import type { ActionResult } from "@/lib/action-result";
import { getUserTimeZone } from "@/lib/auth/user";
import { todayISO } from "@/lib/format/date";
import {
  addActionItemSchema,
  addAgendaTopicsSchema,
  archiveMeetingSchema,
  createMeetingSchema,
  createTicketFromActionItemSchema,
  deleteActionItemSchema,
  listMeetingsSchema,
  moveActionItemSchema,
  recreateAgendaSchema,
  reorderActionItemSchema,
  restoreMeetingSchema,
  setActionItemDoneSchema,
  updateActionItemSchema,
  updateMeetingSchema,
} from "@/lib/meetings/schemas";
import {
  addActionItem,
  addAgendaTopics,
  archiveMeeting,
  createMeeting,
  createTicketFromActionItem,
  deleteActionItem,
  listMeetings,
  moveActionItem,
  recreateAgendaPage,
  reorderActionItem,
  restoreMeeting,
  setActionItemDone,
  updateActionItem,
  updateMeeting,
} from "@/lib/meetings/service";
import type { MeetingConversionResult, MeetingDetailView, MeetingListPage, MeetingUpdateResult } from "@/lib/meetings/types";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

/** Load one more page of the workspace's meetings (optionally one project tag) (the cursor pins the upcoming/past split of the first page). */
export async function listMeetingsAction(input: unknown): Promise<ActionResult<MeetingListPage>> {
  return runAction(async () => {
    const data = listMeetingsSchema.parse(input);
    const ctx = await requireCtx();
    const today = todayISO(await getUserTimeZone(ctx.userId));
    return listMeetings(ctx, data.workspaceId, {
      scope: data.scope,
      projectKey: data.projectKey,
      today,
      cursor: data.cursor,
      includeArchived: data.includeArchived,
      query: data.query,
      kind: data.kind,
      placeId: data.placeId,
    });
  });
}

/** Create a workspace meeting (and its agenda wiki page), optionally tagged with a project. */
export async function createMeetingAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = createMeetingSchema.parse(input);
    const ctx = await requireCtx();
    const locale = await getLocale().catch(() => "en");
    const created = await createMeeting(ctx, data.workspaceId, data, locale, {
      timeZone: await getUserTimeZone(ctx.userId).catch(() => "UTC"),
    });
    refreshWorkspacePages();
    return created;
  });
}

/** Update a meeting's title/date/outcomes/attendees/project tag; `agendaSynced` is false when the agenda page could not follow a rename/reschedule. */
export async function updateMeetingAction(input: unknown): Promise<ActionResult<MeetingUpdateResult>> {
  return runAction(async () => {
    const data = updateMeetingSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateMeeting(ctx, data.workspaceId, data, {
      timeZone: await getUserTimeZone(ctx.userId).catch(() => "UTC"),
    });
    refreshWorkspacePages();
    return updated;
  });
}

/** Append an action item to a meeting. */
export async function addActionItemAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = addActionItemSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await addActionItem(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Edit the label of an open (not yet converted) action item. */
export async function updateActionItemAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = updateActionItemSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateActionItem(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Remove an open (not yet converted) action item. */
export async function deleteActionItemAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = deleteActionItemSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await deleteActionItem(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Tick an open action item off, or reopen it. */
export async function setActionItemDoneAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = setActionItemDoneSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await setActionItemDone(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Publish the picked suggested tickets as links in the meeting's agenda page. */
export async function addAgendaTopicsAction(input: unknown): Promise<ActionResult<{ added: number; conflict: boolean }>> {
  return runAction(async () => {
    const data = addAgendaTopicsSchema.parse(input);
    const ctx = await requireCtx();
    const result = await addAgendaTopics(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return result;
  });
}

/** Recreate a missing/archived agenda page and relink the meeting to it. */
export async function recreateAgendaAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = recreateAgendaSchema.parse(input);
    const ctx = await requireCtx();
    const locale = await getLocale().catch(() => "en");
    const updated = await recreateAgendaPage(ctx, data.workspaceId, data, locale);
    refreshWorkspacePages();
    return updated;
  });
}

/** Move an open action item one step up or down (idea E). */
export async function moveActionItemAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = moveActionItemSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await moveActionItem(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Drop an open action item above/below another one (idea E drag-and-drop). */
export async function reorderActionItemAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = reorderActionItemSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await reorderActionItem(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Soft-archive a meeting (creator or workspace owner only). */
export async function archiveMeetingAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = archiveMeetingSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await archiveMeeting(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Restore an archived meeting. Same gate as archive. */
export async function restoreMeetingAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = restoreMeetingSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await restoreMeeting(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}

/** Convert an action item into an ticket in the meeting's project tag, or in the chosen project for an untagged meeting (idempotent). */
export async function createTicketFromActionItemAction(input: unknown): Promise<ActionResult<MeetingConversionResult>> {
  return runAction(async () => {
    const data = createTicketFromActionItemSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await createTicketFromActionItem(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}
