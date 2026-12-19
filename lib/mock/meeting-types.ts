export interface Meeting {
  id: string;
  workspaceId: string;
  projectKey: string;
  title: string;
  meetingDate: string;
  agenda: { pageId: string; spaceKey: string; title: string; canEdit: boolean } | null;
  agendaState: "ok" | "restricted" | "missing";
  startsAt: string | null;
  durationMinutes: number | null;
  location: string | null;
  videoUrl: string | null;
  kind: "standup" | "planning" | "retro" | "review" | "other";
  archivedAt: string | null;
  attendees: { id: string; name: string }[];
  actionItemCount: number;
  openActionItemCount: number;
  /** Ready files attached to the meeting. */
  attachmentCount: number;
}
