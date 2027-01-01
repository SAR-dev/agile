"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type Option<T extends string | number | null> = { value: T; label: string; icon?: React.ReactNode; badge?: React.ReactNode };
export type PickerProps<T extends string | number | null | string[]> = {
  value?: T;
  defaultValue?: T;
  onValueChange?: (value: T) => void;
  className?: string;
  id?: string;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
};

const OPTION =
  "flex min-h-9 items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent";

/** Shared popover shell for every single-select field picker. Calls back with the real id. */
export function OptionPicker<T extends string | number | null>({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  className,
  id,
  ariaInvalid,
  ariaDescribedBy,
  shortcut,
  trigger,
}: PickerProps<T> & {
  label: string;
  options: Option<T>[];
  /** A one-click choice above the list. Search never hides it; it is left out when its value is already picked. */
  shortcut?: Option<T> | undefined;
  /** Opens the list in place of the default value button. */
  trigger?: React.ReactElement | undefined;
}) {
  const t = useTranslations("tickets");
  const [internal, setInternal] = React.useState<T | undefined>(defaultValue);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  React.useEffect(() => {
    if (!open) setQuery("");
  }, [open]);
  const current = value !== undefined ? value : internal;
  const selected = options.find((option) => option.value === current);
  // Short lists are quicker to scan; anything longer gets type-to-search.
  const searchable = options.length > 6;
  const needle = query.trim().toLowerCase();
  const visible = searchable && needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  const choose = (next: T) => {
    if (value === undefined) setInternal(next);
    onValueChange?.(next);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <button
            type="button"
            id={id}
            aria-invalid={ariaInvalid || undefined}
            aria-describedby={ariaDescribedBy}
            data-slot="picker"
            aria-label={t("pickerAria", { label, value: selected?.label ?? t("none") })}
            className={cn(
              "inline-flex h-8 max-w-full items-center justify-between gap-1 rounded-lg px-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
              className,
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              {selected ? (selected.badge ?? selected.label) : <span className="text-muted-foreground">{t("none")}</span>}
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className={cn("p-1.5", trigger ? "w-72" : "w-56")}>
        <p className="px-1.5 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">{label}</p>
        {searchable ? (
          <div className="relative mb-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("searchPickerPlaceholder", { label })}
              aria-label={t("searchPickerAria", { label })}
              className="h-7 pl-7 text-xs"
            />
          </div>
        ) : null}
        <div
          data-slot="picker-options"
          role="menu"
          aria-label={label}
          className="flex max-h-64 flex-col gap-1 overflow-y-auto overscroll-contain"
        >
          {shortcut && shortcut.value !== current ? (
            <button type="button" role="menuitem" onClick={() => choose(shortcut.value)} className={OPTION}>
              {shortcut.icon ?? <span className="size-4" />}
              <span className="min-w-0 flex-1 truncate">{shortcut.label}</span>
            </button>
          ) : null}
          {visible.length === 0 ? <p className="px-1.5 py-2 text-xs text-muted-foreground">{t("noMatches")}</p> : null}
          {visible.map((option) => {
            const active = option.value === current;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => choose(option.value)}
                className={OPTION}
              >
                {option.icon ?? <span className="size-4" />}
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {active ? <Check className="size-4 shrink-0 text-primary" /> : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
