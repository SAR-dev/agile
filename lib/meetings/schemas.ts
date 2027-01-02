import { z } from "zod";
import { plausibleDateSchema, projectKeySchema } from "@/lib/tickets/schemas";
import { spaceKeySchema } from "@/lib/wiki/schemas";
import { MAX_OCCURRENCES, RECURRENCE_FREQUENCIES } from "./recurrence";

const scope = z.object({ workspaceId: z.uuid() });

export const meetingKindSchema = z.enum(["standup", "planning", "retro", "review", "other"]);

/** Untrusted external URL (idea F): https only, bounded length; rendered as a plain link, never fetched. */
const videoUrlSchema = z
  .string()
  .trim()
  .max(500)
  .url()
  .refine((value) => {
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  }, "Video URL must be an https link")
  .nullable();

const meetingFieldSchema = z.object({
  /** Timed start as an ISO instant; when set, `meetingDate` is derived from it (idea F, option 1). */
  startsAt: z.iso.datetime().nullable().optional(),
  durationMinutes: z.number().int().min(5).max(480).nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  /** A place from the workspace's list; it replaces the free-text `location`. */
  placeId: z.uuid().nullable().optional(),
  videoUrl: videoUrlSchema.optional(),
  kind: meetingKindSchema.optional(),
});
const meetingScope = scope.extend({ meetingId: z.uuid() });

/** How a new meeting repeats: it ends on a date or after a number of meetings, never neither. */
const repeatSchema = z
  .object({
    frequency: z.enum(RECURRENCE_FREQUENCIES),
    until: z.iso.date().optional(),
    count: z.number().int().min(2).max(MAX_OCCURRENCES).optional(),
  })
  .refine((v) => Boolean(v.until) !== Boolean(v.count), { message: "Provide exactly one of until or count", path: ["until"] });

/** Which occurrences of a repeating meeting a change applies to. */
const seriesScopeSchema = z.enum(["this", "following"]).optional();

/** One page of the meeting list (`cursor` comes from the previous page; the server owns "today"). */
export const listMeetingsSchema = scope.extend({
  /** Optional project tag filter. */
  projectKey: projectKeySchema.optional(),
  scope: z.enum(["upcoming", "past"]),
  cursor: z.string().min(1).max(512).nullish(),
  includeArchived: z.boolean().optional(),
  /** Title search and kind filter run in the database, so paging stays consistent. */
  query: z.string().trim().max(200).optional(),
  kind: meetingKindSchema.optional(),
  placeId: z.uuid().optional(),
});

export const createMeetingSchema = scope.extend({
  /** Optional project tag; an untagged meeting is a workspace-level meeting. */
  projectKey: projectKeySchema.nullish(),
  /** Wiki space the agenda page is created in (spaces are workspace-owned). */
  spaceKey: spaceKeySchema,
  title: z.string().trim().min(1).max(255),
  /** Meeting day as an ISO calendar date; required unless `startsAt` is given. */
  meetingDate: z.iso.date().optional(),
  attendeeIds: z.array(z.uuid()).max(50).default([]),
  /** The meeting this one follows ("Create next"). */
  previousMeetingId: z.uuid().optional(),
  repeat: repeatSchema.optional(),
  ...meetingFieldSchema.shape,
});

export const updateMeetingSchema = meetingScope.extend({
  title: z.string().trim().min(1).max(255).optional(),
  meetingDate: z.iso.date().optional(),
  outcomes: z.string().max(10000).nullable().optional(),
  attendeeIds: z.array(z.uuid()).max(50).optional(),
  /** Change the project tag; `null` clears it. */
  projectKey: projectKeySchema.nullable().optional(),
  ...meetingFieldSchema.shape,
  /**
   * The `updatedAt` the caller last saw. When it no longer matches, the write is
   * refused with a conflict instead of silently overwriting someone else's edit.
   */
  expectedUpdatedAt: z.iso.datetime().optional(),
  seriesScope: seriesScopeSchema,
});

export const addActionItemSchema = meetingScope.extend({
  // Matches the ticket-title limit so one-click conversion never truncates.
  label: z.string().trim().min(1).max(255),
  assigneeId: z.uuid().nullable().optional(),
  dueDate: plausibleDateSchema("Due date must be a plausible year").optional(),
});

export const updateActionItemSchema = meetingScope.extend({
  actionItemId: z.uuid(),
  label: z.string().trim().min(1).max(255).optional(),
  assigneeId: z.uuid().nullable().optional(),
  dueDate: plausibleDateSchema("Due date must be a plausible year").optional(),
});

/** Reorder an action item one step (idea E; the non-drag fallback is the up/down buttons). */
export const setActionItemDoneSchema = meetingScope.extend({
  actionItemId: z.uuid(),
  done: z.boolean(),
});

/** Add the picked suggestions (ticket numbers of the meeting's own project) to its agenda page. */
export const addAgendaTopicsSchema = meetingScope.extend({
  ticketNumbers: z.array(z.number().int().min(1).max(999_999_999)).min(1).max(30),
  /** Required when the project is restricted: the page may be readable by people outside it. */
  confirmedAudience: z.boolean().optional(),
});

export const moveActionItemSchema = meetingScope.extend({
  actionItemId: z.uuid(),
  direction: z.enum(["up", "down"]),
});

/** Drop an action item above (`beforeId`) or below (`afterId`) another one (idea E drag-and-drop); exactly one is required. */
export const reorderActionItemSchema = meetingScope
  .extend({
    actionItemId: z.uuid(),
    beforeId: z.uuid().optional(),
    afterId: z.uuid().optional(),
  })
  .refine((v) => Boolean(v.beforeId) !== Boolean(v.afterId), { message: "Provide exactly one of beforeId or afterId", path: ["beforeId"] });

/** Soft-archive a meeting (idea I). */
export const archiveMeetingSchema = meetingScope.extend({ seriesScope: seriesScopeSchema });

/** Restore an archived meeting (idea I). */
export const restoreMeetingSchema = meetingScope.extend({});

export const deleteActionItemSchema = meetingScope.extend({
  actionItemId: z.uuid(),
});

export const createTicketFromActionItemSchema = meetingScope.extend({
  actionItemId: z.uuid(),
  /** Target project when the meeting is untagged; a tagged meeting always converts into its own project. */
  projectKey: projectKeySchema.optional(),
});

/** Recreate a missing/archived agenda page (in the chosen space) and relink the meeting. */
export const recreateAgendaSchema = meetingScope.extend({
  spaceKey: spaceKeySchema,
});

export type ListMeetingsInput = z.infer<typeof listMeetingsSchema>;
export type AddAgendaTopicsInput = z.infer<typeof addAgendaTopicsSchema>;
export type CreateMeetingInput = z.infer<typeof createMeetingSchema>;
export type UpdateMeetingInput = z.infer<typeof updateMeetingSchema>;
export type AddActionItemInput = z.infer<typeof addActionItemSchema>;
export type UpdateActionItemInput = z.infer<typeof updateActionItemSchema>;
export type DeleteActionItemInput = z.infer<typeof deleteActionItemSchema>;
export type CreateTicketFromActionItemInput = z.infer<typeof createTicketFromActionItemSchema>;
export type RecreateAgendaInput = z.infer<typeof recreateAgendaSchema>;
export type ReorderActionItemInput = z.infer<typeof reorderActionItemSchema>;
export type MoveActionItemInput = z.infer<typeof moveActionItemSchema>;
export type ArchiveMeetingInput = z.infer<typeof archiveMeetingSchema>;
export type RestoreMeetingInput = z.infer<typeof restoreMeetingSchema>;
