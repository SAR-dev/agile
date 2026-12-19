"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, PriorityIcon } from "@/components/ui/issue-meta";
import type { StatusCategory } from "@/components/ui/lozenge";
import { CALENDAR_DRAG_TYPE, CALENDAR_TRAY_DRAG_TYPE, type CalendarDayEntry } from "@/lib/projects/calendar-model";
import { cn } from "@/lib/utils";

const CATEGORY_DOT: Record<StatusCategory, string> = {
  todo: "bg-status-todo-bar",
  doing: "bg-status-progress-bar",
  done: "bg-status-done-bar",
};

/**
 * Week view: one column per day with the issues and meetings of that day.
 * A span that continues from a neighbouring day gets an arrow instead of
 * pretending the issue starts again. Entries (and tray chips) can be dragged
 * onto a day; the drop handler decides whether it is a move or a schedule.
 */
export function WeekCalendar({
  week,
  onSelect,
  onDropEntry,
  onSchedule,
}: {
  week: { date: string; entries: CalendarDayEntry[] }[];
  onSelect: (id: string) => void;
  onDropEntry: (id: string, date: string) => void;
  onSchedule: (id: string, date: string) => void;
}) {
  const locale = useLocale();
  const t = useTranslations("calendarView");
  const [over, setOver] = React.useState<string | null>(null);

  const drop = (event: React.DragEvent, date: string) => {
    event.preventDefault();
    setOver(null);
    const trayId = event.dataTransfer.getData(CALENDAR_TRAY_DRAG_TYPE);
    if (trayId) {
      onSchedule(trayId, date);
      return;
    }
    const entryId = event.dataTransfer.getData(CALENDAR_DRAG_TYPE);
    if (entryId) onDropEntry(entryId, date);
  };

  return (
    <div className="grid gap-2 md:grid-cols-7" data-slot="week-calendar">
      {week.map(({ date, entries }) => {
        const day = new Date(`${date}T00:00:00Z`);
        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: the day is a drop target, not a control
          <section
            key={date}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setOver(date);
            }}
            onDragLeave={() => setOver((current) => (current === date ? null : current))}
            onDrop={(event) => drop(event, date)}
            className={cn(
              "flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card p-2 transition-colors md:min-h-44",
              over === date && "border-primary bg-primary-subtle/40",
            )}
          >
            <h3 className="flex items-baseline justify-between gap-1 border-b border-border pb-1 text-xs">
              <span className="font-semibold">{new Intl.DateTimeFormat(locale, { weekday: "short" }).format(day)}</span>
              <span className="font-mono text-muted-foreground">{new Intl.DateTimeFormat(locale, { day: "numeric" }).format(day)}</span>
            </h3>
            {entries.length === 0 ? (
              <p className="text-xs text-muted-foreground">–</p>
            ) : (
              entries.map((entry) => (
                <button
                  key={`${entry.id}-${date}`}
                  type="button"
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData(CALENDAR_DRAG_TYPE, entry.id);
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  onClick={() => onSelect(entry.id)}
                  title={entry.label}
                  className={cn(
                    "flex min-w-0 cursor-grab flex-col gap-0.5 rounded-md px-1.5 py-1 text-left text-xs transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none active:cursor-grabbing",
                    entry.kind === "meeting" && "bg-rail/60",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", CATEGORY_DOT[entry.category])} />
                    {entry.continuesBefore ? <span className="shrink-0 text-muted-foreground">←</span> : null}
                    <span className="min-w-0 flex-1 truncate font-medium">{entry.label}</span>
                    {entry.continuesAfter ? <span className="shrink-0 text-muted-foreground">→</span> : null}
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 pl-3 text-[11px] text-muted-foreground">
                    {entry.timeLabel ? <span className="font-mono">{entry.timeLabel}</span> : null}
                    {entry.projectKey && entry.number ? <IssueKey projectKey={entry.projectKey} number={entry.number} /> : null}
                    {entry.blocked ? (
                      <span className="text-destructive" title={t("blocked")}>
                        ●
                      </span>
                    ) : null}
                    {entry.priority ? <PriorityIcon priority={entry.priority} /> : null}
                    {entry.assignee ? (
                      <UserAvatar
                        id={entry.assignee.id}
                        name={entry.assignee.name}
                        src={entry.assignee.avatarUrl}
                        className="ml-auto size-4"
                      />
                    ) : null}
                  </span>
                </button>
              ))
            )}
          </section>
        );
      })}
    </div>
  );
}
