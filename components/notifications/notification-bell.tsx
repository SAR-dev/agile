"use client";

import { Bell, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/app/actions/notifications";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDate } from "@/lib/format/date";
import { type NotificationView, notificationVerbKey } from "@/lib/notifications/types";

export type NotificationBellData = {
  unreadCount: number;
  items: NotificationView[];
  href: string;
  /** Present when the caller can authorize mark-read against a workspace. */
  workspaceId?: string;
};

/** Wave 0 extension (B2): realtime channel state shown next to the bell heading. */
export type NotificationLiveState = "live" | "connecting" | "off";

/** Wave 0 extension (B2): group inbox items by priority, highest first, preserving in-group order. */
export function groupByPriority<T>(
  items: readonly T[],
  priorityOf: (item: T) => string | null | undefined,
): { priority: string; items: T[] }[] {
  const order = ["highest", "high", "medium", "low", "lowest"];
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const priority = priorityOf(item) ?? "none";
    const group = groups.get(priority) ?? [];
    group.push(item);
    groups.set(priority, group);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([priority, group]) => ({ priority, items: group }));
}

function bellTime(value: unknown, locale: string): string {
  const date = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return formatDate(date.toISOString(), locale);
}

/** Top-bar bell: unread count, recent items, mark-read and a link to the full inbox. Wave 0: optional live-update state. */
export function NotificationBell({ data, live }: { data: NotificationBellData; live?: NotificationLiveState }) {
  const router = useRouter();
  const t = useTranslations("shell");
  const ta = useTranslations("wave0.notificationAction");
  const te = useTranslations("enums");
  const locale = useLocale();

  async function markRead(id: string) {
    if (!data.workspaceId) return;
    const result = await markNotificationReadAction({ workspaceId: data.workspaceId, id });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    router.refresh();
  }

  async function markAllRead() {
    if (!data.workspaceId) return;
    const result = await markAllNotificationsReadAction({ workspaceId: data.workspaceId });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={data.unreadCount > 0 ? t("notificationsUnread", { count: data.unreadCount }) : t("notifications")}
          className="relative flex size-[30px] shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
        >
          <Bell className="size-4" aria-hidden="true" />
          {data.unreadCount > 0 ? (
            <span
              className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[11px] leading-none font-semibold text-destructive-foreground ring-1 ring-card"
              aria-hidden="true"
            >
              {data.unreadCount > 9 ? "9+" : data.unreadCount}
            </span>
          ) : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-1rem)] p-0">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="text-sm font-semibold">
            {t("notifications")}
            {data.unreadCount > 0 ? (
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">{t("unread", { count: data.unreadCount })}</span>
            ) : null}
            {live && live !== "off" ? (
              <span className="ml-1.5 inline-flex items-center gap-1 text-[11px] font-normal text-muted-foreground">
                <span
                  aria-hidden="true"
                  className={live === "live" ? "size-1.5 rounded-full bg-primary" : "size-1.5 animate-pulse rounded-full bg-border-strong"}
                />
                {live === "live" ? ta("live") : ta("connecting")}
              </span>
            ) : null}
          </span>
          {data.unreadCount > 0 && data.workspaceId ? (
            <Button variant="link" size="sm" onClick={() => void markAllRead()}>
              <Check className="size-4" aria-hidden="true" />
              {t("markAllRead")}
            </Button>
          ) : null}
        </div>
        <DropdownMenuSeparator />
        <div className="max-h-80 overflow-y-auto">
          {data.items.length === 0 ? (
            <p className="px-3 py-4 text-xs text-muted-foreground">{t("allCaughtUp")}</p>
          ) : (
            data.items.slice(0, 5).map((item) => (
              <DropdownMenuItem
                key={item.id}
                className="h-auto items-start gap-2 py-2"
                onSelect={() => {
                  if (!item.read && data.workspaceId) void markRead(item.id);
                  router.push(item.targetHref);
                }}
              >
                <UserAvatar id={item.actor.id} name={item.actor.name} className="mt-0.5 size-6" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">
                    <span className="font-medium">{item.actor.name}</span> {te(notificationVerbKey(item.type))}{" "}
                    {item.issueKey || item.pageTitle}
                  </span>
                  {item.excerpt ? <span className="block truncate text-xs text-muted-foreground">{item.excerpt}</span> : null}
                  <span className="block text-xs text-muted-foreground">{bellTime(item.createdAt, locale)}</span>
                </span>
                {!item.read ? (
                  <span role="img" aria-label={t("unreadDot")} className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                ) : null}
              </DropdownMenuItem>
            ))
          )}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={data.href}>{t("viewAll")}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
