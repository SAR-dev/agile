"use client";

import { CalendarDays } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { PickerProps } from "./option-picker";

/**
 * A date input emits intermediate values while the year is still being typed
 * (`0002-12-15` for a half-typed 2026), so the value is only committed from a local
 * draft on Enter or Apply — never on each keystroke.
 */
function plausibleIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 1900 || year > 2999) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** `field` picks the wording (and nothing else): the same draft/Apply behaviour serves the start date. */
export function DueDatePicker(props: PickerProps<string> & { field?: "due" | "start" }) {
  const t = useTranslations("tickets");
  const [internal, setInternal] = React.useState(props.defaultValue ?? "");
  const [open, setOpen] = React.useState(false);
  const current = props.value ?? internal;
  const [draft, setDraft] = React.useState(current);
  React.useEffect(() => setDraft(current), [current]);
  const commit = (iso: string) => {
    if (props.value === undefined) setInternal(iso);
    props.onValueChange?.(iso);
  };
  const apply = () => {
    if (!plausibleIsoDate(draft)) return;
    commit(draft);
    setOpen(false);
  };
  const isStart = props.field === "start";
  const label = current || t(isStart ? "setStartDate" : "setDueDate");
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Closing without applying throws the half-typed draft away.
        if (!next) setDraft(current);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="picker"
          id={props.id}
          aria-invalid={props.ariaInvalid || undefined}
          aria-describedby={props.ariaDescribedBy}
          aria-label={t(isStart ? "startDateAria" : "dueDateAria", { value: current || t("none") })}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg px-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
            props.className,
          )}
        >
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
          <span className={current ? "" : "text-muted-foreground"}>{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-2">
        <Input
          type="date"
          aria-label={t(isStart ? "startDate" : "dueDate")}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              apply();
            }
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setDraft("");
              commit("");
              setOpen(false);
            }}
            className="h-7 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent"
          >
            {t("clear")}
          </button>
          <Button type="button" size="sm" disabled={!plausibleIsoDate(draft)} onClick={apply}>
            {t("apply")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
