"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface ComboboxOption {
  value: string;
  label: string;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
}

/** Searchable single-select. Built on cmdk + Popover. */
function Combobox({ options, value, onValueChange, placeholder, searchPlaceholder, emptyMessage, className }: ComboboxProps) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  const placeholderText = placeholder ?? t("selectPlaceholder");
  const searchText = searchPlaceholder ?? t("searchPlaceholder");
  const emptyText = emptyMessage ?? t("noResultsFound");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="combobox-trigger"
          aria-label={selected ? `${placeholderText}: ${selected.label}` : placeholderText}
          className={cn(
            "flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 text-sm outline-none transition-colors hover:bg-accent/60 focus-visible:border-primary disabled:opacity-50",
            className,
          )}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected?.label ?? placeholderText}</span>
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
                <CommandItem
                  key={option.value}
                  value={option.label}
                  keywords={[option.value]}
                  onSelect={() => {
                    onValueChange?.(option.value === value ? "" : option.value);
                    setOpen(false);
                  }}
                >
                  <Check className={cn(option.value === value ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{option.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export type { ComboboxOption, ComboboxProps };
export { Combobox };
