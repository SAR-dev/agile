import type { AttachmentView } from "@/lib/attachments/types";
import type { MeetingPlaceView } from "@/lib/places/types";
import type { RecurrenceFrequency } from "./recurrence";

export type MeetingAttendeeView = { id: string; name: string; avatarUrl?: string | null };

/** Meeting kind (idea F): a closed Zod enum over a plain text column. */
export type MeetingKind = "standup" | "planning" | "retro" | "review" | "other";

/** Every kind, in form/list order. */
export const MEETING_KINDS = ["standup", "planning", "retro", "review", "other"] as const satisfies readonly MeetingKind[];

export type MeetingActionItemView = {
  id: string;
  label: string;
  /** Assignee carried onto the created ticket (idea E), once set. */
  assignee: { id: string; name: string; avatarUrl?: string | null } | null;
  dueDate: string | null;
  rank: string;
  /** The ticket created from this item, once converted. */
  /** A ticket exists but the viewer may not see its project; `ticket` is null. */
  ticketHidden: boolean;
  /** Ticked off by hand (unconverted items only). */
  completed?: boolean;
  /** Copied into the next meeting: read-only here and not counted. */
  carriedOver?: boolean;
  ticket: { key: string; projectKey: string; number: number; title: string; category: "todo" | "doing" | "done" } | null;
};

export type MeetingAgendaView = {
  pageId: string;
  spaceKey: string;
  title: string;
  /** The viewer may edit the agenda page (space/page edit access). */
  canEdit: boolean;
};

export type MeetingListItemView = {
  id: string;
  title: string;
  meetingDate: string;
  /** Optional project tag (a filter and the default conversion target, never an access boundary). */
  projectKey: string | null;
  projectName: string | null;
  agenda: MeetingAgendaView | null;
  /** Why there is no agenda link: the page is inaccessible ("restricted") or archived/deleted ("missing", recreatable). */
  agendaState: "ok" | "restricted" | "missing";
  /** Timed start (ISO instant) or null for an all-day meeting (idea F). */
  startsAt: string | null;
  durationMinutes: number | null;
  /** Free-text location; null when the meeting is in a listed place. */
  location: string | null;
  place: MeetingPlaceView | null;
  videoUrl: string | null;
  kind: MeetingKind;
  archivedAt: string | null;
  attendees: MeetingAttendeeView[];
  actionItemCount: number;
  openActionItemCount: number;
  /** Ready files attached to the meeting. */
  attachmentCount: number;
};

export type MeetingSeriesLink = { id: string; title: string; meetingDate: string };
export type MeetingSeriesView = { previous: (MeetingSeriesLink & { outcomes?: string | null }) | null; next: MeetingSeriesLink | null };

export type MeetingDetailView = MeetingListItemView & {
  /** Set on an occurrence of a repeating meeting. */
  recurrence?: { frequency: RecurrenceFrequency } | null;
  /** Neighbours in a "Create next" chain, or in a repeating series. */
  series?: MeetingSeriesView;
  outcomes: string | null;
  actionItems: MeetingActionItemView[];
  /** Ready files, oldest first. Viewing is open to anyone who can see the meeting; the page decides who may add or remove. */
  attachments: AttachmentView[];
  createdBy: { id: string; name: string };
  updatedAt: string;
};

/** Which side of "today" a meeting list page covers. */
export type MeetingScope = "upcoming" | "past";

/** One page of the meeting list; `nextCursor` is null on the last page. */
export type MeetingListPage = { items: MeetingListItemView[]; nextCursor: string | null };

/** `updateMeeting` result: `agendaSynced` is false when the agenda page could not be brought in step with a rename/reschedule. */
export type MeetingUpdateResult = MeetingDetailView & { agendaSynced: boolean };

/** `createTicketFromActionItem` result: `assigneeDropped` when the item's assignee was no longer eligible at conversion. */
export type MeetingConversionResult = MeetingDetailView & { assigneeDropped?: boolean };

export type SuggestedTopic = { number: number; key: string; title: string };

/** Tickets offered as agenda topics of a project-tagged meeting. */
export type AgendaSuggestionsView = {
  /** The project is restricted, so the agenda page may reach people who cannot see its tickets. */
  widerAudience: boolean;
  blocked: SuggestedTopic[];
  overdue: SuggestedTopic[];
  done: SuggestedTopic[];
};
