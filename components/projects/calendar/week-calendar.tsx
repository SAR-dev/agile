"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, PriorityIcon } from "@/components/ui/issue-meta";
import type { StatusCategory } from "@/components/ui/lozenge";
import {
  CALENDAR_DRAG_TYPE,
  CALENDAR_TRAY_DRAG_TYPE,
  type CalendarDayEntry,
  decodeDragPayload,
  encodeDragPayload,
} from "@/lib/projects/calendar-model";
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
  today,
  onSelect,
  onDropEntry,
  onSchedule,
}: {
  week: { date: string; entries: CalendarDayEntry[] }[];
  today: string;
  onSelect: (id: string) => void;
  onDropEntry: (id: string, grabbedOn: string, date: string) => void;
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
    const payload = decodeDragPayload(event.dataTransfer.getData(CALENDAR_DRAG_TYPE));
    if (payload) onDropEntry(payload.id, payload.from, date);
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
            onDragLeave={(event) => {
              // dragleave also fires when the pointer crosses onto a child; only clear when it really leaves the day.
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              setOver((current) => (current === date ? null : current));
            }}
            onDrop={(event) => drop(event, date)}
            className={cn(
              "flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card p-2 transition-colors md:min-h-44",
              date === today && "border-primary/60",
              over === date && "border-primary bg-primary-subtle/40",
            )}
            aria-current={date === today ? "date" : undefined}
          >
            <h3 className="flex items-baseline justify-between gap-1 border-b border-border pb-1 text-xs">
              <span className="font-semibold">{new Intl.DateTimeFormat(locale, { weekday: "short" }).format(day)}</span>
              <span className={cn("font-mono", date === today ? "font-semibold text-primary-strong" : "text-muted-foreground")}>
                {new Intl.DateTimeFormat(locale, { day: "numeric" }).format(day)}
              </span>
            </h3>
            {entries.length === 0 ? (
              <p className="text-xs text-muted-foreground">–</p>
            ) : (
              entries.map((entry) => (
                <button
                  key={`${entry.id}-${date}`}
                  type="button"
                  // Meetings are not issues: dropping one would send a meeting id to the issue update.
                  draggable={entry.kind !== "meeting"}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(CALENDAR_DRAG_TYPE, encodeDragPayload({ id: entry.id, from: date }));
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  onClick={() => onSelect(entry.id)}
                  title={entry.label}
                  className={cn(
                    "flex min-w-0 flex-col gap-0.5 rounded-md px-1.5 py-1 text-left text-xs transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
                    entry.kind === "meeting" ? "bg-rail/60" : "cursor-grab active:cursor-grabbing",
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
