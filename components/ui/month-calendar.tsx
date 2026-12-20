"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { IssueKey } from "@/components/ui/issue-meta";
import type { StatusCategory } from "@/components/ui/lozenge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { monthGrid, toISODate } from "@/lib/schedule";
import { cn } from "@/lib/utils";

export type MonthCalendarEntry = {
  id: string;
  label: string;
  projectKey?: string;
  number?: number;
  /** Status bucket, shown as a dot on the chip (full label on the start-day chip). */
  category?: StatusCategory;
  statusName?: string;
  /** ISO start date of a start-to-due span; the entry repeats (as a continuation bar) until `endDate`. */
  startDate?: string;
  endDate?: string;
  /** Entry flavor (issue entries are the default). */
  kind?: "issue" | "meeting";
  /** Timed start label shown on the chip, e.g. "10:00". */
  timeLabel?: string;
  /** Due date already passed while the issue is still open. */
  overdue?: boolean;
  /** Dimmed chip, for history that stays visible (archived meetings). */
  muted?: boolean;
};

const CATEGORY_DOT: Record<StatusCategory, string> = {
  todo: "bg-status-todo-bar",
  doing: "bg-status-progress-bar",
  done: "bg-status-done-bar",
};

export type MonthCalendarDay = {
  /** ISO date (yyyy-mm-dd). */
  date: string;
  entries?: MonthCalendarEntry[];
};

type MonthCalendarProps = {
  /** Any date inside the shown month. */
  month: Date;
  /** The viewer's date (yyyy-mm-dd) in their time zone; defaults to the UTC date. */
  today?: string;
  days?: MonthCalendarDay[];
  onMonthChange?: (month: Date) => void;
  onSelectDay?: (date: string) => void;
  onSelectEntry?: (id: string) => void;
  maxChipsPerDay?: number;
  disabled?: boolean;
  /** Hide the built-in month header (render your own toolbar above, e.g. with filters). */
  hideToolbar?: boolean;
  className?: string;
};

