"use client";

import { Bell, Check, FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DayGroupHeader } from "@/components/notifications/day-group-header";
import { NotificationItem } from "@/components/notifications/notification-item";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type Item = {
  id: string;
  actor: { id: string; name: string };
  action: string;
  target: string;
  parsed: { projectKey: string; number: number } | null;
  title: string;
  excerpt: string;
  time: string;
  date: string;
  dayLabel: string;
  unread: boolean;
  kind: "mention" | "assigned" | "reply" | "status" | "page";
};
type Tab = "all" | "unread" | "mentions";

function PageNotificationRow({
  item,
  unread,
  onMarkRead,
  base,
}: {
  item: Item;
  unread: boolean;
  onMarkRead: (id: string) => void;
  base: string;
}) {
  return (
    <article
      className={cn(
        "flex gap-3 rounded-lg border border-transparent px-2 py-2 transition-colors hover:bg-accent/60",
        unread && "bg-primary-subtle/40",
      )}
    >
      <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium">{item.actor.name}</span> {item.action}{" "}
          <Lozenge>
            <Link href={`${base}/wiki/${item.target}`} className="hover:underline">
              {item.title}
            </Link>
          </Lozenge>
        </p>
        {item.excerpt ? <p className="mt-1 truncate text-xs text-muted-foreground">{item.excerpt}</p> : null}
        <p className="mt-1 text-xs text-muted-foreground">{item.time}</p>
      </div>
      <div className="flex w-8 shrink-0 flex-col items-end gap-1">
        {unread ? <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" /> : null}
        {unread ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Mark notification from ${item.actor.name} as read`}
            onClick={() => onMarkRead(item.id)}
          >
            <Check className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </article>
  );
}

export function NotificationsClient({ items, base }: { items: Item[]; base: string }) {
  const [tab, setTab] = useState<Tab>("all");
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set(items.filter((item) => !item.unread).map((item) => item.id)));

  function markRead(id: string) {
    setReadIds((current) => new Set(current).add(id));
  }

  function markAllRead() {
    setReadIds(new Set(items.map((item) => item.id)));
    toast.success("All notifications marked as read");
  }

  const unreadCount = items.filter((item) => !readIds.has(item.id)).length;
  const visible = items.filter((item) =>
    tab === "all" ? true : tab === "unread" ? !readIds.has(item.id) : item.kind === "mention" || item.kind === "reply",
  );

  const groups: { date: string; label: string; rows: Item[] }[] = [];
  for (const item of visible) {
    let group = groups.find((entry) => entry.date === item.date);
    if (!group) {
      group = { date: item.date, label: item.dayLabel, rows: [] };
      groups.push(group);
    }
    group.rows.push(item);
  }

  function renderList() {
    if (visible.length === 0) {
      return <EmptyState icon={<Bell />} title="You're all caught up" className="mt-4" />;
    }
    return (
      <div className="mt-3 divide-y divide-border rounded-lg border border-border bg-card">
        {groups.map((group) => (
          <div key={group.date}>
            <DayGroupHeader label={group.label} count={group.rows.length} />
            {group.rows.map((item) =>
              item.parsed ? (
                <NotificationItem
                  key={item.id}
                  id={item.id}
                  actor={item.actor}
                  action={item.action}
                  projectKey={item.parsed.projectKey}
                  number={item.parsed.number}
                  issueTitle={item.title}
                  excerpt={item.excerpt}
                  time={item.time}
                  unread={!readIds.has(item.id)}
                  onMarkRead={markRead}
                />
              ) : (
                <PageNotificationRow key={item.id} item={item} unread={!readIds.has(item.id)} onMarkRead={markRead} base={base} />
              ),
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <main className="flex flex-col gap-4 p-5">
      <PageHeader
        title="Notifications"
        meta={`${unreadCount} unread`}
        actions={
          <>
            <Button variant="secondary" onClick={markAllRead} disabled={unreadCount === 0}>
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
        <TabsContent value="all">{renderList()}</TabsContent>
        <TabsContent value="unread">{renderList()}</TabsContent>
        <TabsContent value="mentions">{renderList()}</TabsContent>
      </Tabs>
    </main>
  );
}
