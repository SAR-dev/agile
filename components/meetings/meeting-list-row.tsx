"use client";

import { Paperclip, Video } from "lucide-react";
import Link from "next/link";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { formatTimeOfDay } from "@/lib/format/date";
import type { MeetingListItemView } from "@/lib/meetings/types";
import { cn } from "@/lib/utils";

/**
 * One meeting row: the whole row is a link, with the time, title, kind,
 * live-link/attachment marks, attendee stack and action-item progress.
 * Split from meetings-client.tsx to keep that file under the size ratchet.
 */
export function MeetingRow({
  meeting,
  href,
  locale,
  timeZone,
  t,
  onNavigate,
  selected,
}: {
  meeting: MeetingListItemView;
  href: string;
  locale: string;
  /** The viewer's saved time zone, so the time matches the day the list groups by. */
  timeZone?: string;
  /** Showcase only: the demo has no pages, so it handles the click itself. */
  onNavigate?: () => void;
  /** Showcase only: marks the row whose detail is shown. */
  selected?: boolean;
  t: (key: string, values?: Record<string, string | number>) => string;
}) {
  const time = meeting.startsAt ? formatTimeOfDay(meeting.startsAt, locale, timeZone) : t("allDay");
  const total = meeting.actionItemCount;
  const done = total - meeting.openActionItemCount;
  return (
    <li>
      <Link
        href={href}
        aria-current={selected ? "true" : undefined}
        onClick={
          onNavigate
            ? (event) => {
                event.preventDefault();
                onNavigate();
              }
            : undefined
        }
        className="flex min-h-11 items-center gap-2 px-3 py-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 aria-[current=true]:bg-accent"
      >
        <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">{time}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{meeting.title}</span>
        {meeting.projectKey ? (
          <span className="shrink-0 font-mono text-[11px] text-muted-foreground" title={meeting.projectName ?? undefined}>
            {meeting.projectKey}
          </span>
        ) : null}
        {meeting.kind !== "other" ? <Lozenge tone="neutral">{t(`kind.${meeting.kind}`)}</Lozenge> : null}
        {meeting.videoUrl ? <Video aria-label={t("videoUrl")} className="size-3.5 shrink-0 text-muted-foreground" /> : null}
        {meeting.attachmentCount > 0 ? (
          <Paperclip aria-label={t("attachments")} className="size-3.5 shrink-0 text-muted-foreground" />
        ) : null}
        {meeting.attendees.length > 0 ? (
          <span className="hidden shrink-0 items-center sm:flex" title={t("attendees")}>
            {meeting.attendees.slice(0, 3).map((person, index) => (
              <UserAvatar
                key={person.id}
                id={person.id}
                name={person.name}
                src={person.avatarUrl}
                className={cn("size-5 ring-2 ring-card", index > 0 && "-ml-1.5")}
              />
            ))}
            {meeting.attendees.length > 3 ? (
              <span className="-ml-1.5 flex size-5 items-center justify-center rounded-full bg-muted text-[10px] text-muted-foreground ring-2 ring-card">
                +{meeting.attendees.length - 3}
              </span>
            ) : null}
          </span>
        ) : null}
        {total > 0 ? (
          <span
            className="hidden w-16 shrink-0 items-center gap-1 sm:flex"
            title={t("openActionItems", { open: meeting.openActionItemCount, total })}
          >
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-rail">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round((done / total) * 100)}%` }} />
            </span>
            <span className="text-[10px] text-muted-foreground">
              {done}/{total}
            </span>
          </span>
        ) : null}
        {meeting.archivedAt ? <span className="shrink-0 text-xs text-muted-foreground">{t("archived")}</span> : null}
        {meeting.agendaState === "missing" ? <span className="shrink-0 text-xs text-muted-foreground">{t("agendaMissing")}</span> : null}
      </Link>
    </li>
  );
}
