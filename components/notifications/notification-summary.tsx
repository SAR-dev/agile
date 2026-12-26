"use client";

import { useLocale, useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { formatDate } from "@/lib/format/date";
import { type NotificationView, notificationVerbKey } from "@/lib/notifications/types";

/** The bell and the Mentions view share this date label (absolute short date). */
export function notificationTime(value: unknown, locale: string): string {
  const date = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return formatDate(date.toISOString(), locale);
}

/**
 * The one notification line: actor, activity sentence with the ticket key (or
 * page title), excerpt, time and the unread dot. It renders bare children so
 * the parent owns the row (a dropdown item or a link).
 */
export function NotificationSummary({ item }: { item: NotificationView }) {
  const t = useTranslations("shell");
  const te = useTranslations("enums");
  const tc = useTranslations("common");
  const locale = useLocale();
  return (
    <>
      <UserAvatar id={item.actor.id} name={item.actor.name} src={item.actor.src} className="mt-0.5 size-6" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">
          <span className="font-medium">{item.actor.name || tc("someone")}</span> {te(notificationVerbKey(item.type))}{" "}
          {item.ticketKey || item.pageTitle}
        </span>
        {item.excerpt ? <span className="block truncate text-xs text-muted-foreground">{item.excerpt}</span> : null}
        <span className="block text-xs text-muted-foreground">{notificationTime(item.createdAt, locale)}</span>
      </span>
      {!item.read ? <span role="img" aria-label={t("unreadDot")} className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" /> : null}
    </>
  );
}
