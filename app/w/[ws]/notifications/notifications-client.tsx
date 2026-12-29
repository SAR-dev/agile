"use client";

import { Archive, Bell, Check, FileText, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import {
  archiveNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  snoozeNotificationAction,
} from "@/app/actions/notifications";
import { DayGroupHeader } from "@/components/notifications/day-group-header";
import { NotificationItem } from "@/components/notifications/notification-item";
import { useNotificationStream } from "@/components/notifications/use-notification-stream";
import { PageHeader } from "@/components/shell/page-header";
import { type NotificationFilter, notificationFilterFromParam } from "@/components/shell/shell-nav";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { SnoozeMenu } from "@/components/ui/snooze-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { announceNotificationsChanged } from "@/lib/notifications/client-events";
import { computeSnoozeUntil, type SnoozeChoice } from "@/lib/notifications/snooze";
import { cn } from "@/lib/utils";

type Item = {
  id: string;
  actor: { id: string; name: string; src?: string | null };
  type: string;
  kind: string;
  ticketKey: string;
  parsed: { projectKey: string; number: number } | null;
  ticketTitle: string;
  pageTitle: string;
  excerpt: string;
  time: string;
  date: string;
  dayLabel: string;
  read: boolean;
  snoozedUntil: string;
  snoozeLabel: string;
  archived: boolean;
  priority: string;
  targetHref: string;
};

const VERB_KEYS: Record<
  string,
  | "notificationVerb.assigned"
  | "notificationVerb.mentioned"
  | "notificationVerb.replied"
  | "notificationVerb.commented"
  | "notificationVerb.statusChanged"
  | "notificationVerb.pageCommented"
  | "notificationVerb.dueSoon"
  | "notificationVerb.roleChanged"
  | "notificationVerb.pageReviewDue"
  | "notificationVerb.pagePublished"
  | "notificationVerb.pageUpdated"
  | "notificationVerb.accessRequested"
  | "notificationVerb.accessDecided"
  | "notificationVerb.meetingInvited"
  | "notificationVerb.meetingRescheduled"
  | "notificationVerb.meetingReminder"
  | "notificationVerb.automation"
> = {
  assigned: "notificationVerb.assigned",
  mentioned: "notificationVerb.mentioned",
  replied: "notificationVerb.replied",
  commented: "notificationVerb.commented",
  status_changed: "notificationVerb.statusChanged",
  page_commented: "notificationVerb.pageCommented",
  due_soon: "notificationVerb.dueSoon",
  role_changed: "notificationVerb.roleChanged",
  page_review_due: "notificationVerb.pageReviewDue",
  page_published: "notificationVerb.pagePublished",
  page_updated: "notificationVerb.pageUpdated",
  access_requested: "notificationVerb.accessRequested",
  access_decided: "notificationVerb.accessDecided",
  meeting_invited: "notificationVerb.meetingInvited",
  meeting_rescheduled: "notificationVerb.meetingRescheduled",
  meeting_reminder: "notificationVerb.meetingReminder",
  automation: "notificationVerb.automation",
};
const MENTION_TYPES = new Set(["mentioned"]);

function RowActionBar({
  item,
  archived,
  unread,
  onMarkRead,
  onSnooze,
  onToggleArchive,
}: {
  item: Item;
  archived: boolean;
  unread: boolean;
  onMarkRead: (id: string) => void;
  onSnooze: (item: Item, choice: SnoozeChoice) => void;
  onToggleArchive: (item: Item) => void;
}) {
  const t = useTranslations("notifications");
  const tc = useTranslations("common");
  return (
    <div className="pointer-events-none absolute right-2 bottom-2 z-10 flex items-center gap-1 opacity-0 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
      {!archived ? <SnoozeMenu iconOnly triggerLabel={t("snoozeAction")} onSnooze={(choice) => onSnooze(item, choice)} /> : null}
      <Tooltip label={archived ? t("unarchiveAction") : t("archiveAction")} side="top">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={archived ? t("unarchiveAction") : t("archiveAction")}
          onClick={() => onToggleArchive(item)}
        >
          {archived ? <RotateCcw className="size-4" /> : <Archive className="size-4" />}
        </Button>
      </Tooltip>
      {unread ? (
        <Tooltip label={t("markReadAction")} side="top">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("markReadAria", { name: item.actor.name || tc("someone") })}
            onClick={() => onMarkRead(item.id)}
          >
            <Check className="size-4" aria-hidden="true" />
          </Button>
        </Tooltip>
      ) : null}
    </div>
  );
}

