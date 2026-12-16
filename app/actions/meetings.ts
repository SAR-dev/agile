"use server";

import { getLocale } from "next-intl/server";
import type { ActionResult } from "@/lib/action-result";
import {
  addActionItemSchema,
  createIssueFromActionItemSchema,
  createMeetingSchema,
  deleteActionItemSchema,
  recreateAgendaSchema,
  updateActionItemSchema,
  updateMeetingSchema,
} from "@/lib/meetings/schemas";
import {
  addActionItem,
  createIssueFromActionItem,
  createMeeting,
  deleteActionItem,
  recreateAgendaPage,
  updateActionItem,
  updateMeeting,
} from "@/lib/meetings/service";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

/** Create a meeting (and its agenda wiki page) in a project. */
export async function createMeetingAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = createMeetingSchema.parse(input);
    const ctx = await requireCtx();
    const locale = await getLocale().catch(() => "en");
    const created = await createMeeting(ctx, data.workspaceId, data, locale);
    refreshWorkspacePages();
    return created;
  });
}

/** Update a meeting's title/date/outcomes/attendees. */
export async function updateMeetingAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = updateMeetingSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateMeeting(ctx, data.workspaceId, data);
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

/** Convert an action item into an issue in the meeting's project (idempotent). */
export async function createIssueFromActionItemAction(input: unknown): Promise<ActionResult<MeetingDetailView>> {
  return runAction(async () => {
    const data = createIssueFromActionItemSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await createIssueFromActionItem(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return updated;
  });
}
