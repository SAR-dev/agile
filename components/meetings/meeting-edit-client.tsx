"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateMeetingAction } from "@/app/actions/meetings";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { MeetingForm, type MeetingFormValues, meetingFieldsPayload, meetingFormValues } from "./meeting-form";
import { showActionError } from "./meeting-hooks";

type Props = {
  ws: string;
  workspaceId: string;
  projectKey: string;
  meeting: MeetingDetailView;
  members: { id: string; name: string }[];
};

/** The edit page body: the shared form with a conflict-checked save that returns to the meeting. */
export function MeetingEditClient({ ws, workspaceId, projectKey, meeting, members }: Props) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const [saving, setSaving] = React.useState(false);
  // The version this page was opened on. It is never replaced by a background refresh (an
  // attachment upload refreshes the page), so a change made by someone else is always detected.
  const [marker] = React.useState(meeting.updatedAt);
  const meetingHref = `/w/${ws}/p/${projectKey}/meetings/${meeting.id}`;

  const save = async (values: MeetingFormValues) => {
    if (saving) return;
    setSaving(true);
    try {
      const result = await updateMeetingAction({
        workspaceId,
        meetingId: meeting.id,
        ...meetingFieldsPayload(values),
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
      busy={saving}
      submitLabel={t("saveMeeting")}
      onSubmit={save}
      cancelHref={meetingHref}
      warnUnsaved
    />
  );
}
