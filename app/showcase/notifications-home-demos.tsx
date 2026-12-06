"use client";

import * as React from "react";
import { ActiveSprintMiniCard } from "@/components/home/active-sprint-mini-card";
import { HomeSectionCard } from "@/components/home/home-section-card";
import { type IssueListRow, RecentRows, StarredRows } from "@/components/home/recent-starred-rows";
import { DayGroupHeader } from "@/components/notifications/day-group-header";
import { NotificationItem, type NotificationItemProps } from "@/components/notifications/notification-item";
import { NotificationSettingsMatrix } from "@/components/notifications/notification-settings-matrix";
import { Button } from "@/components/ui/button";
import { Section } from "./section";

const NOTIFICATIONS: NotificationItemProps[] = [
  {
    id: "n1",
    actor: { id: "u-ana", name: "Ana Novak" },
    action: "mentioned you in",
    projectKey: "ENG",
    number: 42,
    issueTitle: "Rate limit the login code endpoint",
    excerpt: "@you — can you check the retry window before we ship?",
    time: "12m ago",
  },
  {
    id: "n2",
    actor: { id: "u-rafi", name: "Rafi Sayed" },
    action: "assigned you to",
    projectKey: "ENG",
    number: 38,
    issueTitle: "Six-box code input with paste support",
    time: "2h ago",
  },
];

const YESTERDAY_NOTIFICATION: NotificationItemProps = {
  id: "n3",
  actor: { id: "u-kenji", name: "Kenji Tanaka" },
  action: "commented on",
  projectKey: "ENG",
  number: 31,
  issueTitle: "Empty states for filtered boards",
  excerpt: "Added the final copy to the wiki page.",
  time: "Yesterday, 4:18pm",
};

const RECENT: IssueListRow[] = [
  { id: "r1", projectKey: "ENG", number: 42, title: "Rate limit the login code endpoint", status: "in_progress", type: "task", meta: "2h" },
  { id: "r2", projectKey: "ENG", number: 38, title: "Six-box code input with paste support", status: "todo", type: "story", meta: "4h" },
  { id: "r3", projectKey: "DOC", number: 12, title: "Update the self-hosting checklist", status: "done", type: "task", meta: "1d" },
];

const STARRED: IssueListRow[] = [
  { id: "s1", projectKey: "ENG", number: 31, title: "Empty states for filtered boards", status: "in_progress", type: "bug" },
  { id: "s2", projectKey: "ENG", number: 24, title: "Fractional rank ordering for the board", status: "done", type: "story" },
];

function NotificationsDemo() {
  const [readIds, setReadIds] = React.useState<string[]>([]);
  const markRead = (id: string) => setReadIds((ids) => (ids.includes(id) ? ids : [...ids, id]));

  return (
    <div className="max-w-xl divide-y divide-border rounded-lg border border-border bg-card">
      <DayGroupHeader
        label="Today"
        count={2}
        action={
          <Button variant="ghost" size="sm" onClick={() => setReadIds(NOTIFICATIONS.map((n) => n.id))}>
            Mark all read
          </Button>
        }
      />
      {NOTIFICATIONS.slice(0, 2).map((n) => (
        <NotificationItem key={n.id} {...n} unread={!readIds.includes(n.id)} onMarkRead={markRead} />
      ))}
      <DayGroupHeader label="Yesterday" count={1} />
      <NotificationItem {...YESTERDAY_NOTIFICATION} unread={false} onMarkRead={markRead} />
    </div>
  );
}

export default function NotificationsHomeShowcase() {
  return (
    <>
      <Section title="Notifications: inbox groups and items">
        <NotificationsDemo />
        <p className="text-xs text-muted-foreground">Demo: use the check button to mark an entry as read.</p>
      </Section>

      <Section title="Notifications: day group header variants">
        <div className="max-w-xl divide-y divide-border rounded-lg border border-border bg-card">
          <DayGroupHeader label="Today" />
          <DayGroupHeader label="Yesterday" count={4} />
          <DayGroupHeader
            label="Earlier this week"
            count={12}
            action={
              <Button variant="link" size="sm">
                View all
              </Button>
            }
          />
        </div>
      </Section>

      <Section title="Notifications: settings matrix">
        <div className="rounded-lg border border-border bg-card p-3">
          <NotificationSettingsMatrix />
        </div>
      </Section>

      <Section title="Home: section card with active sprint">
        <div className="grid gap-3 md:grid-cols-2">
          <HomeSectionCard
            title="Active sprint"
            meta="Sprint 14"
            actions={
              <Button variant="secondary" size="sm">
                View sprint
              </Button>
            }
          >
            <ActiveSprintMiniCard name="Checkout revamp" daysLeft={6} completed={18} total={24} />
          </HomeSectionCard>
          <HomeSectionCard
            title="Sprint ending tomorrow"
            meta="Sprint 13"
            actions={
              <Button variant="link" size="sm">
                View board
              </Button>
            }
          >
            <ActiveSprintMiniCard name="Auth hardening" daysLeft={1} completed={12} total={13} />
          </HomeSectionCard>
        </div>
      </Section>

      <Section title="Home: recent and starred rows">
        <div className="grid gap-3 md:grid-cols-2">
          <HomeSectionCard
            title="Recent"
            meta="Last 7 days"
            actions={
              <Button variant="ghost" size="sm">
                View all
              </Button>
            }
          >
            <RecentRows items={RECENT} />
          </HomeSectionCard>
          <HomeSectionCard
            title="Starred"
            meta="3 issues"
            actions={
              <Button variant="ghost" size="sm">
                View all
              </Button>
            }
          >
            <StarredRows items={STARRED} />
          </HomeSectionCard>
        </div>
      </Section>

      <Section title="Home: empty row states">
        <div className="grid gap-3 md:grid-cols-2">
          <HomeSectionCard title="Recent">
            <RecentRows items={[]} />
          </HomeSectionCard>
          <HomeSectionCard title="Starred">
            <StarredRows items={[]} />
          </HomeSectionCard>
        </div>
      </Section>
    </>
  );
}