const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** The "+N more" trigger/popover for a crowded day: lists every hidden entry as a selectable row. */
function CalendarDayOverflowPopover({
  entries,
  countLabel,
  disabled,
  onSelect,
}: {
  entries: MonthCalendarEntry[];
  countLabel: string;
  disabled?: boolean;
  onSelect?: (id: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  if (entries.length === 0) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={countLabel}
          className="relative z-10 hidden w-fit px-0.5 text-left text-[11px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 sm:block"
        >
          +{entries.length}
        </button>
      </PopoverTrigger>
      <PopoverContent data-slot="calendar-day-overflow-popover" className="w-60 p-1" align="start">
        <ul className="flex flex-col">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onSelect?.(entry.id);
                  setOpen(false);
                }}
                className="flex min-h-8 w-full min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {entry.projectKey && entry.number != null ? (
                  <IssueKey projectKey={entry.projectKey} number={entry.number} className="shrink-0 text-[11px]" />
                ) : null}
                {entry.category ? (
                  <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", CATEGORY_DOT[entry.category])} />
                ) : null}
                {entry.timeLabel ? <span className="shrink-0 text-muted-foreground tabular-nums">{entry.timeLabel}</span> : null}
                <span className="min-w-0 truncate">{entry.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Month grid with issue chips per day, overflow "+n" and a drag/select target per day (Wave 0). */
function MonthCalendar({
  month,
  today,
  days = [],
  onMonthChange,
  onSelectDay,
  onSelectEntry,
  maxChipsPerDay = 2,
  disabled,
  hideToolbar,
  className,
}: MonthCalendarProps) {
  const t = useTranslations("sharedUi.calendar");
  const tc = useTranslations("common");
  const locale = useLocale();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [internalMonth, setInternalMonth] = React.useState(() => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1)));
  // Uncontrolled callers may still move the month from outside via the `month` prop.
  React.useEffect(() => {
    const next = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1));
    setInternalMonth((current) => (current.getTime() === next.getTime() ? current : next));
  }, [month]);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [focusISO, setFocusISO] = React.useState<string | null>(null);
  const pendingFocus = React.useRef<string | null>(null);
  const shown = onMonthChange ? month : internalMonth;
  const weeks = React.useMemo(() => monthGrid(shown), [shown]);
  const gridISO = React.useMemo(() => new Set(weeks.flat().map(toISODate)), [weeks]);
  const byDate = React.useMemo(() => new Map(days.map((day) => [day.date, day.entries ?? []])), [days]);
  const monthFormat = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const dayFormat = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" });
  // The viewer's date comes from the caller when it knows the time zone; the UTC date is only a fallback.
  const todayISO = today ?? toISODate(new Date());
  const monthPrefix = toISODate(new Date(Date.UTC(shown.getUTCFullYear(), shown.getUTCMonth(), 1))).slice(0, 7);

  // Agenda day (narrow screens): the tapped day, else today, else the first day with entries, else the 1st.
  const agendaISO = React.useMemo(() => {
    if (selected?.startsWith(monthPrefix)) return selected;
    if (todayISO.startsWith(monthPrefix)) return todayISO;
    const firstWithEntries = [...byDate.entries()]
      .filter(([iso, list]) => iso.startsWith(monthPrefix) && list.length > 0)
      .map(([iso]) => iso)
      .sort()[0];
    return firstWithEntries ?? `${monthPrefix}-01`;
  }, [selected, monthPrefix, todayISO, byDate]);
  const tabISO = focusISO && gridISO.has(focusISO) ? focusISO : agendaISO;
  const agendaEntries = byDate.get(agendaISO) ?? [];

  const shift = (delta: number) => {
    const next = new Date(Date.UTC(shown.getUTCFullYear(), shown.getUTCMonth() + delta, 1));
    if (onMonthChange) onMonthChange(next);
    else setInternalMonth(next);
  };

  React.useEffect(() => {
    const target = pendingFocus.current;
    if (!target || !gridISO.has(target)) return;
    pendingFocus.current = null;
    rootRef.current?.querySelector<HTMLButtonElement>(`[data-day-button="${target}"]`)?.focus();
  }, [gridISO]);

  const moveFocus = (from: string, key: string): boolean => {
    const date = new Date(`${from}T00:00:00Z`);
    const day = (date.getUTCDay() + 6) % 7; // Monday = 0
    let target: Date;
    if (key === "ArrowLeft") target = new Date(date.getTime() - 86_400_000);
    else if (key === "ArrowRight") target = new Date(date.getTime() + 86_400_000);
    else if (key === "ArrowUp") target = new Date(date.getTime() - 7 * 86_400_000);
    else if (key === "ArrowDown") target = new Date(date.getTime() + 7 * 86_400_000);
    else if (key === "Home") target = new Date(date.getTime() - day * 86_400_000);
    else if (key === "End") target = new Date(date.getTime() + (6 - day) * 86_400_000);
    else if (key === "PageUp" || key === "PageDown") {
      const delta = key === "PageUp" ? -1 : 1;
      const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + delta + 1, 0)).getUTCDate();
      target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + delta, Math.min(date.getUTCDate(), lastDay)));
    } else return false;
    const iso = toISODate(target);
    setFocusISO(iso);
    if (gridISO.has(iso)) {
      rootRef.current?.querySelector<HTMLButtonElement>(`[data-day-button="${iso}"]`)?.focus();
    } else {
      pendingFocus.current = iso;
      const next = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), 1));
      if (onMonthChange) onMonthChange(next);
      else setInternalMonth(next);
    }
    return true;
  };

  return (
    <div
      ref={rootRef}
      data-slot="month-calendar"
      className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card p-2", className)}
    >
      {hideToolbar ? null : (
        <div className="flex items-center gap-1 px-1">
          <span className="text-sm font-semibold" aria-live="polite">
            {monthFormat.format(shown)}
          </span>
          <div className="flex-1" />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={tc("previousMonth")}
            onClick={() => shift(-1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={tc("nextMonth")} onClick={() => shift(1)}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAY_KEYS.map((key) => (
          <span key={key} className="px-1 text-center text-[11px] font-semibold text-muted-foreground sm:text-left">
            {tc(`weekdays.${key}`)}
          </span>
        ))}
        {weeks.flat().map((date) => {
          const iso = toISODate(date);
          const entries = byDate.get(iso) ?? [];
          const inMonth = date.getUTCMonth() === shown.getUTCMonth();
          const isToday = iso === todayISO;
          const isAgenda = iso === agendaISO;
          const shownEntries = entries.slice(0, maxChipsPerDay);
          const extra = entries.length - shownEntries.length;
          const label = [
            dayFormat.format(date),
            isToday ? t("today") : null,
            entries.length > 0 ? t("entryCount", { count: entries.length }) : null,
          ]
            .filter(Boolean)
            .join(", ");
          return (
            <div
              key={iso}
              data-droppable-day={iso}
              className={cn(
                "relative flex min-h-12 flex-col items-center gap-0.5 rounded-md border border-border/60 p-1 sm:min-h-16 sm:items-stretch",
                !inMonth && "bg-muted/60",
                isToday && "border-primary bg-primary-subtle/40",
                isAgenda && "max-sm:ring-2 max-sm:ring-primary/50",
              )}
            >
              <button
                type="button"
                data-day-button={iso}
                disabled={disabled}
                tabIndex={iso === tabISO ? 0 : -1}
                aria-label={label}
                aria-current={isToday ? "date" : undefined}
                onFocus={() => setFocusISO(iso)}
                onClick={() => {
                  setSelected(iso);
                  onSelectDay?.(iso);
                }}
                onKeyDown={(event) => {
                  if (event.altKey || event.ctrlKey || event.metaKey) return;
                  if (moveFocus(iso, event.key)) event.preventDefault();
                }}
                className="rounded px-0.5 font-mono text-[11px] text-muted-foreground outline-none after:absolute after:inset-0 after:rounded-md after:content-[''] hover:bg-accent focus-visible:after:ring-2 focus-visible:after:ring-ring/60 disabled:cursor-default sm:min-h-6 sm:min-w-6 sm:self-start sm:after:static sm:after:inset-auto sm:focus-visible:ring-2 sm:focus-visible:ring-ring/40 sm:focus-visible:after:ring-0"
              >
                {date.getUTCDate()}
              </button>
              {entries.length > 0 ? (
                <span aria-hidden="true" className="flex items-center gap-0.5 text-[11px] text-foreground sm:hidden">
                  <span className="size-1.5 rounded-full bg-primary" />
                  {entries.length > 1 ? entries.length : null}
                </span>
              ) : null}
              {shownEntries.map((entry) => {
                const isSpan = Boolean(entry.startDate && entry.endDate && entry.startDate !== entry.endDate);
                const isContinuation = Boolean(entry.startDate && entry.startDate < iso);
                const entryLabel = `${
                  isSpan
                    ? `${entry.label} (${entry.projectKey && entry.number != null ? `${entry.projectKey}-${entry.number} · ` : ""}${entry.startDate} → ${entry.endDate})`
                    : entry.label
                }${entry.overdue ? ` (${t("overdueEntry")})` : ""}`;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    disabled={disabled}
                    aria-label={entryLabel}
                    title={isSpan ? entryLabel : undefined}
                    onClick={() => onSelectEntry?.(entry.id)}
                    className={cn(
                      "relative z-10 hidden min-h-6 min-w-0 items-center gap-1 truncate rounded px-1 py-0.5 text-left text-[11px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 sm:flex",
                      isContinuation ? "bg-primary-subtle text-primary-strong" : "bg-secondary",
                      entry.muted && "opacity-60",
                    )}
                  >
                    {entry.projectKey && entry.number != null && !isContinuation ? (
                      <IssueKey projectKey={entry.projectKey} number={entry.number} className="shrink-0 text-[11px]" />
                    ) : null}
                    {entry.category ? (
                      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", CATEGORY_DOT[entry.category])} />
                    ) : null}
                    {entry.overdue ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-destructive" /> : null}
                    {entry.timeLabel && !isContinuation ? (
                      <span className="shrink-0 text-muted-foreground tabular-nums">{entry.timeLabel}</span>
                    ) : null}
                    <span className="min-w-0 truncate">{entry.label}</span>
                  </button>
                );
              })}
              {extra > 0 ? (
                <CalendarDayOverflowPopover
                  entries={entries.slice(maxChipsPerDay)}
                  countLabel={t("more", { count: extra })}
                  disabled={disabled}
                  onSelect={onSelectEntry}
                />
              ) : null}
            </div>
          );
        })}
      </div>
      <div data-slot="month-calendar-agenda" className="flex flex-col gap-1 border-t border-border pt-2 sm:hidden">
        <p className="px-1 text-xs font-semibold">{dayFormat.format(new Date(`${agendaISO}T00:00:00Z`))}</p>
        {agendaEntries.length === 0 ? (
          <p className="px-1 text-sm text-muted-foreground">{t("agendaEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {agendaEntries.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectEntry?.(entry.id)}
                  className="flex min-h-9 w-full min-w-0 items-center gap-2 rounded-md bg-secondary px-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {entry.projectKey && entry.number != null ? <IssueKey projectKey={entry.projectKey} number={entry.number} /> : null}
                  {entry.overdue ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-destructive" /> : null}
                  <span className="min-w-0 truncate">{entry.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export type { MonthCalendarProps };
export { CalendarDayOverflowPopover, MonthCalendar };
