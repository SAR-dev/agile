"use client";

import { Archive, ArchiveRestore, CalendarDays, Clock, Copy, MapPin, MoreHorizontal, Pencil, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archiveMeetingAction, restoreMeetingAction } from "@/app/actions/meetings";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Lozenge } from "@/components/ui/lozenge";
import { formatDate, formatDateTime } from "@/lib/format/date";
import { type MeetingProvider, meetingProvider } from "@/lib/meetings/provider";
import { type MeetingTimeState, meetingTimeState } from "@/lib/meetings/time-state";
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

const STATE_LABEL_KEYS: Record<MeetingTimeState, string> = {
  upcoming: "upcoming",
  today: "dateToday",
  past: "past",
  archived: "archived",
};

const STATE_TONES: Record<MeetingTimeState, "todo" | "progress" | "neutral"> = {
  upcoming: "todo",
  today: "progress",
  past: "neutral",
  archived: "neutral",
};

const JOIN_LABEL_KEYS: Record<MeetingProvider, string> = {
  zoom: "joinZoom",
  "google-meet": "joinGoogleMeet",
  teams: "joinTeams",
  other: "joinMeeting",
};

/** Hostname for display; stored links are validated but stay defensive here. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/**
 * Meeting detail as a reading view: a time-state header with the live-meeting
 * Join button, a two-column body (agenda/outcomes/action items/attachments on
 * the left, attendees and meeting details on the right) and the archive
 * controls in an overflow menu.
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
  const provider = meetingProvider(meeting.videoUrl);
  const state = meetingTimeState(meeting);
  const time = meeting.startsAt
    ? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(meeting.startsAt))
    : null;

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

  const copy = async (value: string, success: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(success);
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  // Title, when and where: what a pasted invite needs.
  const copyInvite = () =>
    copy(
      [meeting.title, `${formatDate(meeting.meetingDate, locale)}${time ? ` ${time}` : ""}`, meeting.videoUrl ?? ""]
        .filter(Boolean)
        .join("\n"),
      t("inviteCopied"),
    );

  return (
    <div className="flex flex-col gap-5" data-slot="meeting-detail-page">
      <header className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold">{meeting.title}</h2>
            <Lozenge tone={STATE_TONES[state]}>{t(STATE_LABEL_KEYS[state])}</Lozenge>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <CalendarDays className="size-3.5" aria-hidden="true" /> {formatDate(meeting.meetingDate, locale)}
            </span>
            {time ? (
              <span className="flex items-center gap-1">
                <Clock className="size-3.5" aria-hidden="true" /> {time}
                {meeting.durationMinutes ? ` · ${t("durationPreset", { minutes: meeting.durationMinutes })}` : ""}
              </span>
            ) : null}
            <span>{t(`kind.${meeting.kind}`)}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {meeting.videoUrl ? (
            <Button asChild size="sm">
              <a href={meeting.videoUrl} target="_blank" rel="noopener noreferrer">
                <Video className="size-4" aria-hidden="true" />
                {provider ? t(JOIN_LABEL_KEYS[provider]) : t("joinMeeting")}
              </a>
            </Button>
          ) : null}
          {meeting.videoUrl || meeting.location ? (
            <Button type="button" variant="secondary" size="sm" onClick={() => void copyInvite()}>
              <Copy className="size-4" aria-hidden="true" /> {t("copyInvite")}
            </Button>
          ) : null}
          {editable ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={`/w/${ws}/p/${meeting.projectKey}/meetings/${meeting.id}/edit`}>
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
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
          <MeetingAgenda ws={ws} workspaceId={workspaceId} meeting={meeting} editable={editable} spaces={spaces} />
          <MeetingOutcomes workspaceId={workspaceId} meeting={meeting} editable={editable} marker={marker} onMarker={setMarker} />
          <MeetingActionItems workspaceId={workspaceId} meeting={meeting} editable={editable} members={members} onMarker={setMarker} />
          <MeetingAttachments meetingId={meeting.id} attachments={meeting.attachments} editable={editable} />
        </div>

        <aside className="order-1 flex flex-col gap-3 lg:order-2">
          <section aria-label={t("attendees")} className="rounded-lg border border-border bg-card p-3">
            <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("attendees")}</h3>
            {meeting.attendees.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">{t("noAttendees")}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {meeting.attendees.map((person) => (
                  <li key={person.id} className="flex items-center gap-2 text-sm">
                    <UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-6 shrink-0" />
                    <span className="truncate">{person.name}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label={t("details")} className="rounded-lg border border-border bg-card p-3">
            <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("details")}</h3>
            <dl className="mt-2 flex flex-col gap-2 text-sm">
              {meeting.location ? (
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-muted-foreground uppercase">{t("location")}</dt>
                    <dd className="truncate">{meeting.location}</dd>
                  </div>
                </div>
              ) : null}
              {meeting.videoUrl ? (
                <div className="flex items-start gap-2">
                  <Video className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <dt className="text-[11px] text-muted-foreground uppercase">{t("videoUrl")}</dt>
                    <dd className="flex items-center gap-1">
                      <a
                        href={meeting.videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 truncate text-primary-strong underline"
                      >
                        {hostOf(meeting.videoUrl)}
                      </a>
                      <button
                        type="button"
                        aria-label={t("copyLink")}
                        className="shrink-0 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
                        onClick={() => void copy(meeting.videoUrl ?? "", t("linkCopied"))}
                      >
                        <Copy className="size-3.5" aria-hidden="true" />
                      </button>
                    </dd>
                  </div>
                </div>
              ) : null}
              <div>
                <dt className="text-[11px] text-muted-foreground uppercase">{t("createdByLabel")}</dt>
                <dd className="truncate">{meeting.createdBy.name}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground uppercase">{t("lastUpdated")}</dt>
                <dd className="truncate">{formatDateTime(meeting.updatedAt, locale)}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
