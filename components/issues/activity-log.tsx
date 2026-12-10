import { CircleCheck, CirclePlus, MessageSquare, Paperclip, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import type { IssuePerson } from "./pickers/types";

export type ActivityEvent = {
  id: string;
  actor: IssuePerson;
  action: string;
  at: string;
  detail?: string;
  kind?: "created" | "status" | "assignee" | "comment" | "attachment";
};

const KIND_ICONS = {
  created: CirclePlus,
  status: CircleCheck,
  assignee: UserRound,
  comment: MessageSquare,
  attachment: Paperclip,
} as const;

type ActivityLogItemProps = { event: ActivityEvent; className?: string };

/** One event in the issue's history. */
function ActivityLogItem({ event, className }: ActivityLogItemProps) {
  const Icon = KIND_ICONS[event.kind ?? "created"];
  return (
    <div data-slot="activity-log-item" className={cn("flex items-start gap-2 py-1.5", className)}>
      <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <span className="font-medium">{event.actor.name}</span> {event.action}
        {event.detail ? <span className="ml-1 text-muted-foreground">{event.detail}</span> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        <span>{event.at}</span>
        <UserAvatar id={event.actor.id} name={event.actor.name} src={event.actor.avatarUrl} className="size-5" />
      </div>
    </div>
  );
}

type ActivityLogProps = { events: ActivityEvent[]; className?: string };

/** Vertical timeline of issue activity. */
function ActivityLog({ events, className }: ActivityLogProps) {
  const t = useTranslations("issues");
  return (
    <section data-slot="activity-log" className={cn("flex flex-col gap-1", className)}>
      <h3 className="sr-only">{t("activity")}</h3>
      {events.length === 0 ? (
        <EmptyState title={t("noActivity")} />
      ) : (
        <div className="ml-3 border-l border-border pl-4">
          {events.map((event) => (
            <ActivityLogItem key={event.id} event={event} />
          ))}
        </div>
      )}
    </section>
  );
}

export { ActivityLog, ActivityLogItem };
