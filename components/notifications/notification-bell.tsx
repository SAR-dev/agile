"use client";

import { Bell, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import type { NotificationView } from "@/lib/notifications/types";

export type NotificationBellData = {
  unreadCount: number;
  items: NotificationView[];
  href: string;
  /** Present when the caller can authorize mark-read against a workspace. */
  workspaceId?: string;
};

const BELL_ACTIONS: Record<string, string> = {
  assigned: "assigned you an issue",
  mentioned: "mentioned you",
  replied: "replied to your comment",
  commented: "commented on an issue you follow",
  status_changed: "changed an issue status",
  page_commented: "commented on a page",
};
const bellDateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function bellTime(value: unknown): string {
  if (typeof value === "string") {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? bellDateFormatter.format(timestamp) : "";
  }
  if (value instanceof Date) return bellDateFormatter.format(value.getTime());
  return "";
}

/** Top-bar bell: unread count, recent items, mark-read and a link to the full inbox. */
export function NotificationBell({ data }: { data: NotificationBellData }) {
  const router = useRouter();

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
          aria-label={data.unreadCount > 0 ? `Notifications, ${data.unreadCount} unread` : "Notifications"}
          className="relative flex size-[30px] shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
        >
          <Bell className="size-4" aria-hidden="true" />
          {data.unreadCount > 0 ? (
            <span
              className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-destructive-foreground ring-1 ring-card"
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
            Notifications
            {data.unreadCount > 0 ? (
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">{data.unreadCount} unread</span>
            ) : null}
          </span>
          {data.unreadCount > 0 && data.workspaceId ? (
            <Button variant="link" size="sm" onClick={() => void markAllRead()}>
              <Check className="size-4" aria-hidden="true" />
              Mark all read
            </Button>
          ) : null}
        </div>
        <DropdownMenuSeparator />
        <div className="max-h-80 overflow-y-auto">
          {data.items.length === 0 ? (
            <p className="px-3 py-4 text-xs text-muted-foreground">You&apos;re all caught up</p>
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
                    <span className="font-medium">{item.actor.name}</span> {BELL_ACTIONS[item.type] ?? "sent you a notification about"}{" "}
                    {item.issueKey || item.pageTitle}
                  </span>
                  {item.excerpt ? <span className="block truncate text-xs text-muted-foreground">{item.excerpt}</span> : null}
                  <span className="block text-xs text-muted-foreground">{bellTime(item.createdAt)}</span>
                </span>
                {!item.read ? <span role="img" aria-label="Unread" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" /> : null}
              </DropdownMenuItem>
            ))
          )}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={data.href}>View all</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
