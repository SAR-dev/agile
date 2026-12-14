"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { computeNextRuns, type ScheduleCadence, type ScheduleValue } from "@/lib/schedule";
import { cn } from "@/lib/utils";

type ScheduleInputProps = {
  value: ScheduleValue;
  onChange?: (value: ScheduleValue) => void;
  disabled?: boolean;
  previewCount?: number;
  className?: string;
};

const CADENCES: ScheduleCadence[] = ["daily", "weekly", "monthly"];

/** Cadence picker with a live preview of the next runs (Wave 0). */
function ScheduleInput({ value, onChange, disabled, previewCount = 3, className }: ScheduleInputProps) {
  const t = useTranslations("sharedUi.schedule");
  const tc = useTranslations("common");
  const locale = useLocale();
  const weekdays = [1, 2, 3, 4, 5, 6, 0];
  const runs = React.useMemo(() => computeNextRuns(value, new Date(), previewCount), [value, previewCount]);
  const dateFormat = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" });

  const set = (patch: Partial<ScheduleValue>) => onChange?.({ ...value, ...patch });

  return (
    <div data-slot="schedule-input" className={cn("flex flex-col gap-3 rounded-lg border border-border bg-card p-3", className)}>
      <div className="grid gap-1.5">
        <Label>{t("cadence")}</Label>
        <Select value={value.cadence} onValueChange={(cadence) => set({ cadence: cadence as ScheduleCadence })} disabled={disabled}>
          <SelectTrigger aria-label={t("cadence")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CADENCES.map((cadence) => (
              <SelectItem key={cadence} value={cadence}>
                {t(cadence)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {value.cadence === "weekly" ? (
        <div className="grid gap-1.5">
          <Label>{t("weekdays")}</Label>
          <ToggleGroup
            type="multiple"
            value={value.weekdays.map(String)}
            onValueChange={(next) => set({ weekdays: next.map(Number) })}
            disabled={disabled}
            aria-label={t("weekdays")}
            className="flex flex-wrap gap-1"
          >
            {weekdays.map((day) => (
              <ToggleGroupItem
                key={day}
                value={String(day)}
                aria-label={tc(`weekdays.${["sun", "mon", "tue", "wed", "thu", "fri", "sat"][day]}`)}
              >
                {tc(`weekdays.${["sun", "mon", "tue", "wed", "thu", "fri", "sat"][day]}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}

      {value.cadence === "monthly" ? (
        <div className="grid gap-1.5">
          <Label htmlFor="schedule-month-day">{t("monthDay")}</Label>
          <Input
            id="schedule-month-day"
            type="number"
            min={1}
            max={31}
            value={value.monthDay}
            disabled={disabled}
            onChange={(event) => set({ monthDay: Math.min(31, Math.max(1, Number(event.target.value) || 1)) })}
          />
        </div>
      ) : null}

      <div className="grid gap-1.5">
        <Label htmlFor="schedule-start">{t("startDate")}</Label>
        <Input
          id="schedule-start"
          type="date"
          value={value.startDate}
          disabled={disabled}
          onChange={(event) => set({ startDate: event.target.value })}
        />
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-semibold text-muted-foreground">{t("nextRuns")}</span>
        {runs.length > 0 ? (
          <ul className="flex flex-col gap-0.5" aria-live="polite">
            {runs.map((run) => (
              <li key={run.toISOString()} className="text-sm text-muted-foreground">
                {dateFormat.format(run)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("previewEmpty")}</p>
        )}
      </div>
    </div>
  );
}

export type { ScheduleInputProps };
export { ScheduleInput };
