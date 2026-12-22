"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface CalendarProps {
  selected?: Date;
  onSelect?: (date: Date) => void;
  className?: string;
  /** Days before this one cannot be picked. */
  min?: Date;
}

const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
/** Deterministic SSR fallback; replaced with the real month in an effect after mount. */
const FALLBACK_MONTH = Date.UTC(2026, 0, 1);

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function Calendar({ selected, onSelect, className, min }: CalendarProps) {
  const t = useTranslations("common");
  const locale = useLocale();
  const monthFormat = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" });
  const fullDateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "long" });
  const [month, setMonth] = useState(() => {
    if (!selected) return FALLBACK_MONTH;
    const initial = new Date(selected.getTime());
    initial.setDate(1);
    return initial.getTime();
  });
  const [today, setToday] = useState<number | null>(null);
  const selectedTime = selected?.getTime();

  useEffect(() => {
    const now = new Date();
    setToday(now.getTime());
    const reference = selectedTime !== undefined ? new Date(selectedTime) : now;
    setMonth(new Date(reference.getFullYear(), reference.getMonth(), 1).getTime());
  }, [selectedTime]);

  const view = new Date(month);
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const offset = first.getDay();
  const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells: { key: string; date: Date | null }[] = [];
  for (let slot = 0; slot < offset; slot += 1) cells.push({ key: `lead-${slot}`, date: null });
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(view.getFullYear(), view.getMonth(), day);
    cells.push({ key: date.toISOString(), date });
  }
  for (let slot = cells.length; slot % 7 !== 0; slot += 1) cells.push({ key: `trail-${slot}`, date: null });

  const earliest = min ? new Date(min.getFullYear(), min.getMonth(), min.getDate()) : null;

  function shiftMonth(amount: number) {
    setMonth(new Date(view.getFullYear(), view.getMonth() + amount, 1).getTime());
  }

  return (
    <div data-slot="calendar" className={cn("w-64 p-2", className)}>
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          aria-label={t("previousMonth")}
          onClick={() => shiftMonth(-1)}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
        >
          <ChevronLeft className="size-4" />
        </button>
        <span className="text-sm font-semibold">{monthFormat.format(view)}</span>
        <button
          type="button"
          aria-label={t("nextMonth")}
          onClick={() => shiftMonth(1)}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAY_KEYS.map((day) => (
          <div key={day} className="flex h-7 items-center justify-center text-[11px] font-medium text-muted-foreground">
            {t(`weekdays.${day}`)}
          </div>
        ))}
        {cells.map(({ key, date }) =>
          date ? (
            <button
              key={key}
              type="button"
              aria-label={fullDateFormat.format(date)}
              aria-pressed={selected ? sameDay(date, selected) : false}
              disabled={earliest !== null && date < earliest}
              onClick={() => onSelect?.(date)}
              className={cn(
                "flex size-7 items-center justify-center rounded-md text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-40",
                selected && sameDay(date, selected) && "bg-primary font-semibold text-primary-foreground hover:bg-primary",
                !selected && today !== null && sameDay(date, new Date(today)) && "border border-border-strong",
              )}
            >
              {date.getDate()}
            </button>
          ) : (
            <span key={key} />
          ),
        )}
      </div>
    </div>
  );
}

export { Calendar };
