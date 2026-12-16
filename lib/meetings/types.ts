export type MeetingAttendeeView = { id: string; name: string };

export type MeetingActionItemView = {
  id: string;
  label: string;
  /** The issue created from this item, once converted. */
  issue: { key: string; projectKey: string; number: number; title: string; category: "todo" | "doing" | "done" } | null;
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
  agenda: MeetingAgendaView | null;
  /** Why there is no agenda link: the page is inaccessible ("restricted") or archived/deleted ("missing", recreatable). */
  agendaState: "ok" | "restricted" | "missing";
  attendees: MeetingAttendeeView[];
  actionItemCount: number;
  openActionItemCount: number;
};

export type MeetingDetailView = MeetingListItemView & {
  /** Key of the project the meeting belongs to (routes use it to reject mismatched URLs). */
  projectKey: string;
  outcomes: string | null;
  actionItems: MeetingActionItemView[];
  createdBy: { id: string; name: string };
  updatedAt: string;
};
