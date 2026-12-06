import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import * as notificationService from "@/lib/notifications/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { NotificationsClient } from "./notifications-client";

export const instant = false;

const dayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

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

function parseIssueKey(value: string): { projectKey: string; number: number } | null {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(value.trim().toUpperCase());
  return match ? { projectKey: match[1], number: Number(match[2]) } : null;
}

export default async function NotificationsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [notifications, unreadCount, recent] = await Promise.all([
    notificationService.listForWorkspace(ctx, workspace.id),
    notificationService.unreadCount(ctx, workspace.id),
    notificationService.listRecent(ctx, workspace.id, 5),
  ]);

  const items = notifications
    .map((notification) => {
      const createdAt = toIso(notification.createdAt);
      const issueKey = asText(notification.issueKey);
      return {
        id: notification.id,
        actor: { id: asText(notification.actor?.id), name: asText(notification.actor?.name) || "Someone" },
        type: asText(notification.type),
        kind: asText(notification.kind),
        issueKey,
        parsed: parseIssueKey(issueKey),
        issueTitle: asText(notification.issueTitle),
        pageTitle: asText(notification.pageTitle),
        excerpt: asText(notification.excerpt),
        createdAt,
        date: createdAt.slice(0, 10),
        dayLabel: format(createdAt, dayFormatter),
        time: format(createdAt, timeFormatter),
        read: notification.read === true,
        targetHref: asText(notification.targetHref),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="notifications"
      breadcrumb={[workspace.name, "Notifications"]}
      notifications={{ unreadCount, items: recent, href: `/w/${workspace.slug}/notifications`, workspaceId: workspace.id }}
    >
      <NotificationsClient items={items} workspaceId={workspace.id} />
    </AppFrame>
  );
}
