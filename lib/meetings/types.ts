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
  attendees: MeetingAttendeeView[];
  actionItemCount: number;
  openActionItemCount: number;
};

export type MeetingDetailView = MeetingListItemView & {
  outcomes: string | null;
  actionItems: MeetingActionItemView[];
  createdBy: { id: string; name: string };
  updatedAt: string;
};