function PageRow({
  item,
  unread,
  archived,
  onMarkRead,
  onSnooze,
  onToggleArchive,
}: {
  item: Item;
  unread: boolean;
  archived: boolean;
  onMarkRead: (id: string) => void;
  onSnooze: (item: Item, choice: SnoozeChoice) => void;
  onToggleArchive: (item: Item) => void;
}) {
  const t = useTranslations("notifications");
  const tc = useTranslations("common");
  const te = useTranslations("enums");
  const verb = VERB_KEYS[item.type];
  const action = verb ? te(verb) : t("unknownVerb");
  const label = item.pageTitle || item.ticketTitle || t("fallback");
  return (
    <div
      className={cn(
        "group relative flex gap-3 rounded-lg border border-transparent px-2 py-2 hover:bg-accent/60",
        unread && "bg-primary-subtle/40",
      )}
    >
      <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium">{item.actor.name || tc("someone")}</span> {action} <Lozenge>{label}</Lozenge>
        </p>
        {item.excerpt ? <p className="mt-1 truncate text-xs text-muted-foreground">{item.excerpt}</p> : null}
        <p className="mt-1 text-xs text-muted-foreground">{item.time}</p>
        {item.snoozeLabel && !archived ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{t("snoozedUntilLabel", { when: item.snoozeLabel })}</p>
        ) : null}
      </div>
      <div className="flex w-8 shrink-0 flex-col items-end gap-1">
        {unread ? <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" /> : null}
      </div>
      <Link
        href={item.targetHref}
        aria-label={t("openAria", { label })}
        onClick={() => (unread ? onMarkRead(item.id) : undefined)}
        className="absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/40"
      />
      <RowActionBar
        item={item}
        archived={archived}
        unread={unread}
        onMarkRead={onMarkRead}
        onSnooze={onSnooze}
        onToggleArchive={onToggleArchive}
      />
    </div>
  );
}

function TicketRow({
  item,
  unread,
  archived,
  onMarkRead,
  onSnooze,
  onToggleArchive,
}: {
  item: Item;
  unread: boolean;
  archived: boolean;
  onMarkRead: (id: string) => void;
  onSnooze: (item: Item, choice: SnoozeChoice) => void;
  onToggleArchive: (item: Item) => void;
}) {
  const t = useTranslations("notifications");
  const _tc = useTranslations("common");
  const te = useTranslations("enums");
  if (!item.parsed)
    return (
      <PageRow
        item={item}
        unread={unread}
        archived={archived}
        onMarkRead={onMarkRead}
        onSnooze={onSnooze}
        onToggleArchive={onToggleArchive}
      />
    );
  const verb = VERB_KEYS[item.type];
  return (
    <div className="group relative">
      <NotificationItem
        id={item.id}
        actor={item.actor}
        action={verb ? te(verb) : t("unknownVerb")}
        projectKey={item.parsed.projectKey}
        number={item.parsed.number}
        ticketTitle={item.ticketTitle}
        excerpt={item.excerpt}
        time={item.time}
        unread={unread}
      />
      {item.snoozeLabel && !archived ? (
        <p className="px-2 pb-1 text-xs text-muted-foreground">{t("snoozedUntilLabel", { when: item.snoozeLabel })}</p>
      ) : null}
      <Link
        href={item.targetHref}
        aria-label={t("openAria", { label: item.ticketKey })}
        onClick={() => (unread ? onMarkRead(item.id) : undefined)}
        className="absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/40"
      />
      <RowActionBar
        item={item}
        archived={archived}
        unread={unread}
        onMarkRead={onMarkRead}
        onSnooze={onSnooze}
        onToggleArchive={onToggleArchive}
      />
    </div>
  );
}

