"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { DueDatePicker } from "@/components/tickets/pickers/due-date-picker";
import { formatIsoDate, startAfterDue } from "./gantt-model";

/** Static start-date picker reference for the Gantt showcase. */
export function StartDatePickerDemo() {
  const t = useTranslations("showcase");
  const locale = useLocale();
  const [start, setStart] = React.useState("2026-01-12");
  const [due, setDue] = React.useState("2026-01-30");
  const invalid = startAfterDue(start, due);
  return (
    <div className="flex max-w-md flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <DueDatePicker
          field="start"
          value={start}
          onValueChange={setStart}
          ariaInvalid={invalid}
          ariaDescribedBy={invalid ? "demo-start-date-error" : undefined}
        />
        <DueDatePicker
          value={due}
          onValueChange={setDue}
          ariaInvalid={invalid}
          ariaDescribedBy={invalid ? "demo-start-date-error" : undefined}
        />
      </div>
      {invalid ? (
        <p id="demo-start-date-error" role="alert" className="text-xs text-destructive">
          {t("ganttStartAfterDue", { start: formatIsoDate(locale, start), due: formatIsoDate(locale, due) })}
        </p>
      ) : null}
    </div>
  );
}
