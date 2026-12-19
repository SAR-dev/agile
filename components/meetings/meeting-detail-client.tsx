"use client";

import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archiveMeetingAction, restoreMeetingAction } from "@/app/actions/meetings";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format/date";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { MeetingActionItems } from "./meeting-action-items";
import { MeetingAgenda } from "./meeting-agenda";
import { MeetingAttachments } from "./meeting-attachments";
import { showActionError } from "./meeting-hooks";
import { MeetingOutcomes } from "./meeting-outcomes";

type Props = {
  ws: string;
  workspaceId: string;
  meeting: MeetingDetailView;
  canEdit: boolean;
  /** Creator / project lead / workspace owner (idea I gate for archive + restore). */
  canArchive: boolean;
  members: { id: string; name: string }[];
  /** Spaces the viewer can create pages in (for agenda recreation). */
  spaces: { key: string; name: string }[];
};

/**
 * Meeting detail shell: the header, attendees and archive control, plus the
 * sections that own their own state - edit form, agenda, outcomes and action
 * items. The save marker lives here so every section shares one conflict check.
 */
export function MeetingDetailClient({ ws, workspaceId, meeting, canEdit, canArchive, members, spaces }: Props) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const router = useRouter();
  // The save marker: taken from this page's own successful saves, never from a background
  // refresh, so a change made by someone else while we were editing is always detected.
  const [marker, setMarker] = React.useState(meeting.updatedAt);
  const [archiving, setArchiving] = React.useState(false);
  const editable = canEdit && !meeting.archivedAt;

  const archiveOrRestore = async (archive: boolean) => {
    if (archiving) return;
    setArchiving(true);
    try {
      const result = archive
        ? await archiveMeetingAction({ workspaceId, meetingId: meeting.id })
        : await restoreMeetingAction({ workspaceId, meetingId: meeting.id });
      if (!result.ok) {
        showActionError(result.error, { conflict: t("conflict"), reload: t("reload") });
        return;
      }
      toast.success(t("meetingUpdated"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setArchiving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4" data-slot="meeting-detail-page">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">{meeting.title}</h2>
        <span className="text-xs text-muted-foreground">{formatDate(meeting.meetingDate, locale)}</span>
        <span className="flex-1" />
        <span className="text-xs text-muted-foreground">{t("createdBy", { name: meeting.createdBy.name })}</span>
        {editable ? (
          <Button asChild variant="secondary" size="sm">
            <Link href={`/w/${ws}/p/${meeting.projectKey}/meetings/${meeting.id}/edit`}>
              <Pencil className="size-4" aria-hidden="true" /> {t("editMeeting")}
            </Link>
          </Button>
        ) : null}
        {canArchive && !meeting.archivedAt ? (
          <Button type="button" variant="ghost" size="sm" disabled={archiving} onClick={() => void archiveOrRestore(true)}>
            <Archive className="size-4" aria-hidden="true" /> {t("archiveMeeting")}
          </Button>
        ) : null}
        {canArchive && meeting.archivedAt ? (
          <Button type="button" variant="secondary" size="sm" disabled={archiving} onClick={() => void archiveOrRestore(false)}>
            <ArchiveRestore className="size-4" aria-hidden="true" /> {t("restoreMeeting")}
          </Button>
        ) : null}
      </div>
      {meeting.archivedAt ? <p className="text-xs font-medium text-muted-foreground">{t("archived")}</p> : null}
      {meeting.startsAt || meeting.location || meeting.videoUrl || meeting.kind !== "other" ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {meeting.startsAt ? (
            <span>
              {new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(meeting.startsAt))}
              {meeting.durationMinutes ? ` · ${meeting.durationMinutes}m` : ""}
            </span>
          ) : null}
          <span>{t(`kind.${meeting.kind}`)}</span>
          {meeting.location ? <span>{meeting.location}</span> : null}
          {meeting.videoUrl ? (
            <a href={meeting.videoUrl} target="_blank" rel="noopener noreferrer" className="text-primary-strong underline">
              {t("videoUrl")}
            </a>
          ) : null}
        </div>
      ) : null}

      <section aria-label={t("attendees")} className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("attendees")}</span>
        {meeting.attendees.length === 0 ? (
          <span className="text-sm text-muted-foreground">{t("noAttendees")}</span>
        ) : (
          meeting.attendees.map((person) => (
            <span key={person.id} className="flex items-center gap-1.5 text-sm">
              <UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-6" />
              {person.name}
            </span>
          ))
        )}
      </section>

      <MeetingAgenda ws={ws} workspaceId={workspaceId} meeting={meeting} editable={editable} spaces={spaces} />

      <MeetingOutcomes workspaceId={workspaceId} meeting={meeting} editable={editable} marker={marker} onMarker={setMarker} />

      <MeetingActionItems workspaceId={workspaceId} meeting={meeting} editable={editable} members={members} onMarker={setMarker} />

      <MeetingAttachments meetingId={meeting.id} attachments={meeting.attachments} editable={editable} />
    </div>
  );
}