export function NotificationsClient({ items, workspaceId }: { items: Item[]; workspaceId: string }) {
  const router = useRouter();
  const t = useTranslations("notifications");
  const terr = useTranslations("errors");
  const _tc = useTranslations("common");
  // The filter lives in the URL (`?filter=`) and is chosen in the sidebar, so it is linkable and back/forward works.
  const tab: NotificationFilter = notificationFilterFromParam(useSearchParams().get("filter"));
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set(items.filter((item) => item.read).map((item) => item.id)));
  const [snoozeOverrides, setSnoozeOverrides] = useState<Map<string, string | null>>(() => new Map());
  const [archiveOverrides, setArchiveOverrides] = useState<Map<string, boolean>>(() => new Map());
  const [markAllBusy, setMarkAllBusy] = useState(false);
  const nowMs = Date.now();

  // Live updates (B2): a new notification for this user refreshes the server data.
  useNotificationStream(() => router.refresh());

  const effArchived = (item: Item) => archiveOverrides.get(item.id) ?? item.archived;
  const effSnoozedUntil = (item: Item) => (snoozeOverrides.has(item.id) ? (snoozeOverrides.get(item.id) ?? "") : item.snoozedUntil);
  const snoozedFuture = (item: Item) => {
    const until = effSnoozedUntil(item);
    return until !== "" && Date.parse(until) > nowMs;
  };
  const remaining = items.filter((item) => !readIds.has(item.id) && !effArchived(item) && !snoozedFuture(item)).length;

  async function markRead(id: string) {
    setReadIds((current) => new Set(current).add(id));
    const rollback = () =>
      setReadIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    try {
      const result = await markNotificationReadAction({ workspaceId, id });
      if (!result.ok) {
        rollback();
        toast.error(result.error.message);
        return;
      }
    } catch {
      rollback();
      toast.error(terr("unexpected"));
      return;
    }
    router.refresh();
    announceNotificationsChanged();
  }

  async function markAllRead() {
    if (markAllBusy) return;
    setMarkAllBusy(true);
    const previous = readIds;
    setReadIds(new Set(items.map((item) => item.id)));
    try {
      const result = await markAllNotificationsReadAction({ workspaceId });
      if (!result.ok) {
        setReadIds(previous);
        toast.error(result.error.message);
        return;
      }
      toast.success(t("allMarkedRead"));
      router.refresh();
      announceNotificationsChanged();
    } catch {
      setReadIds(previous);
      toast.error(terr("unexpected"));
    } finally {
      setMarkAllBusy(false);
    }
  }

  async function snooze(item: Item, choice: SnoozeChoice) {
    const untilDate = computeSnoozeUntil(choice);
    if (!untilDate) return;
    const until = untilDate.toISOString();
    setSnoozeOverrides((current) => new Map(current).set(item.id, until));
    const rollback = () =>
      setSnoozeOverrides((current) => {
        const next = new Map(current);
        next.delete(item.id);
        return next;
      });
    try {
      const result = await snoozeNotificationAction({ workspaceId, id: item.id, until });
      if (!result.ok) {
        rollback();
        toast.error(result.error.message);
        return;
      }
    } catch {
      rollback();
      toast.error(terr("unexpected"));
      return;
    }
    router.refresh();
    announceNotificationsChanged();
  }

  async function toggleArchive(item: Item) {
    const archived = !effArchived(item);
    // Archiving also clears the snooze override; capture it so a failure
    // restores the exact prior state, not just the archive flag.
    const hadSnoozeOverride = snoozeOverrides.has(item.id);
    const previousSnooze = snoozeOverrides.get(item.id) ?? null;
    setArchiveOverrides((current) => new Map(current).set(item.id, archived));
    if (archived) setSnoozeOverrides((current) => new Map(current).set(item.id, null));
    const rollback = () => {
      setArchiveOverrides((current) => {
        const next = new Map(current);
        next.delete(item.id);
        return next;
      });
      if (archived)
        setSnoozeOverrides((current) => {
          const next = new Map(current);
          if (hadSnoozeOverride) next.set(item.id, previousSnooze);
          else next.delete(item.id);
          return next;
        });
    };
    try {
      const result = await archiveNotificationAction({ workspaceId, id: item.id, archived });
      if (!result.ok) {
        rollback();
        toast.error(result.error.message);
        return;
      }
    } catch {
      rollback();
      toast.error(terr("unexpected"));
      return;
    }
    router.refresh();
    announceNotificationsChanged();
  }

  const visible = items.filter((item) => {
    if (tab === "archived") return effArchived(item);
    if (effArchived(item)) return false;
    if (tab === "snoozed") return snoozedFuture(item);
    if (snoozedFuture(item)) return false;
    if (tab === "unread") return !readIds.has(item.id);
    if (tab === "mentions") return MENTION_TYPES.has(item.type);
    return true;
  });

  const dayGroupsFor = (rows: Item[]) => {
    const groups: { date: string; label: string; rows: Item[] }[] = [];
    for (const item of rows) {
      let group = groups.find((entry) => entry.date === item.date);
      if (!group) {
        group = { date: item.date, label: item.dayLabel, rows: [] };
        groups.push(group);
      }
      group.rows.push(item);
    }
    return groups;
  };

  const renderRows = (rows: Item[]) =>
    dayGroupsFor(rows).map((group) => (
      <div key={group.date}>
        <DayGroupHeader label={group.label} count={group.rows.length} />
        {group.rows.map((item) => (
          <TicketRow
            key={item.id}
            item={item}
            unread={!readIds.has(item.id)}
            archived={effArchived(item)}
            onMarkRead={(id) => void markRead(id)}
            onSnooze={(row, choice) => void snooze(row, choice)}
            onToggleArchive={(row) => void toggleArchive(row)}
          />
        ))}
      </div>
    ));

  const highRows = visible.filter((item) => item.priority === "high");
  const normalRows = visible.filter((item) => item.priority !== "high");
  const showPrioritySections = (tab === "all" || tab === "unread") && highRows.length > 0 && normalRows.length > 0;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <PageHeader
        title={t("title")}
        meta={t("meta", { count: remaining })}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => void markAllRead()}
              disabled={remaining === 0 || markAllBusy}
              aria-busy={markAllBusy || undefined}
            >
              <Check className="size-4" aria-hidden="true" />
              {t("markAllRead")}
            </Button>
            <Button variant="secondary" asChild>
              <Link href="/account/notifications">{t("settings")}</Link>
            </Button>
          </>
        }
      />
      {visible.length === 0 ? (
        <EmptyState
          icon={<Bell />}
          title={t("allCaughtUp")}
          className="mt-1"
          action={
            <Button variant="link" asChild>
              <Link href="/account/notifications">{t("manageSettings")}</Link>
            </Button>
          }
        />
      ) : showPrioritySections ? (
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-2">
            <h2 className="px-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("groupPriority")}</h2>
            <div className="divide-y divide-border rounded-lg border border-border bg-card">{renderRows(highRows)}</div>
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="px-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("groupOther")}</h2>
            <div className="divide-y divide-border rounded-lg border border-border bg-card">{renderRows(normalRows)}</div>
          </section>
        </div>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border bg-card">{renderRows(visible)}</div>
      )}
    </div>
  );
}
