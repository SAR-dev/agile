"use client";

import { useLocale, useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, PriorityIcon } from "@/components/ui/issue-meta";
import type { StatusCategory } from "@/components/ui/lozenge";
import { formatDate } from "@/lib/format/date";
import type { CalendarDayEntry } from "@/lib/projects/calendar-model";
import { cn } from "@/lib/utils";

const CATEGORY_DOT: Record<StatusCategory, string> = {
  todo: "bg-status-todo-bar",
  doing: "bg-status-progress-bar",
  done: "bg-status-done-bar",
};

/** What the agenda needs; both the month chips and the richer week entries satisfy it. */
export type AgendaEntry = {
  id: string;
  label: string;
  projectKey?: string;
  number?: number;
  category?: StatusCategory;
  kind?: "issue" | "meeting";
  timeLabel?: string;
  startDate?: string;
  endDate?: string;
  priority?: CalendarDayEntry["priority"];
  blocked?: boolean;
  assignee?: CalendarDayEntry["assignee"];
};

/**
 * Agenda view: a day-grouped list of what the calendar holds. Each span is
 * listed once (on its first visible day) with its date range, so a week-long
 * issue is one row instead of five.
 */
export function AgendaCalendar({ days, onSelect }: { days: { date: string; entries?: AgendaEntry[] }[]; onSelect: (id: string) => void }) {
  const locale = useLocale();
  const t = useTranslations("calendarView");
  const seen = new Set<string>();
  const groups = days
    .map(({ date, entries }) => {
      const fresh = (entries ?? []).filter((entry) => {
        if (seen.has(entry.id)) return false;
        seen.add(entry.id);
        return true;
      });
      return { date, entries: fresh };
    })
    .filter((group) => group.entries.length > 0);

  if (groups.length === 0) return <p className="text-sm text-muted-foreground">{t("empty")}</p>;

  return (
    <div className="flex flex-col gap-4" data-slot="agenda-calendar">
      {groups.map(({ date, entries }) => (
        <section key={date} className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold text-muted-foreground">{formatDate(date, locale)}</h3>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {entries.map((entry) => {
              const range =
                entry.startDate && entry.endDate && entry.startDate !== entry.endDate
                  ? `${formatDate(entry.startDate, locale)} – ${formatDate(entry.endDate, locale)}`
                  : null;
              return (
                <li key={`${entry.id}-${date}`}>
                  <button
                    type="button"
                    onClick={() => onSelect(entry.id)}
                    className="flex min-h-9 w-full items-center gap-2 px-3 text-left transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                  >
                    <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground">{entry.timeLabel ?? ""}</span>
                    <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", CATEGORY_DOT[entry.category ?? "todo"])} />
                    {entry.projectKey && entry.number ? <IssueKey projectKey={entry.projectKey} number={entry.number} /> : null}
                    <span className="min-w-0 flex-1 truncate text-sm">{entry.label}</span>
                    {range ? <span className="shrink-0 text-[11px] text-muted-foreground">{range}</span> : null}
                    {entry.blocked ? (
                      <span className="text-xs text-destructive" title={t("blocked")}>
                        ●
                      </span>
                    ) : null}
                    {entry.priority ? <PriorityIcon priority={entry.priority} /> : null}
                    {entry.assignee ? (
                      <UserAvatar id={entry.assignee.id} name={entry.assignee.name} src={entry.assignee.avatarUrl} className="size-5" />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
