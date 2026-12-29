"use client";

import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip } from "@/components/ui/tooltip";

export type SnoozePreset = "later-today" | "tomorrow" | "next-week";
export type SnoozeChoice = { preset: SnoozePreset } | { preset: "custom"; until: string };

type SnoozeMenuProps = {
  onSnooze?: (choice: SnoozeChoice) => void;
  disabled?: boolean;
  triggerLabel?: string;
  iconOnly?: boolean;
  className?: string;
};

/** Snooze presets plus a custom date/time (Wave 0). Keyboard-friendly popover of real buttons. */
function SnoozeMenu({ onSnooze, disabled, triggerLabel, iconOnly, className }: SnoozeMenuProps) {
  const t = useTranslations("sharedUi.snooze");
  const [open, setOpen] = React.useState(false);
  const [custom, setCustom] = React.useState("");

  const choose = (choice: SnoozeChoice) => {
    onSnooze?.(choice);
    setOpen(false);
  };

  const presets: { value: SnoozePreset; label: string }[] = [
    { value: "later-today", label: t("laterToday") },
    { value: "tomorrow", label: t("tomorrow") },
    { value: "next-week", label: t("nextWeek") },
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {iconOnly ? (
        <Tooltip label={triggerLabel ?? t("trigger")} side="top">
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={disabled}
              aria-label={triggerLabel ?? t("trigger")}
              className={className}
            >
              <Clock className="size-4" />
            </Button>
          </PopoverTrigger>
        </Tooltip>
      ) : (
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="sm" disabled={disabled} className={className}>
            <Clock className="size-4" />
            {triggerLabel ?? t("trigger")}
          </Button>
        </PopoverTrigger>
      )}
      <PopoverContent align="end" className="w-56">
        <p className="px-1 pb-1.5 text-[11px] font-semibold text-muted-foreground">{t("title")}</p>
        <div className="flex flex-col gap-0.5">
          {presets.map((preset) => (
            <button
              key={preset.value}
              type="button"
              disabled={disabled}
              onClick={() => choose({ preset: preset.value })}
              className="flex h-8 items-center rounded-md px-2 text-left text-sm outline-none transition-colors hover:bg-accent disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-col gap-1.5 border-t border-border pt-2">
          <Label htmlFor="snooze-custom">{t("custom")}</Label>
          <Input
            id="snooze-custom"
            type="datetime-local"
            value={custom}
            disabled={disabled}
            onChange={(event) => setCustom(event.target.value)}
          />
          <Button type="button" size="sm" disabled={disabled || !custom} onClick={() => choose({ preset: "custom", until: custom })}>
            {t("apply")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export type { SnoozeMenuProps };
export { SnoozeMenu };
