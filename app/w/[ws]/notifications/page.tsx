import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import * as React from "react";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import * as notificationService from "@/lib/notifications/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { NotificationsClient } from "./notifications-client";

export const instant = false;

function toIso(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return "";
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function format(value: string, formatter: Intl.DateTimeFormat): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? formatter.format(timestamp) : "";
}

function parseTicketKey(value: string): { projectKey: string; number: number } | null {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(value.trim().toUpperCase());
  return match ? { projectKey: match[1], number: Number(match[2]) } : null;
}

export default async function NotificationsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, locale, notifications] = await Promise.all([
    getTranslations("notifications"),
    getLocale(),
    notificationService.listForWorkspace(ctx, workspace.id, "any"),
  ]);
  const dayFormatter = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const timeFormatter = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });

  const items = notifications.map((notification) => {
    const createdAt = toIso(notification.createdAt);
    const snoozedUntil = toIso(notification.snoozedUntil);
    const ticketKey = asText(notification.ticketKey);
    return {
      id: notification.id,
      actor: {
        id: asText(notification.actor?.id),
        name: asText(notification.actor?.name) || t("someone"),
        src: typeof notification.actor?.src === "string" ? notification.actor.src : null,
      },
      type: asText(notification.type),
      kind: asText(notification.kind),
      ticketKey,
      parsed: parseTicketKey(ticketKey),
      ticketTitle: asText(notification.ticketTitle),
      pageTitle: asText(notification.pageTitle),
      excerpt: asText(notification.excerpt),
      createdAt,
      date: createdAt.slice(0, 10),
      dayLabel: format(createdAt, dayFormatter),
      time: format(createdAt, timeFormatter),
      read: notification.read === true,
      snoozedUntil,
      snoozeLabel: snoozedUntil ? format(snoozedUntil, timeFormatter) : "",
      archived: notification.archived === true,
      priority: asText(notification.priority) || "normal",
      targetHref: asText(notification.targetHref),
    };
  });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, t("title")]} />
      <React.Suspense fallback={null}>
        <NotificationsClient items={items} workspaceId={workspace.id} />
      </React.Suspense>
    </>
  );
}
