/**
 * Which side of "now" a meeting is on, for the detail header lozenge.
 * Archived wins; otherwise the meeting's local calendar day decides, so a
 * timed meeting that already ended today still reads as "Today".
 */

export type MeetingTimeState = "upcoming" | "today" | "past" | "archived";

const dayOf = (value: Date | string): string => {
  const date = typeof value === "string" ? new Date(value) : value;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export function meetingTimeState(
  meeting: { meetingDate: string; startsAt: string | null; archivedAt: string | null },
  now: Date = new Date(),
): MeetingTimeState {
  if (meeting.archivedAt) return "archived";
  const day = meeting.startsAt ? dayOf(meeting.startsAt) : meeting.meetingDate;
  const today = dayOf(now);
  if (day > today) return "upcoming";
  if (day === today) return "today";
  return "past";
}
