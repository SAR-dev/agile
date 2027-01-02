"use client";

import { CalendarDays, Clock, Copy, Link2, MapPin, Repeat, Video } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type * as React from "react";
import { toast } from "sonner";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { formatDate, formatDateTime, formatTimeOfDay } from "@/lib/format/date";
import { type MeetingProvider, meetingProvider } from "@/lib/meetings/provider";
import { type MeetingTimeState, meetingTimeState } from "@/lib/meetings/time-state";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { type MenuGroup, RowActionsMenu } from "./row-actions-menu";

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

/** The part of a meeting the header and details card read. */
export type MeetingDetailsData = Pick<
  MeetingDetailView,
  | "title"
  | "meetingDate"
  | "startsAt"
  | "durationMinutes"
  | "kind"
  | "location"
  | "place"
  | "videoUrl"
  | "archivedAt"
  | "projectKey"
  | "projectName"
  | "attendees"
  | "createdBy"
  | "updatedAt"
  | "recurrence"
>;

function useCopy() {
  const t = useTranslations("meetings");
  return async (value: string, success: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(success);
    } catch {
      toast.error(t("copyFailed"));
    }
  };
}

/**
 * Reading-view header: title, time-state lozenge, when, the Join button named
 * after the link's provider and Copy invite details. `actions` (Edit, the
 * overflow menu) are passed in so the same header serves the page and the
 * showcase. `timeZone` is the viewer's saved zone, so server and browser
 * agree on the day and the time.
 */
export function MeetingDetailHeader({
  meeting,
  timeZone,
  manage = [],
  danger = [],
  busy,
}: {
  meeting: MeetingDetailsData;
  timeZone?: string;
  /** Edit and similar actions; the header adds the Share group itself. */
  manage?: MenuGroup["items"];
  /** Archive or restore, listed last. */
  danger?: MenuGroup["items"];
  busy?: boolean;
}) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const copy = useCopy();
  const provider = meetingProvider(meeting.videoUrl);
  const state = meetingTimeState(meeting, new Date(), timeZone);
  const time = meeting.startsAt ? formatTimeOfDay(meeting.startsAt, locale, timeZone) : null;

  // What a pasted invite needs: title, when, where, link.
  const copyInvite = () =>
    copy(
      [
        meeting.title,
        `${formatDate(meeting.meetingDate, locale, "UTC")}${time ? ` ${time}` : ""}`,
        meeting.place?.name ?? meeting.location ?? "",
        meeting.videoUrl ?? "",
      ]
        .filter(Boolean)
        .join("\n"),
      t("inviteCopied"),
    );

  return (
    <header className="flex flex-wrap items-start gap-x-3 gap-y-2" data-slot="meeting-detail-header">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{meeting.title}</h2>
          <Lozenge tone={STATE_TONES[state]}>{t(STATE_LABEL_KEYS[state])}</Lozenge>
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <CalendarDays className="size-3.5" aria-hidden="true" /> {formatDate(meeting.meetingDate, locale, "UTC")}
          </span>
          {time ? (
            <span className="flex items-center gap-1">
              <Clock className="size-3.5" aria-hidden="true" /> {time}
              {meeting.durationMinutes ? ` · ${t("durationPreset", { minutes: meeting.durationMinutes })}` : ""}
            </span>
          ) : null}
          <span>{t(`kind.${meeting.kind}`)}</span>
          {meeting.recurrence ? (
            <span className="flex items-center gap-1">
              <Repeat className="size-3.5" aria-hidden="true" /> {t(`repeat.${meeting.recurrence.frequency}`)}
            </span>
          ) : null}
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
        <RowActionsMenu
          label={t("moreActions")}
          disabled={busy}
          groups={[
            { label: t("menuManage"), items: manage },
            {
              label: t("menuShare"),
              items: [
                { label: t("copyInvite"), icon: Copy, onSelect: () => void copyInvite() },
                meeting.videoUrl
                  ? { label: t("copyLink"), icon: Link2, onSelect: () => void copy(meeting.videoUrl ?? "", t("linkCopied")) }
                  : null,
              ],
            },
            { label: t("menuDanger"), items: danger },
          ]}
        />
      </div>
    </header>
  );
}

const CARD = "rounded-lg border border-border bg-card p-3";
const CARD_TITLE = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

/** Right column of the reading view: the attendee list and the details card. */
export function MeetingDetailsAside({ meeting, timeZone, ws }: { meeting: MeetingDetailsData; timeZone?: string; ws?: string }) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const copy = useCopy();
  const where = meeting.place?.name ?? meeting.location;
  return (
    <aside className="flex flex-col gap-3" data-slot="meeting-detail-aside">
      <section aria-label={t("attendees")} className={CARD}>
        <h3 className={CARD_TITLE}>{t("attendees")}</h3>
        {meeting.attendees.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("noAttendees")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1.5">
            {meeting.attendees.map((person) => (
              <li key={person.id} className="flex items-center gap-2 text-sm">
                <PersonLink id={person.id} className="inline-flex min-w-0 items-center gap-2">
                  <UserAvatar id={person.id} name={person.name} src={person.avatarUrl} className="size-6 shrink-0" />
                  <span className="truncate">{person.name}</span>
                </PersonLink>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t("details")} className={CARD}>
        <h3 className={CARD_TITLE}>{t("details")}</h3>
        <dl className="mt-2 flex flex-col gap-2 text-sm">
          {meeting.projectKey ? (
            <div data-slot="meeting-project-tag">
              <dt className="text-[11px] text-muted-foreground uppercase">{t("project")}</dt>
              <dd className="truncate">
                {ws ? (
                  <Link href={`/w/${ws}/p/${meeting.projectKey}`} className="text-primary-strong underline">
                    {meeting.projectName ?? meeting.projectKey} ({meeting.projectKey})
                  </Link>
                ) : (
                  `${meeting.projectName ?? meeting.projectKey} (${meeting.projectKey})`
                )}
              </dd>
            </div>
          ) : null}
          {where ? (
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-[11px] text-muted-foreground uppercase">{t(meeting.place ? "place" : "location")}</dt>
                <dd className="[overflow-wrap:anywhere]">{where}</dd>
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
            <dd className="truncate">{formatDateTime(meeting.updatedAt, locale, timeZone)}</dd>
          </div>
        </dl>
      </section>
    </aside>
  );
}
