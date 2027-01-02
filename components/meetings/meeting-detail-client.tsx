"use client";

import { Archive, ArchiveRestore, CalendarArrowUp, CalendarPlus, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archiveMeetingAction, restoreMeetingAction } from "@/app/actions/meetings";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { AgendaSuggestionsView, MeetingDetailView } from "@/lib/meetings/types";
import { AgendaSuggestions } from "./agenda-suggestions";
import { MeetingActionItems } from "./meeting-action-items";
import { MeetingAgenda } from "./meeting-agenda";
import { MeetingAttachments } from "./meeting-attachments";
import { MeetingDetailHeader, MeetingDetailsAside } from "./meeting-detail-parts";
import { showActionError } from "./meeting-hooks";
import { MeetingOutcomes } from "./meeting-outcomes";
import { MeetingSeriesNav } from "./meeting-series-nav";

type Props = {
  ws: string;
  workspaceId: string;
  meeting: MeetingDetailView;
  canEdit: boolean;
  /** Creator or workspace owner (idea I gate for archive + restore). */
  canArchive: boolean;
  members: { id: string; name: string }[];
  /** Spaces the viewer can create pages in (for agenda recreation). */
  spaces: { key: string; name: string }[];
  /** Projects the viewer can create tickets in: the picker for converting action items of an untagged meeting. */
  projects: { key: string; name: string }[];
  /** The viewer's saved time zone: decides the Today/Upcoming/Past lozenge on server and client alike. */
  timeZone?: string;
  /** Tickets offered as agenda topics; null when the meeting has none to offer. */
  suggestions?: AgendaSuggestionsView | null;
};

/**
 * Meeting detail as a reading view: a time-state header with the live-meeting
 * Join button, a two-column body (agenda/outcomes/action items/attachments on
 * the left, attendees and meeting details on the right) and the archive
 * controls in an overflow menu.
 */
export function MeetingDetailClient({
  ws,
  workspaceId,
  meeting,
  canEdit,
  canArchive,
  members,
  spaces,
  projects,
  timeZone,
  suggestions,
}: Props) {
  const t = useTranslations("meetings");
  const tc = useTranslations("common");
  const router = useRouter();
  // The save marker: taken from this page's own successful saves, never from a background
  // refresh, so a change made by someone else while we were editing is always detected.
  const [marker, setMarker] = React.useState(meeting.updatedAt);
  const [archiving, setArchiving] = React.useState(false);
  const editable = canEdit && !meeting.archivedAt;
  const { previous = null, next = null } = meeting.series ?? {};

  const [cancelSeriesOpen, setCancelSeriesOpen] = React.useState(false);

  const archiveOrRestore = async (archive: boolean, seriesScope?: "following") => {
    if (archiving) return;
    setArchiving(true);
    try {
      const result = archive
        ? await archiveMeetingAction({ workspaceId, meetingId: meeting.id, seriesScope })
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
    <div className="flex flex-col gap-5" data-slot="meeting-detail-page">
      <MeetingDetailHeader
        meeting={meeting}
        timeZone={timeZone}
        busy={archiving}
        manage={[
          editable && { label: t("editMeeting"), icon: Pencil, href: `/w/${ws}/meetings/${meeting.id}/edit` },
          editable &&
            !next &&
            !meeting.recurrence && { label: t("createNext"), icon: CalendarPlus, href: `/w/${ws}/meetings/new?from=${meeting.id}` },
          next && { label: t("openNext"), icon: CalendarArrowUp, href: `/w/${ws}/meetings/${next.id}` },
        ]}
        danger={[
          canArchive && {
            label: t(meeting.archivedAt ? "restoreMeeting" : "archiveMeeting"),
            icon: meeting.archivedAt ? ArchiveRestore : Archive,
            destructive: !meeting.archivedAt,
            onSelect: () => void archiveOrRestore(!meeting.archivedAt),
          },
          canArchive &&
            meeting.recurrence &&
            !meeting.archivedAt && {
              label: t("repeat.archiveFollowing"),
              icon: Archive,
              destructive: true,
              onSelect: () => setCancelSeriesOpen(true),
            },
        ]}
      />

      <AlertDialog open={cancelSeriesOpen} onOpenChange={setCancelSeriesOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("repeat.archiveFollowingTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("repeat.archiveFollowingBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void archiveOrRestore(true, "following")}>{t("repeat.archiveFollowing")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MeetingSeriesNav ws={ws} previous={previous} next={next} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
          <MeetingAgenda ws={ws} workspaceId={workspaceId} meeting={meeting} editable={editable} spaces={spaces} />
          {suggestions && editable ? (
            <AgendaSuggestions workspaceId={workspaceId} meetingId={meeting.id} suggestions={suggestions} />
          ) : null}
          {previous?.outcomes ? (
            <details className="rounded-lg border border-border bg-card p-3 text-sm" data-slot="previous-outcomes">
              <summary className="cursor-pointer font-medium">{t("previousOutcomes")}</summary>
              <p className="mt-2 whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">{previous.outcomes}</p>
            </details>
          ) : null}
          <MeetingOutcomes workspaceId={workspaceId} meeting={meeting} editable={editable} marker={marker} onMarker={setMarker} />
          <MeetingActionItems
            workspaceId={workspaceId}
            meeting={meeting}
            editable={editable}
            members={members}
            projects={projects}
            onMarker={setMarker}
          />
          <MeetingAttachments meetingId={meeting.id} attachments={meeting.attachments} editable={editable} />
        </div>

        <div className="order-1 lg:order-2">
          <MeetingDetailsAside meeting={meeting} timeZone={timeZone} ws={ws} />
        </div>
      </div>
    </div>
  );
}
