"use client";

import { Bell, Check, FileText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/app/actions/notifications";
import { DayGroupHeader } from "@/components/notifications/day-group-header";
import { NotificationItem } from "@/components/notifications/notification-item";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type Item = {
  id: string;
  actor: { id: string; name: string };
  type: string;
  kind: string;
  issueKey: string;
  parsed: { projectKey: string; number: number } | null;
  issueTitle: string;
  pageTitle: string;
  excerpt: string;
  time: string;
  date: string;
  dayLabel: string;
  read: boolean;
  targetHref: string;
};
type Tab = "all" | "unread" | "mentions";

const ACTIONS: Record<string, string> = {
  assigned: "assigned you an issue in",
  mentioned: "mentioned you in",
  replied: "replied to your comment on",
  commented: "commented on an issue you follow:",
  status_changed: "changed the status of",
  page_commented: "commented on your page",
};
const MENTION_TYPES = new Set(["mentioned"]);

function sentence(item: Item): string {
  return ACTIONS[item.type] ?? "sent you a notification about";
}

function PageRow({ item, unread, onMarkRead }: { item: Item; unread: boolean; onMarkRead: (id: string) => void }) {
  const label = item.pageTitle || item.issueTitle || "notification";
  return (
    <div
      className={cn(
        "relative flex gap-3 rounded-lg border border-transparent px-2 py-2 hover:bg-accent/60",
        unread && "bg-primary-subtle/40",
      )}
    >
      <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium">{item.actor.name}</span> {sentence(item)} <Lozenge>{label}</Lozenge>
        </p>
        {item.excerpt ? <p className="mt-1 truncate text-xs text-muted-foreground">{item.excerpt}</p> : null}
        <p className="mt-1 text-xs text-muted-foreground">{item.time}</p>
      </div>
      <div className="flex w-8 shrink-0 flex-col items-end gap-1">
        {unread ? <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" /> : null}
      </div>
      <Link
        href={item.targetHref}
        aria-label={`Open ${label}`}
        onClick={() => (unread ? onMarkRead(item.id) : undefined)}
        className="absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/40"
      />
      {unread ? (
        <div className="absolute right-2 bottom-2 z-10">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Mark notification from ${item.actor.name} as read`}
            onClick={() => onMarkRead(item.id)}
          >
            <Check className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function IssueRow({ item, unread, onMarkRead }: { item: Item; unread: boolean; onMarkRead: (id: string) => void }) {
  if (!item.parsed) return <PageRow item={item} unread={unread} onMarkRead={onMarkRead} />;
  return (
    <div className="relative">
      <NotificationItem
        id={item.id}
        actor={item.actor}
        action={sentence(item)}
        projectKey={item.parsed.projectKey}
        number={item.parsed.number}
        issueTitle={item.issueTitle}
        excerpt={item.excerpt}
        time={item.time}
        unread={unread}
      />
      <Link
        href={item.targetHref}
        aria-label={`Open ${item.issueKey}`}
        onClick={() => (unread ? onMarkRead(item.id) : undefined)}
        className="absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring/40"
      />
      {unread ? (
        <div className="absolute right-2 bottom-2 z-10">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Mark notification from ${item.actor.name} as read`}
            onClick={() => onMarkRead(item.id)}
          >
            <Check className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function NotificationsClient({ items, workspaceId }: { items: Item[]; workspaceId: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set(items.filter((item) => item.read).map((item) => item.id)));
  const remaining = items.filter((item) => !readIds.has(item.id)).length;

  async function markRead(id: string) {
    setReadIds((current) => new Set(current).add(id));
    const result = await markNotificationReadAction({ workspaceId, id });
    if (!result.ok) {
      setReadIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      toast.error(result.error.message);
      return;
    }
    router.refresh();
  }

  async function markAllRead() {
    const previous = readIds;
    setReadIds(new Set(items.map((item) => item.id)));
    const result = await markAllNotificationsReadAction({ workspaceId });
    if (!result.ok) {
      setReadIds(previous);
      toast.error(result.error.message);
      return;
    }
    toast.success("All notifications marked as read");
    router.refresh();
  }

  const visible = items.filter((item) => {
    if (tab === "unread") return !readIds.has(item.id);
    if (tab === "mentions") return MENTION_TYPES.has(item.type);
    return true;
  });
  const groups: { date: string; label: string; rows: Item[] }[] = [];
  for (const item of visible) {
    let group = groups.find((entry) => entry.date === item.date);
    if (!group) {
      group = { date: item.date, label: item.dayLabel, rows: [] };
      groups.push(group);
    }
    group.rows.push(item);
  }

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <PageHeader
        title="Notifications"
        meta={`${remaining} unread · times shown in UTC`}
        actions={
          <>
            <Button variant="secondary" onClick={() => void markAllRead()} disabled={remaining === 0}>
              <Check className="size-4" aria-hidden="true" />
              Mark all read
            </Button>
            <Button variant="secondary" asChild>
              <Link href="/account/notifications">Settings</Link>
            </Button>
          </>
        }
      />
      <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="unread">Unread</TabsTrigger>
          <TabsTrigger value="mentions">Mentions</TabsTrigger>
        </TabsList>
      </Tabs>
      {visible.length === 0 ? (
        <EmptyState
          icon={<Bell />}
          title="You're all caught up"
          className="mt-1"
          action={
            <Button variant="link" asChild>
              <Link href="/account/notifications">Manage notification settings</Link>
            </Button>
          }
        />
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border bg-card">
          {groups.map((group) => (
            <div key={group.date}>
              <DayGroupHeader label={group.label} count={group.rows.length} />
              {group.rows.map((item) => (
                <IssueRow key={item.id} item={item} unread={!readIds.has(item.id)} onMarkRead={(id) => void markRead(id)} />
              ))}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
