"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { layoutDayBlocks, MINUTES_PER_DAY, visibleEnd } from "@/lib/calendar/week-layout";
import { zonedParts } from "@/lib/calendar/zoned";
import type { WeekDay, WeekTimedBlock } from "@/lib/meetings/calendar-model";
import { cn } from "@/lib/utils";

/** Height of one hour on the grid, in px. */
const HOUR_PX = 48;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const GRID_COLUMNS = "grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]";
/** The grid opens at this hour when the shown week has no "now" to scroll to. */
const DEFAULT_START_HOUR = 8;

const toPx = (minute: number) => (minute / 60) * HOUR_PX;

type Props = {
  /** The seven days to show, Monday first. */
  days: WeekDay[];
  /** The viewer's date (`YYYY-MM-DD`) in their time zone. */
  today: string;
  /** The viewer's time zone, used for the "now" line; UTC when omitted. */
  timeZone?: string;
  onSelect: (id: string) => void;
};

/**
 * Week view of the meetings calendar, laid out like Outlook: a header row with the seven days, a strip for all-day
 * meetings, then a 24-hour grid where timed meetings are blocks placed by start and sized by duration, overlapping
 * ones side by side. The grid scrolls (the header and the hour gutter stay put) and opens near the current time.
 */
export function MeetingsWeekView({ days, today, timeZone, onSelect }: Props) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const scrollRef = React.useRef<HTMLDivElement>(null);
  // The current time only exists in the browser, so it is read after mount (no server/client mismatch).
  const [nowMinute, setNowMinute] = React.useState<number | null>(null);
  const [nowDate, setNowDate] = React.useState<string | null>(null);

  React.useEffect(() => {
    const tick = () => {
      const now = zonedParts(new Date(), timeZone);
      setNowMinute(now.minute);
      setNowDate(now.date);
    };
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, [timeZone]);

  // Scroll once per shown week: an hour before now when the week holds today, else to the start of the working day.
  const weekKey = days[0]?.date;
  const showsToday = days.some((day) => day.date === today);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll only when the shown week changes, not on every minute tick.
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const minute = showsToday ? Math.max(0, (zonedParts(new Date(), timeZone).minute ?? 0) - 60) : DEFAULT_START_HOUR * 60;
    el.scrollTop = toPx(minute);
  }, [weekKey]);

  const hourLabel = React.useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: "UTC" });
    return (hour: number) => format.format(new Date(Date.UTC(2000, 0, 1, hour)));
  }, [locale]);
  const weekday = React.useMemo(() => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }), [locale]);
  const dayNumber = React.useMemo(() => new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" }), [locale]);
  const dayLong = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }),
    [locale],
  );
  const at = (date: string) => new Date(`${date}T00:00:00Z`);
  const hasAllDay = days.some((day) => day.allDay.length > 0);

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card" data-slot="week-calendar">
      <div ref={scrollRef} className="max-h-[calc(100dvh-20rem)] min-h-[24rem] overflow-y-auto">
        <div className="sticky top-0 z-20 border-b border-border bg-card">
          <div className={cn("grid", GRID_COLUMNS)}>
            <div aria-hidden="true" />
            {days.map((day) => (
              <div key={day.date} className="flex flex-col items-center gap-0.5 border-l border-border py-1.5" data-date={day.date}>
                <span className="sr-only">{dayLong.format(at(day.date))}</span>
                <span aria-hidden="true" className="text-xs text-muted-foreground">
                  {weekday.format(at(day.date))}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full text-sm font-semibold",
                    day.date === today && "bg-primary text-primary-foreground",
                  )}
                  data-today={day.date === today ? "true" : undefined}
                >
                  {dayNumber.format(at(day.date))}
                </span>
              </div>
            ))}
          </div>
          {hasAllDay ? (
            <div className={cn("grid border-t border-border", GRID_COLUMNS)} data-slot="week-all-day">
              <div className="flex items-start justify-end px-1.5 py-1 text-[11px] text-muted-foreground">{t("calendarAllDay")}</div>
              {days.map((day) => (
                <div key={day.date} className="flex min-w-0 flex-col gap-0.5 border-l border-border p-0.5">
                  {day.allDay.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onSelect(entry.id)}
                      title={entry.label}
                      className={cn(
                        "truncate rounded bg-primary-subtle px-1.5 py-0.5 text-left text-xs text-primary-strong outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
                        entry.muted && "opacity-60",
                      )}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className={cn("grid", GRID_COLUMNS)} style={{ height: HOUR_PX * 24 }} data-slot="week-grid">
          <div className="relative" aria-hidden="true">
            {HOURS.map((hour) => (
              <span
                key={hour}
                className={cn(
                  "absolute right-1.5 text-[11px] leading-none text-muted-foreground",
                  hour === 0 ? "top-0.5" : "-translate-y-1/2",
                )}
                style={hour === 0 ? undefined : { top: toPx(hour * 60) }}
              >
                {hourLabel(hour)}
              </span>
            ))}
          </div>
          {days.map((day) => (
            <WeekDayColumn
              key={day.date}
              day={day}
              label={dayLong.format(at(day.date))}
              nowMinute={nowDate === day.date ? nowMinute : null}
              onSelect={onSelect}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function WeekDayColumn({
  day,
  label,
  nowMinute,
  onSelect,
}: {
  day: WeekDay;
  label: string;
  nowMinute: number | null;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("meetings");
  const blocks = React.useMemo(() => layoutDayBlocks(day.timed), [day.timed]);
  return (
    <div className="relative border-l border-border" data-slot="week-day" data-date={day.date}>
      {HOURS.map((hour) => (
        <div key={hour} aria-hidden="true">
          {hour > 0 ? <div className="absolute inset-x-0 border-t border-border" style={{ top: toPx(hour * 60) }} /> : null}
          <div className="absolute inset-x-0 border-t border-dashed border-border/50" style={{ top: toPx(hour * 60 + 30) }} />
        </div>
      ))}
      {blocks.map(({ item, column, columns }) => (
        <WeekBlock key={item.key} block={item} column={column} columns={columns} dayLabel={label} onSelect={onSelect} />
      ))}
      {nowMinute != null ? (
        <div
          className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-destructive"
          style={{ top: toPx(Math.min(nowMinute, MINUTES_PER_DAY)) }}
          role="img"
          aria-label={t("calendarNow")}
        >
          <span aria-hidden="true" className="absolute -top-[3px] -left-1 size-2 rounded-full bg-destructive" />
        </div>
      ) : null}
    </div>
  );
}

function WeekBlock({
  block,
  column,
  columns,
  dayLabel,
  onSelect,
}: {
  block: WeekTimedBlock;
  column: number;
  columns: number;
  dayLabel: string;
  onSelect: (id: string) => void;
}) {
  const top = toPx(block.startMinute);
  const height = Math.max(toPx(visibleEnd(block) - block.startMinute), 1);
  return (
    <button
      type="button"
      onClick={() => onSelect(block.id)}
      title={`${block.label} · ${block.timeLabel}`}
      aria-label={`${block.label}, ${dayLabel}, ${block.timeLabel}`}
      data-slot="week-block"
      className={cn(
        "absolute z-[1] flex min-w-0 flex-col overflow-hidden rounded-md border-l-2 border-primary bg-primary-subtle px-1.5 py-0.5 text-left text-xs text-primary-strong outline-none ring-1 ring-card hover:bg-accent focus-visible:z-[2] focus-visible:ring-2 focus-visible:ring-ring/40",
        block.muted && "opacity-60",
        block.continuesBefore && "rounded-t-none",
        block.continuesAfter && "rounded-b-none",
      )}
      style={{ top, height, left: `calc(${(column / columns) * 100}% + 1px)`, width: `calc(${100 / columns}% - 3px)` }}
    >
      <span className="truncate font-medium leading-tight">{block.label}</span>
      {height >= 36 ? <span className="truncate text-[11px] leading-tight opacity-80">{block.timeLabel}</span> : null}
    </button>
  );
}
