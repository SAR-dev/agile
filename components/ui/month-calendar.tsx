"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { IssueKey } from "@/components/ui/issue-meta";
import { cn } from "@/lib/utils";
import { monthGrid, toISODate } from "@/lib/wave0";

export type MonthCalendarEntry = {
  id: string;
  label: string;
  projectKey?: string;
  number?: number;
};

export type MonthCalendarDay = {
  /** ISO date (yyyy-mm-dd). */
  date: string;
  entries?: MonthCalendarEntry[];
};

type MonthCalendarProps = {
  /** Any date inside the shown month. */
  month: Date;
  days?: MonthCalendarDay[];
  onMonthChange?: (month: Date) => void;
  onSelectDay?: (date: string) => void;
  onSelectEntry?: (id: string) => void;
  maxChipsPerDay?: number;
  disabled?: boolean;
  className?: string;
};

const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** Month grid with issue chips per day, overflow "+n" and a drag/select target per day (Wave 0). */
function MonthCalendar({
  month,
  days = [],
  onMonthChange,
  onSelectDay,
  onSelectEntry,
  maxChipsPerDay = 2,
  disabled,
  className,
}: MonthCalendarProps) {
  const t = useTranslations("wave0.calendar");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [internalMonth, setInternalMonth] = React.useState(() => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1)));
  const shown = onMonthChange ? month : internalMonth;
  const weeks = React.useMemo(() => monthGrid(shown), [shown]);
  const byDate = React.useMemo(() => new Map(days.map((day) => [day.date, day.entries ?? []])), [days]);
  const monthFormat = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const todayISO = toISODate(new Date());

  const shift = (delta: number) => {
    const next = new Date(Date.UTC(shown.getUTCFullYear(), shown.getUTCMonth() + delta, 1));
    if (onMonthChange) onMonthChange(next);
    else setInternalMonth(next);
  };

  return (
    <div data-slot="month-calendar" className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card p-2", className)}>
      <div className="flex items-center gap-1 px-1">
        <span className="text-sm font-semibold">{monthFormat.format(shown)}</span>
        <div className="flex-1" />
        <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={tc("previousMonth")} onClick={() => shift(-1)}>
          <ChevronLeft className="size-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={tc("nextMonth")} onClick={() => shift(1)}>
          <ChevronRight className="size-4" />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAY_KEYS.map((key) => (
          <span key={key} className="px-1 text-[11px] font-semibold text-muted-foreground">
            {tc(`weekdays.${key}`)}
          </span>
        ))}
        {weeks.flat().map((date) => {
          const iso = toISODate(date);
          const entries = byDate.get(iso) ?? [];
          const inMonth = date.getUTCMonth() === shown.getUTCMonth();
          const isToday = iso === todayISO;
          const shownEntries = entries.slice(0, maxChipsPerDay);
          const extra = entries.length - shownEntries.length;
          return (
            <div
              key={iso}
              data-droppable-day={iso}
              className={cn(
                "flex min-h-16 flex-col gap-0.5 rounded-md border border-border/60 p-1",
                !inMonth && "opacity-45",
                isToday && "border-primary bg-primary-subtle/40",
              )}
            >
              <button
                type="button"
                disabled={disabled || !onSelectDay}
                aria-label={isToday ? `${iso} (${t("today")})` : iso}
                onClick={() => onSelectDay?.(iso)}
                className="self-start rounded px-0.5 font-mono text-[11px] text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-default"
              >
                {date.getUTCDate()}
              </button>
              {shownEntries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectEntry?.(entry.id)}
                  className="flex min-w-0 items-center gap-1 truncate rounded bg-secondary px-1 py-0.5 text-left text-[11px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {entry.projectKey && entry.number != null ? (
                    <IssueKey projectKey={entry.projectKey} number={entry.number} className="text-[11px]" />
                  ) : null}
                  <span className="min-w-0 truncate">{entry.label}</span>
                </button>
              ))}
              {extra > 0 ? (
                <span role="img" className="px-0.5 text-[11px] text-muted-foreground" aria-label={t("more", { count: extra })}>
                  +{extra}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export type { MonthCalendarProps };
export { MonthCalendar };
