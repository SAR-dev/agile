"use client";

import { Archive, ArchiveRestore, MoreHorizontal, Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archiveMeetingAction, restoreMeetingAction } from "@/app/actions/meetings";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { MeetingActionItems } from "./meeting-action-items";
import { MeetingAgenda } from "./meeting-agenda";
import { MeetingAttachments } from "./meeting-attachments";
import { MeetingDetailHeader, MeetingDetailsAside } from "./meeting-detail-parts";
import { showActionError } from "./meeting-hooks";
import { MeetingOutcomes } from "./meeting-outcomes";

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
};

/**
 * Meeting detail as a reading view: a time-state header with the live-meeting
 * Join button, a two-column body (agenda/outcomes/action items/attachments on
 * the left, attendees and meeting details on the right) and the archive
 * controls in an overflow menu.
 */
export function MeetingDetailClient({ ws, workspaceId, meeting, canEdit, canArchive, members, spaces, projects, timeZone }: Props) {
  const t = useTranslations("meetings");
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
    <div className="flex flex-col gap-5" data-slot="meeting-detail-page">
      <MeetingDetailHeader
        meeting={meeting}
        timeZone={timeZone}
        actions={
          <>
            {editable ? (
              <Button asChild variant="secondary" size="sm">
                <Link href={`/w/${ws}/meetings/${meeting.id}/edit`}>
                  <Pencil className="size-4" aria-hidden="true" /> {t("editMeeting")}
                </Link>
              </Button>
            ) : null}
            {canArchive ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moreActions")} disabled={archiving}>
                    <MoreHorizontal className="size-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {meeting.archivedAt ? (
                    <DropdownMenuItem onSelect={() => void archiveOrRestore(false)}>
                      <ArchiveRestore className="size-4" aria-hidden="true" /> {t("restoreMeeting")}
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem onSelect={() => void archiveOrRestore(true)}>
                      <Archive className="size-4" aria-hidden="true" /> {t("archiveMeeting")}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
          <MeetingAgenda ws={ws} workspaceId={workspaceId} meeting={meeting} editable={editable} spaces={spaces} />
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
