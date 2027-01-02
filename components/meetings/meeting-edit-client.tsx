"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateMeetingAction } from "@/app/actions/meetings";
import { checkAvailabilityAction } from "@/app/actions/people";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { MeetingForm, type MeetingFormValues, meetingFieldsPayload, meetingFormValues } from "./meeting-form";
import { showActionError } from "./meeting-hooks";
import type { PlaceOption } from "./meeting-place-field";

type Props = {
  ws: string;
  workspaceId: string;
  /** Projects the viewer can tag the meeting with. */
  projects: { key: string; name: string }[];
  meeting: MeetingDetailView;
  members: { id: string; name: string }[];
  places?: PlaceOption[];
  /** The meeting holds a place and the viewer is neither its creator nor a workspace owner. */
  bookingLocked?: boolean;
};

/** The edit page body: the shared form with a conflict-checked save that returns to the meeting. */
export function MeetingEditClient({ ws, workspaceId, projects, meeting, members, places = [], bookingLocked = false }: Props) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const [saving, setSaving] = React.useState(false);
  // The version this page was opened on. It is never replaced by a background refresh (an
  // attachment upload refreshes the page), so a change made by someone else is always detected.
  const [marker] = React.useState(meeting.updatedAt);
  const meetingHref = `/w/${ws}/meetings/${meeting.id}`;
  // The current tag stays selectable even when the editor cannot open that project (for example a restricted one).
  const tagOptions = React.useMemo(
    () =>
      meeting.projectKey && !projects.some((project) => project.key === meeting.projectKey)
        ? [...projects, { key: meeting.projectKey, name: meeting.projectName ?? meeting.projectKey }]
        : projects,
    [projects, meeting.projectKey, meeting.projectName],
  );

  const save = async (values: MeetingFormValues) => {
    if (saving) return;
    setSaving(true);
    try {
      const { projectKey, meetingDate, startsAt, durationMinutes, location, placeId, ...fields } = meetingFieldsPayload(values);
      const result = await updateMeetingAction({
        workspaceId,
        meetingId: meeting.id,
        ...fields,
        // Someone who may not move a booking sends nothing about its time or place.
        ...(bookingLocked ? {} : { meetingDate, startsAt, durationMinutes, location, placeId }),
        // Only a changed tag is sent, so saving never re-tags (or untags) a meeting by accident.
        ...(projectKey !== (meeting.projectKey ?? null) ? { projectKey } : {}),
        ...(meeting.recurrence ? { seriesScope: values.seriesScope } : {}),
        expectedUpdatedAt: marker,
      });
      if (!result.ok) {
        showActionError(result.error, { conflict: t("conflict"), reload: t("reload") });
        setSaving(false);
        return;
      }
      toast.success(t("meetingUpdated"));
      // The meeting saved, but the agenda page could not follow the rename/reschedule: say so.
      if (!result.data.agendaSynced) toast.warning(t("agendaNotSynced"));
      // Stay busy while the navigation runs, so a second click cannot save twice.
      router.push(meetingHref);
    } catch {
      toast.error(t("saveFailed"));
      setSaving(false);
    }
  };

  return (
    <MeetingForm
      idPrefix="meeting-edit"
      mode="edit"
      initial={meetingFormValues(meeting)}
      members={members}
      projects={tagOptions}
      places={places}
      bookingLocked={bookingLocked}
      recurring={Boolean(meeting.recurrence)}
      checkAvailability={async (slot) => {
        const result = await checkAvailabilityAction({ workspaceId, excludeMeetingId: meeting.id, ...slot });
        return result.ok ? result.data : {};
      }}
      busy={saving}
      submitLabel={t("saveMeeting")}
      onSubmit={save}
      cancelHref={meetingHref}
      warnUnsaved
    />
  );
}
