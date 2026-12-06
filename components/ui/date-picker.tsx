"use client";

import { CalendarDays, X } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface DatePickerProps {
  value?: Date;
  onChange?: (date?: Date) => void;
  placeholder?: string;
  className?: string;
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

function DatePicker({ value, onChange, placeholder = "Pick a date", className }: DatePickerProps) {
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            data-slot="date-picker-trigger"
            className="flex h-8 min-w-36 items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-sm outline-none transition-colors hover:bg-accent/60 focus-visible:border-primary"
          >
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
            <span className={cn(value ? "text-foreground" : "text-muted-foreground")}>
              {value ? DATE_FORMAT.format(value) : placeholder}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0">
          <Calendar
            selected={value}
            onSelect={(date) => {
              onChange?.(date);
            }}
          />
        </PopoverContent>
      </Popover>
      {value ? (
        <button
          type="button"
          aria-label="Clear date"
          onClick={() => onChange?.(undefined)}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export { DatePicker };
