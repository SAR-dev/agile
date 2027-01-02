import type { MeetingListItemView } from "@/lib/meetings/types";

export type DemoActionItem = { id: string; label: string; createdKey?: string; assignee?: string; due?: string };

/** A list row plus what the reading view shows beyond it. */
export type DemoMeeting = MeetingListItemView & {
  outcomes: string | null;
  actionItems: DemoActionItem[];
  createdBy: { id: string; name: string };
  updatedAt: string;
};

export const DEMO_MEETING_PEOPLE = [
  { id: "u1", name: "Rafi Sayed" },
  { id: "u2", name: "Ana Novak" },
  { id: "u3", name: "Kenji Tanaka" },
];

/** The day `offset` days from an ISO date, by calendar arithmetic. */
function shiftDay(iso: string, offset: number): string {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

/**
 * Showcase meetings dated relative to `today`, so Today, Tomorrow, Upcoming
 * and Past always show. Times are UTC and the demos render in UTC.
 */
export function demoMeetings(today: string): DemoMeeting[] {
  const base = {
    agenda: null,
    agendaState: "ok" as const,
    projectKey: null,
    projectName: null,
    archivedAt: null,
    createdBy: DEMO_MEETING_PEOPLE[0] as { id: string; name: string },
    updatedAt: `${today}T08:00:00.000Z`,
  };
  const at = (offset: number, time: string) => ({
    meetingDate: shiftDay(today, offset),
    startsAt: `${shiftDay(today, offset)}T${time}:00.000Z`,
  });
  return [
    {
      ...base,
      ...at(0, "10:00"),
      id: "m1",
      title: "Sprint planning",
      durationMinutes: 60,
      location: "Room 4B",
      place: null,
      videoUrl: "https://us02web.zoom.us/j/84123456789",
      kind: "planning",
      attendees: DEMO_MEETING_PEOPLE,
      actionItemCount: 2,
      openActionItemCount: 1,
      attachmentCount: 2,
      outcomes: "ENG-42 moves to Ana this sprint.\nOnboarding copy ships with v1.3.",
      actionItems: [
        { id: "a1", label: "Draft migration notes for the session fix", assignee: "Ana Novak", due: shiftDay(today, 2) },
        { id: "a2", label: "Book design review for onboarding", createdKey: "ENG-106" },
      ],
    },
    {
      ...base,
      ...at(0, "15:30"),
      id: "m2",
      title: "Daily standup",
      durationMinutes: 15,
      location: null,
      place: null,
      videoUrl: "https://meet.google.com/abc-defg-hij",
      kind: "standup",
      attendees: DEMO_MEETING_PEOPLE.slice(0, 2),
      actionItemCount: 0,
      openActionItemCount: 0,
      attachmentCount: 0,
      outcomes: null,
      actionItems: [],
    },
    {
      ...base,
      ...at(1, "14:00"),
      id: "m3",
      title: "Release check-in",
      durationMinutes: 30,
      location: null,
      place: null,
      videoUrl: "https://teams.microsoft.com/l/meetup-join/19%3ameeting",
      kind: "review",
      attendees: DEMO_MEETING_PEOPLE.slice(1),
      actionItemCount: 1,
      openActionItemCount: 1,
      attachmentCount: 0,
      outcomes: null,
      actionItems: [{ id: "a3", label: "Write the v1.3 announcement post" }],
    },
    {
      ...base,
      meetingDate: shiftDay(today, 5),
      startsAt: null,
      id: "m4",
      title: "Quarterly offsite",
      durationMinutes: null,
      location: "Harbour Hotel",
      place: null,
      videoUrl: null,
      kind: "other",
      attendees: [...DEMO_MEETING_PEOPLE, { id: "u4", name: "Mia Chen" }, { id: "u5", name: "Leo Park" }],
      actionItemCount: 0,
      openActionItemCount: 0,
      attachmentCount: 1,
      outcomes: null,
      actionItems: [],
    },
    {
      ...base,
      ...at(-3, "16:00"),
      id: "m5",
      title: "Sprint 23 retro",
      durationMinutes: 45,
      location: null,
      place: null,
      videoUrl: "https://example.com/rooms/retro",
      kind: "retro",
      attendees: DEMO_MEETING_PEOPLE,
      actionItemCount: 3,
      openActionItemCount: 0,
      attachmentCount: 0,
      outcomes: "Keep the demo day. Cut the Friday status meeting.",
      actionItems: [{ id: "a4", label: "Cancel the Friday status meeting", createdKey: "ENG-101" }],
    },
    {
      ...base,
      ...at(-9, "11:00"),
      id: "m6",
      title: "Backlog grooming",
      archivedAt: `${shiftDay(today, -8)}T09:00:00.000Z`,
      durationMinutes: 60,
      location: null,
      place: null,
      videoUrl: null,
      kind: "planning",
      attendees: DEMO_MEETING_PEOPLE.slice(0, 2),
      actionItemCount: 0,
      openActionItemCount: 0,
      attachmentCount: 0,
      outcomes: null,
      actionItems: [],
    },
  ];
}
