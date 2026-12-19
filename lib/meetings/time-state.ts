/**
 * Which side of "now" a meeting is on, for the detail header lozenge.
 * Archived wins; otherwise the meeting's local calendar day decides, so a
 * timed meeting that already ended today still reads as "Today".
 */

export type MeetingTimeState = "upcoming" | "today" | "past" | "archived";

/** Calendar day (`YYYY-MM-DD`) of an instant in `timeZone`, or in the runtime's zone when none is given. */
const dayOf = (value: Date | string, timeZone?: string): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    typeof value === "string" ? new Date(value) : value,
  );

export function meetingTimeState(
  meeting: { meetingDate: string; startsAt: string | null; archivedAt: string | null },
  now: Date = new Date(),
  /** The viewer's saved time zone, so server and browser agree on "today". */
  timeZone?: string,
): MeetingTimeState {
  if (meeting.archivedAt) return "archived";
  const day = meeting.startsAt ? dayOf(meeting.startsAt, timeZone) : meeting.meetingDate;
  const today = dayOf(now, timeZone);
  if (day > today) return "upcoming";
  if (day === today) return "today";
  return "past";
}
