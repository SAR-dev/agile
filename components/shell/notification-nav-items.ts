import { Archive, AtSign, Bell, BellOff, Inbox } from "lucide-react";
import type { NavT, SidebarItem } from "@/components/shell/nav-items";
import type { NotificationFilter } from "@/components/shell/shell-nav";

/**
 * Notifications sidebar: one linkable item per inbox filter (`?filter=`). Counts are shown for the
 * filters where a number helps (unread, mentions, snoozed); a zero count renders no pill.
 */
export function notificationSidebarItems({
  t,
  workspaceSlug,
  filter,
  counts,
}: {
  t: NavT;
  workspaceSlug: string;
  filter: NotificationFilter;
  counts?: { unread: number; mentions: number; snoozed: number };
}): SidebarItem[] {
  const base = `/w/${workspaceSlug}/notifications`;
  const item = (id: NotificationFilter, label: string, icon: SidebarItem["icon"], badge?: number): SidebarItem => ({
    id,
    label,
    href: id === "all" ? base : `${base}?filter=${id}`,
    icon,
    active: filter === id,
    badge,
  });
  return [
    item("all", t("filterAll"), Inbox),
    item("unread", t("filterUnread"), Bell, counts?.unread),
    item("mentions", t("filterMentions"), AtSign, counts?.mentions),
    item("snoozed", t("filterSnoozed"), BellOff, counts?.snoozed),
    item("archived", t("filterArchived"), Archive),
  ];
}
