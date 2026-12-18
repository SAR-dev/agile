"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateMeetingAction } from "@/app/actions/meetings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { showActionError, useBeforeUnload } from "./meeting-hooks";

/** Inline edit form for a meeting's title, date/time, kind, place, video link and attendees. */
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
  const [editTitle, setEditTitle] = React.useState(meeting.title);
  const [editDate, setEditDate] = React.useState(meeting.meetingDate);
  const [editAttendees, setEditAttendees] = React.useState<string[]>(meeting.attendees.map((a) => a.id));
  const [savingMeeting, setSavingMeeting] = React.useState(false);
  const toLocalInput = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const [editStartsAt, setEditStartsAt] = React.useState(() => toLocalInput(meeting.startsAt));
  const [editDuration, setEditDuration] = React.useState(meeting.durationMinutes ? String(meeting.durationMinutes) : "");
  const [editLocation, setEditLocation] = React.useState(meeting.location ?? "");
  const [editVideoUrl, setEditVideoUrl] = React.useState(meeting.videoUrl ?? "");
  const [editKind, setEditKind] = React.useState(meeting.kind);

  const meetingDirty =
    editTitle !== meeting.title ||
    editDate !== meeting.meetingDate ||
    editAttendees.length !== meeting.attendees.length ||
    editAttendees.some((id) => !meeting.attendees.some((a) => a.id === id));
  useBeforeUnload(meetingDirty);

  const saveMeeting = async () => {
    if (savingMeeting || !editTitle.trim() || !editDate) return;
    setSavingMeeting(true);
    try {
      const result = await updateMeetingAction({
        workspaceId,
        meetingId: meeting.id,
        title: editTitle.trim(),
        meetingDate: editDate || undefined,
        startsAt: editStartsAt ? new Date(editStartsAt).toISOString() : null,
        durationMinutes: editDuration ? Number(editDuration) : null,
        location: editLocation.trim() || null,
        videoUrl: editVideoUrl.trim() || null,
        kind: editKind,
        attendeeIds: editAttendees,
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
      setSavingMeeting(false);
    }
  };

  return (
    <section aria-label={t("editMeeting")} className="rounded-lg border border-border bg-card p-3">
      <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("editMeeting")}</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="meeting-edit-title">{t("title")}</Label>
          <Input id="meeting-edit-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={255} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="meeting-edit-date">{t("date")}</Label>
          <Input id="meeting-edit-date" type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="meeting-edit-starts-at">{t("startTime")}</Label>
          <Input id="meeting-edit-starts-at" type="datetime-local" value={editStartsAt} onChange={(e) => setEditStartsAt(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="meeting-edit-duration">{t("durationMinutes")}</Label>
          <Input
            id="meeting-edit-duration"
            type="number"
            min={5}
            max={480}
            value={editDuration}
            onChange={(e) => setEditDuration(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="meeting-edit-kind">{t("kind.label")}</Label>
          <select
            id="meeting-edit-kind"
            value={editKind}
            onChange={(e) => setEditKind(e.target.value as typeof editKind)}
            className="h-8 w-full rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {(["standup", "planning", "retro", "review", "other"] as const).map((kind) => (
              <option key={kind} value={kind}>
                {t(`kind.${kind}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="meeting-edit-location">{t("location")}</Label>
          <Input id="meeting-edit-location" value={editLocation} onChange={(e) => setEditLocation(e.target.value)} maxLength={200} />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="meeting-edit-video">{t("videoUrl")}</Label>
          <Input
            id="meeting-edit-video"
            type="url"
            value={editVideoUrl}
            onChange={(e) => setEditVideoUrl(e.target.value)}
            maxLength={500}
          />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label>{t("attendees")}</Label>
          <MultiSelect
            options={members.map((member) => ({ value: member.id, label: member.name }))}
            values={editAttendees}
            onValuesChange={setEditAttendees}
            placeholder={t("attendeesPlaceholder")}
          />
        </div>
      </div>
      <div className="mt-2 flex justify-end">
        <Button
          type="button"
          size="sm"
          disabled={savingMeeting || !editTitle.trim() || (!editDate && !editStartsAt)}
          aria-busy={savingMeeting || undefined}
          onClick={() => void saveMeeting()}
        >
          {t("saveMeeting")}
        </Button>
      </div>
    </section>
  );
}
