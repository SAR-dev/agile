"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateMeetingAction } from "@/app/actions/meetings";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { MeetingForm, type MeetingFormValues, meetingFieldsPayload, meetingFormValues } from "./meeting-form";
import { showActionError } from "./meeting-hooks";

/** Inline edit section for a meeting's title, date/time, kind, place, video link and attendees. */
export function MeetingEditForm({
  workspaceId,
  meeting,
  members,
  marker,
  onMarker,
}: {
  workspaceId: string;
  meeting: MeetingDetailView;
  members: { id: string; name: string }[];
  marker: string;
  onMarker: (updatedAt: string) => void;
}) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const [saving, setSaving] = React.useState(false);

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
        return;
      }
      onMarker(result.data.updatedAt);
      toast.success(t("meetingUpdated"));
      // The meeting saved, but the agenda page could not follow the rename/reschedule: say so.
      if (!result.data.agendaSynced) toast.warning(t("agendaNotSynced"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label={t("editMeeting")} className="flex flex-col gap-2">
      <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("editMeeting")}</h3>
      <MeetingForm
        idPrefix="meeting-edit"
        mode="edit"
        initial={meetingFormValues(meeting)}
        members={members}
        busy={saving}
        submitLabel={t("saveMeeting")}
        onSubmit={save}
        warnUnsaved
      />
    </section>
  );
}
