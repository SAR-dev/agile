import { z } from "zod";
import { projectKeySchema } from "@/lib/issues/schemas";
import { spaceKeySchema } from "@/lib/wiki/schemas";

const scope = z.object({ workspaceId: z.uuid() });
const meetingScope = scope.extend({ meetingId: z.uuid() });

/** One page of the meeting list (`cursor` comes from the previous page; the server owns "today"). */
export const listMeetingsSchema = scope.extend({
  projectKey: projectKeySchema,
  scope: z.enum(["upcoming", "past"]),
  cursor: z.string().min(1).max(512).nullish(),
});

export const createMeetingSchema = scope.extend({
  projectKey: projectKeySchema,
  /** Wiki space the agenda page is created in (spaces are workspace-owned). */
  spaceKey: spaceKeySchema,
  title: z.string().trim().min(1).max(255),
  /** Meeting day as an ISO calendar date. */
  meetingDate: z.iso.date(),
  attendeeIds: z.array(z.uuid()).max(50).default([]),
});

export const updateMeetingSchema = meetingScope.extend({
  title: z.string().trim().min(1).max(255).optional(),
  meetingDate: z.iso.date().optional(),
  outcomes: z.string().max(10000).nullable().optional(),
  attendeeIds: z.array(z.uuid()).max(50).optional(),
  /**
   * The `updatedAt` the caller last saw. When it no longer matches, the write is
   * refused with a conflict instead of silently overwriting someone else's edit.
   */
  expectedUpdatedAt: z.iso.datetime().optional(),
});

export const addActionItemSchema = meetingScope.extend({
  // Matches the issue-title limit so one-click conversion never truncates.
  label: z.string().trim().min(1).max(255),
});

export const updateActionItemSchema = meetingScope.extend({
  actionItemId: z.uuid(),
  label: z.string().trim().min(1).max(255),
});

export const deleteActionItemSchema = meetingScope.extend({
  actionItemId: z.uuid(),
});

export const createIssueFromActionItemSchema = meetingScope.extend({
  actionItemId: z.uuid(),
});

/** Recreate a missing/archived agenda page (in the chosen space) and relink the meeting. */
export const recreateAgendaSchema = meetingScope.extend({
  spaceKey: spaceKeySchema,
});

export type ListMeetingsInput = z.infer<typeof listMeetingsSchema>;
export type CreateMeetingInput = z.infer<typeof createMeetingSchema>;
export type UpdateMeetingInput = z.infer<typeof updateMeetingSchema>;
export type AddActionItemInput = z.infer<typeof addActionItemSchema>;
export type UpdateActionItemInput = z.infer<typeof updateActionItemSchema>;
export type DeleteActionItemInput = z.infer<typeof deleteActionItemSchema>;
export type CreateIssueFromActionItemInput = z.infer<typeof createIssueFromActionItemSchema>;
export type RecreateAgendaInput = z.infer<typeof recreateAgendaSchema>;
