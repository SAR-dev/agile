import type { MeetingDetailView } from "@/lib/meetings/types";
import { type MeetingFormValues, meetingFormValues } from "./meeting-form";

/** `YYYY-MM-DD` moved by whole weeks: at least one, and far enough that it is not before `today`. */
export function nextWeeklyDate(from: string, today: string): string {
  const date = new Date(`${from}T00:00:00Z`);
  do date.setUTCDate(date.getUTCDate() + 7);
  while (date.toISOString().slice(0, 10) < today);
  return date.toISOString().slice(0, 10);
}

/**
 * The form for the meeting after `source`: same title, time of day, duration, kind, place and people,
 * on the same weekday. People who left and projects the viewer cannot tag are dropped.
 */
export function followUpFormValues(
  source: MeetingDetailView,
  options: { spaceKey: string; today: string; members: { id: string }[]; projects: { key: string }[]; places?: { id: string }[] },
): MeetingFormValues {
  const values = meetingFormValues(source);
  // A timed meeting repeats at the same wall-clock time on this computer.
  const date = nextWeeklyDate(values.startsAt ? values.startsAt.slice(0, 10) : values.date, options.today);
  return {
    ...values,
    date,
    startsAt: values.startsAt ? `${date}${values.startsAt.slice(10)}` : "",
    spaceKey: options.spaceKey,
    // An archived place is not offered again.
    placeId: options.places?.some((place) => place.id === values.placeId) ? values.placeId : "",
    projectKey: options.projects.some((project) => project.key === values.projectKey) ? values.projectKey : "",
    attendeeIds: values.attendeeIds.filter((id) => options.members.some((member) => member.id === id)),
  };
}
