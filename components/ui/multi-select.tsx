"use client";

import { Check, ChevronsUpDown, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface MultiSelectOption {
  value: string;
  label: string;
}

interface MultiSelectProps {
  options: MultiSelectOption[];
  values: string[];
  onValuesChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
  /** Names the trigger after its field label. */
  ariaLabel?: string;
  /** Draws a selected value in place of its label. It must carry the label as its accessible name. */
  renderSelected?: ((option: MultiSelectOption) => ReactNode) | undefined;
}

/** Searchable multi-select. Chips sit beside the trigger so every control is a real button. */
function MultiSelect({
  options,
  values,
  onValuesChange,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  className,
  ariaLabel,
  renderSelected,
}: MultiSelectProps) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const selected = values.map((value) => options.find((option) => option.value === value)).filter((option) => option !== undefined);
  const placeholderText = placeholder ?? t("selectPlaceholder");
  const searchText = searchPlaceholder ?? t("searchPlaceholder");
  const emptyText = emptyMessage ?? t("noResultsFound");

  function toggle(value: string) {
    onValuesChange(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  }

  return (
    <div
      data-slot="multi-select"
      className={cn("flex min-h-8 flex-wrap items-center gap-1 rounded-lg border border-border bg-card px-1.5 py-0.5", className)}
    >
      {selected.map((option) => (
        <span key={option.value} className="flex h-7 items-center gap-1 rounded-md bg-secondary pl-1.5 pr-0.5 text-xs">
          {renderSelected ? renderSelected(option) : option.label}
          <button
            type="button"
            aria-label={t("removeNamed", { name: option.label })}
            onClick={() => toggle(option.value)}
            className="flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            data-slot="multi-select-trigger"
            aria-label={ariaLabel ?? (selected.length === 0 ? placeholderText : `${placeholderText}: ${t("addPlaceholder")}`)}
            className={cn(
              "flex h-7 min-w-24 flex-1 items-center justify-between gap-1 rounded-md px-1.5 text-sm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/40",
              selected.length === 0 && "text-muted-foreground",
            )}
          >
            <span className="truncate">{selected.length === 0 ? placeholderText : t("addPlaceholder")}</span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
          <Command>
            <CommandInput placeholder={searchText} />
            <CommandList>
              <CommandEmpty>{emptyText}</CommandEmpty>
              <CommandGroup>
                {options.map((option) => (
                  <CommandItem key={option.value} value={option.label} keywords={[option.value]} onSelect={() => toggle(option.value)}>
                    <Check className={cn(values.includes(option.value) ? "opacity-100" : "opacity-0")} />
                    <span className="truncate">{option.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export type { MultiSelectOption, MultiSelectProps };
export { MultiSelect };
