"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { ActiveSprintMiniCard } from "@/components/home/active-sprint-mini-card";
import { HomeSectionCard } from "@/components/home/home-section-card";
import { RecentRows, StarredRows, type TicketListRow } from "@/components/home/recent-starred-rows";
import { DayGroupHeader } from "@/components/notifications/day-group-header";
import { NotificationItem, type NotificationItemProps } from "@/components/notifications/notification-item";
import { type NotificationSettingRow, NotificationSettingsMatrix } from "@/components/notifications/notification-settings-matrix";
import { Button } from "@/components/ui/button";
import { Section } from "./section";

const RECENT: TicketListRow[] = [
  {
    id: "r1",
    projectKey: "ENG",
    number: 42,
    title: "Rate limit the login code endpoint",
    statusName: "In progress",
    category: "doing",
    type: "task",
    meta: "2h",
  },
  {
    id: "r2",
    projectKey: "ENG",
    number: 38,
    title: "Six-box code input with paste support",
    statusName: "To do",
    category: "todo",
    type: "story",
    meta: "4h",
  },
  {
    id: "r3",
    projectKey: "DOC",
    number: 12,
    title: "Update the self-hosting checklist",
    statusName: "Done",
    category: "done",
    type: "task",
    meta: "1d",
  },
];

const STARRED: TicketListRow[] = [
  {
    id: "s1",
    projectKey: "ENG",
    number: 31,
    title: "Empty states for filtered boards",
    statusName: "In progress",
    category: "doing",
    type: "bug",
  },
  {
    id: "s2",
    projectKey: "ENG",
    number: 24,
    title: "Fractional rank ordering for the board",
    statusName: "Done",
    category: "done",
    type: "story",
  },
];

function NotificationsDemo() {
  const t = useTranslations("showcase.notifications");
  const [readIds, setReadIds] = React.useState<string[]>([]);
  const markRead = (id: string) => setReadIds((ids) => (ids.includes(id) ? ids : [...ids, id]));

  const notifications: NotificationItemProps[] = [
    {
      id: "n1",
      actor: { id: "u-ana", name: "Ana Novak" },
      action: t("actionMentioned"),
      projectKey: "ENG",
      number: 42,
      ticketTitle: "Rate limit the login code endpoint",
      excerpt: "@you — can you check the retry window before we ship?",
      time: "12m ago",
    },
    {
      id: "n2",
      actor: { id: "u-rafi", name: "Rafi Sayed" },
      action: t("actionAssigned"),
      projectKey: "ENG",
      number: 38,
      ticketTitle: "Six-box code input with paste support",
      time: "2h ago",
    },
  ];
  const yesterday: NotificationItemProps = {
    id: "n3",
    actor: { id: "u-kenji", name: "Kenji Tanaka" },
    action: t("actionCommented"),
    projectKey: "ENG",
    number: 31,
    ticketTitle: "Empty states for filtered boards",
    excerpt: "Added the final copy to the wiki page.",
    time: "Yesterday, 4:18pm",
  };

  return (
    <div className="max-w-2xl divide-y divide-border rounded-lg border border-border bg-card">
      <DayGroupHeader
        label={t("today")}
        count={2}
        action={
          <Button variant="ghost" size="sm" onClick={() => setReadIds(notifications.map((n) => n.id))}>
            {t("markAllRead")}
          </Button>
        }
      />
      {notifications.slice(0, 2).map((n) => (
        <NotificationItem key={n.id} {...n} unread={!readIds.includes(n.id)} onMarkRead={markRead} />
      ))}
      <DayGroupHeader label={t("yesterday")} count={1} />
      <NotificationItem {...yesterday} unread={false} onMarkRead={markRead} />
    </div>
  );
}

function MatrixDemo() {
  const t = useTranslations("showcase.notifications");
  const [rows, setRows] = React.useState<NotificationSettingRow[]>([
    { type: "mention", label: t("matrixMentions"), description: t("matrixMentionsHint"), inApp: true, email: true },
    { type: "assigned", label: t("matrixAssigned"), description: t("matrixAssignedHint"), inApp: true, email: false },
    { type: "comment", label: t("matrixComments"), description: t("matrixCommentsHint"), inApp: false, email: false },
  ]);
  return (
    <NotificationSettingsMatrix
      rows={rows}
      onChange={(type, channel, enabled) =>
        setRows((prev) => prev.map((row) => (row.type === type ? { ...row, [channel]: enabled } : row)))
      }
    />
  );
}

export default function NotificationsHomeShowcase() {
  const t = useTranslations("showcase.notifications");
  return (
    <>
      <Section title={t("sectionInbox")} nav={t("sectionInboxNav")} group="home">
        <NotificationsDemo />
        <p className="text-xs text-muted-foreground">{t("inboxHint")}</p>
      </Section>

      <Section title={t("sectionDayGroups")} nav={t("sectionDayGroupsNav")} group="home">
        <div className="max-w-2xl divide-y divide-border rounded-lg border border-border bg-card">
          <DayGroupHeader label={t("today")} />
          <DayGroupHeader label={t("yesterday")} count={4} />
          <DayGroupHeader
            label={t("earlierThisWeek")}
            count={12}
            action={
              <Button variant="link" size="sm">
                {t("viewAll")}
              </Button>
            }
          />
        </div>
      </Section>

      <Section title={t("sectionMatrix")} nav={t("sectionMatrixNav")} group="settings">
        <div className="rounded-lg border border-border bg-card px-3 py-2">
          <MatrixDemo />
        </div>
      </Section>

      <Section title={t("sectionHomeSprint")} nav={t("sectionHomeSprintNav")} group="home">
        <div className="grid gap-3 md:grid-cols-2">
          <HomeSectionCard
            title={t("activeSprint")}
            meta={t("sprintNumber", { number: 14 })}
            actions={
              <Button variant="secondary" size="sm">
                {t("viewSprint")}
              </Button>
            }
          >
            <ActiveSprintMiniCard name="Checkout revamp" daysLeft={6} completed={18} total={24} />
          </HomeSectionCard>
          <HomeSectionCard
            title={t("sprintEndingTomorrow")}
            meta={t("sprintNumber", { number: 13 })}
            actions={
              <Button variant="link" size="sm">
                {t("viewBoard")}
              </Button>
            }
          >
            <ActiveSprintMiniCard name="Auth hardening" daysLeft={1} completed={12} total={13} />
          </HomeSectionCard>
        </div>
      </Section>

      <Section title={t("sectionHomeRows")} group="home">
        <div className="grid gap-3 md:grid-cols-2">
          <HomeSectionCard
            title={t("recent")}
            meta={t("last7Days")}
            actions={
              <Button variant="ghost" size="sm">
                {t("viewAll")}
              </Button>
            }
          >
            <RecentRows items={RECENT} />
          </HomeSectionCard>
          <HomeSectionCard
            title={t("starred")}
            meta={t("threeTickets")}
            actions={
              <Button variant="ghost" size="sm">
                {t("viewAll")}
              </Button>
            }
          >
            <StarredRows items={STARRED} />
          </HomeSectionCard>
        </div>
      </Section>

      <Section title={t("sectionHomeEmpty")} group="home">
        <div className="grid gap-3 md:grid-cols-2">
          <HomeSectionCard title={t("recent")}>
            <RecentRows items={[]} />
          </HomeSectionCard>
          <HomeSectionCard title={t("starred")}>
            <StarredRows items={[]} />
          </HomeSectionCard>
        </div>
      </Section>
    </>
  );
}
