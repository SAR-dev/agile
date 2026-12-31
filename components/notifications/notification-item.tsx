"use client";

import { Archive, Check, CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { SnoozeMenu } from "@/components/ui/snooze-menu";
import { type Priority, PriorityIcon, TicketKey } from "@/components/ui/ticket-meta";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type NotificationActor = {
  id: string;
  name: string;
  src?: string | null;
};

export type NotificationItemProps = {
  /** Demo id handed back to onMarkRead. */
  id: string;
  actor: NotificationActor;
  /** Short phrase that completes the sentence, e.g. "mentioned you in". */
  action: string;
  projectKey: string;
  number: number;
  /** Ticket title, shown next to the key as a compact chip. */
  ticketTitle: string;
  /** Single-line comment preview. */
  excerpt?: string;
  /** Already formatted for display, e.g. "12m ago". */
  time: string;
  unread?: boolean;
  onMarkRead?: (id: string) => void;
  /** Wave 0 extension (B2): priority grouping marker. */
  priority?: Priority;
  /** Wave 0 extension (B2): inbox actions, each rendered only when wired. */
  onSnooze?: (id: string) => void;
  onArchive?: (id: string) => void;
  onDone?: (id: string) => void;
  disabled?: boolean;
  className?: string;
};

/** One inbox entry: avatar, activity sentence, ticket chip, excerpt and read state. */
function NotificationItem({
  id,
  actor,
  action,
  projectKey,
  number,
  ticketTitle,
  excerpt,
  time,
  unread = false,
  onMarkRead,
  priority,
  onSnooze,
  onArchive,
  onDone,
  disabled,
  className,
}: NotificationItemProps) {
  const t = useTranslations("notifications");
  const tc = useTranslations("common");
  const ta = useTranslations("sharedUi.notificationAction");
  const hasActions = Boolean(onSnooze || onArchive || onDone);
  return (
    <article
      data-slot="notification-item"
      data-unread={unread ? "true" : undefined}
      className={cn(
        "flex min-w-0 gap-3 rounded-lg border border-transparent px-2 py-2 transition-colors hover:bg-accent/60",
        unread && "bg-primary-subtle/40",
        className,
      )}
    >
      <UserAvatar name={actor.name} id={actor.id} src={actor.src} className="mt-0.5 size-6" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium">{actor.name || tc("someone")}</span> {action}{" "}
          <Lozenge>
            <TicketKey projectKey={projectKey} number={number} className="text-inherit" />
          </Lozenge>{" "}
          <span className="text-muted-foreground">{ticketTitle}</span>
        </p>
        {excerpt ? <p className="mt-1 truncate text-xs text-muted-foreground">{excerpt}</p> : null}
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          {priority ? <PriorityIcon priority={priority} className="size-3.5" /> : null}
          <span>{time}</span>
        </p>
        {hasActions ? (
          <div className="mt-1.5 flex items-center gap-1">
            {onSnooze ? <SnoozeMenu iconOnly disabled={disabled} triggerLabel={ta("snooze")} onSnooze={() => onSnooze(id)} /> : null}
            {onArchive ? (
              <Tooltip label={ta("archive")} side="top">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled}
                  aria-label={ta("archive")}
                  onClick={() => onArchive(id)}
                >
                  <Archive className="size-4" />
                </Button>
              </Tooltip>
            ) : null}
            {onDone ? (
              <Tooltip label={ta("done")} side="top">
                <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={ta("done")} onClick={() => onDone(id)}>
                  <CircleCheck className="size-4" />
                </Button>
              </Tooltip>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="flex w-8 shrink-0 flex-col items-end gap-1">
        {unread ? (
          <>
            <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
            <span className="sr-only">{t("unread")}</span>
          </>
        ) : null}
        {unread && onMarkRead ? (
          <Tooltip label={t("markReadAria", { name: actor.name || tc("someone") })} side="top">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("markReadAria", { name: actor.name || tc("someone") })}
              onClick={() => onMarkRead(id)}
            >
              <Check className="size-4" aria-hidden="true" />
            </Button>
          </Tooltip>
        ) : null}
      </div>
    </article>
  );
}

export { NotificationItem };
