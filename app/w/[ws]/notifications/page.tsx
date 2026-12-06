import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { formatDate, mockApi, parseIssueKey } from "@/lib/mock/api";
import { NotificationsClient } from "./notifications-client";

export const instant = false;

export default async function NotificationsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();

  const notifications = await mockApi.notifications(workspace.id);
  const sorted = [...notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const dates = [...new Set(sorted.map((item) => item.createdAt.slice(0, 10)))];
  const dayLabel = (date: string) => {
    if (date === dates[0]) return "Today";
    if (date === dates[1]) return "Yesterday";
    return formatDate(`${date}T00:00:00Z`);
  };

  const items = sorted.map((notification) => {
    const date = notification.createdAt.slice(0, 10);
    return {
      id: notification.id,
      actor: { id: notification.actor.id, name: notification.actor.name },
      action: notification.sentence,
      target: notification.target,
      parsed: parseIssueKey(notification.target),
      title: notification.targetTitle,
      excerpt: notification.excerpt,
      time: formatDate(notification.createdAt),
      date,
      dayLabel: dayLabel(date),
      unread: !notification.read,
      kind: notification.kind,
    };
  });

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.initials, role: workspace.role }}
      section="notifications"
      breadcrumb={[workspace.name, "Notifications"]}
    >
      <NotificationsClient items={items} base={`/w/${workspace.slug}`} />
    </AppFrame>
  );
}
