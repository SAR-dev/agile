export interface Meeting {
  id: string;
  workspaceId: string;
  /** Optional project tag (display and filter only); null for an untagged workspace meeting. */
  projectKey: string | null;
  title: string;
  meetingDate: string;
  agenda: { pageId: string; spaceKey: string; title: string; canEdit: boolean } | null;
  agendaState: "ok" | "restricted" | "missing";
  startsAt: string | null;
  durationMinutes: number | null;
  location: string | null;
  place: { id: string; name: string; archived: boolean } | null;
  videoUrl: string | null;
  kind: "standup" | "planning" | "retro" | "review" | "other";
  archivedAt: string | null;
  attendees: { id: string; name: string }[];
  actionItemCount: number;
  openActionItemCount: number;
  /** Ready files attached to the meeting. */
  attachmentCount: number;
}
