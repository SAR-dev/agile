"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { TicketKey } from "@/components/ui/ticket-meta";
import type { AgingGroup } from "@/lib/reports/analytics";
import { cn } from "@/lib/utils";

const SAMPLE: AgingGroup[] = [
  {
    statusKey: "in_progress",
    statusName: "In progress",
    category: "doing",
    items: [
      {
        key: "ENG-42",
        projectKey: "ENG",
        number: 42,
        title: "Fix login redirect loop",
        href: "#",
        assignee: { id: "u-ana", name: "Ana Novak" },
        ageDays: 21,
        currentDays: 21,
        stale: true,
      },
      {
        key: "ENG-43",
        projectKey: "ENG",
        number: 43,
        title: "Add retry backoff",
        href: "#",
        assignee: { id: "u-rafi", name: "Rafi Sayed" },
        ageDays: 12,
        currentDays: 2,
        stale: false,
      },
    ],
  },
  {
    statusKey: "todo",
    statusName: "To do",
    category: "todo",
    items: [
      {
        key: "ENG-7",
        projectKey: "ENG",
        number: 7,
        title: "Audit cookie flags",
        href: "#",
        assignee: null,
        ageDays: 30,
        currentDays: 30,
        stale: true,
      },
    ],
  },
];

/** Open work grouped by status, oldest first; ages past the threshold are highlighted. */
function AgingList({ groups = SAMPLE, agingDays = 14 }: { groups?: AgingGroup[]; agingDays?: number }) {
  const t = useTranslations("reports");
  if (groups.length === 0 || groups.every((group) => group.items.length === 0)) {
    return <EmptyState title={t("agingEmpty")} />;
  }
  return (
    <div data-slot="aging-list" className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">{t("agingNote", { days: agingDays })}</p>
      {groups.map((group) => (
        <div key={group.statusKey} className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold">
            {group.statusName} <span className="font-normal text-muted-foreground">({group.items.length})</span>
          </h3>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {group.items.map((item) => {
              return (
                <li key={item.key} className="flex h-9 items-center gap-2 px-3 text-sm">
                  <Link href={item.href} className="min-w-0 flex-1 truncate hover:underline">
                    <TicketKey projectKey={item.projectKey} number={item.number} />{" "}
                    <span className="text-muted-foreground">{item.title}</span>
                  </Link>
                  {item.assignee ? (
                    <PersonLink id={item.assignee.id} className="shrink-0">
                      <UserAvatar id={item.assignee.id} name={item.assignee.name} src={item.assignee.avatarUrl} className="size-5" />
                    </PersonLink>
                  ) : null}
                  <span
                    title={
                      Math.round(item.currentDays) < Math.round(item.ageDays)
                        ? t("currentRunLabel", { days: Math.round(item.currentDays) })
                        : undefined
                    }
                    className={cn(
                      "w-24 shrink-0 text-right font-mono text-xs",
                      item.stale ? "font-semibold text-priority-high" : "text-muted-foreground",
                    )}
                  >
                    {t("ageDays", { days: Math.round(item.ageDays) })}
                    {Math.round(item.currentDays) < Math.round(item.ageDays) ? (
                      <span className="font-normal text-muted-foreground"> · {t("ageDays", { days: Math.round(item.currentDays) })}</span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export { AgingList };
