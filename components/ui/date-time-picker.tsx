"use client";

import { CalendarDays } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type DateTimeValue = { date: Date | undefined; time: string };

type DateTimePickerProps = {
  value: DateTimeValue;
  onChange?: (value: DateTimeValue) => void;
  /** Earliest day that can be picked. */
  min?: Date;
  disabled?: boolean;
  dateInvalid?: boolean;
  timeInvalid?: boolean;
  /** Id of the hint or error text for both controls. */
  describedBy?: string;
  className?: string;
};

/** A themed calendar popover and a typed 24-hour time, in place of the browser's `datetime-local`. */
function DateTimePicker({ value, onChange, min, disabled, dateInvalid, timeInvalid, describedBy, className }: DateTimePickerProps) {
  const t = useTranslations("sharedUi.dateTimePicker");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const label = value.date ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(value.date) : t("pickDate");

  return (
    <div data-slot="date-time-picker" className={cn("flex gap-2", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            aria-label={t("dateLabel", { date: label })}
            aria-invalid={dateInvalid || undefined}
            aria-describedby={describedBy}
            className="min-w-0 flex-1 justify-start aria-invalid:border-destructive"
          >
            <CalendarDays aria-hidden="true" className="size-4" />
            {label}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0">
          <Calendar
            selected={value.date}
            min={min}
            onSelect={(date) => {
              onChange?.({ ...value, date });
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      <Input
        className="w-20 shrink-0 tabular-nums"
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        placeholder={t("timePlaceholder")}
        aria-label={t("timeLabel")}
        aria-invalid={timeInvalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        value={value.time}
        onChange={(event) => onChange?.({ ...value, time: event.target.value })}
      />
    </div>
  );
}

export type { DateTimePickerProps, DateTimeValue };
export { DateTimePicker };
