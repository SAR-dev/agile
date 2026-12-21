"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/** One applied filter as a chip: `key` is the page's own param (or field) id. */
export type ActiveFilter = { key: string; label: string };
/** The values the sheet edits: the filter params it owns. Empty string/absent = off. */
export type FilterValues = Record<string, string>;

type FilterSheetProps = {
  /** Applied filters: counted on the button and shown as chips. */
  active: ActiveFilter[];
  /** Current values, copied into the draft every time the sheet opens. */
  initial: FilterValues;
  /** Applies the draft: the page writes its URL params and keeps what the sheet does not own. */
  onApply: (values: FilterValues) => void;
  /** The fields, rendered from the draft. */
  children: (draft: FilterValues, set: (key: string, value: string) => void) => React.ReactNode;
  title?: string;
  description?: string;
  className?: string;
};

/**
 * The single Filters entry point for a list: a button with the active count, a
 * right-side sheet holding the fields as a draft, and Clear all / Apply. It owns
 * layout and draft state only - each page supplies its fields and writes its own
 * URL parameters, because the pages do not share one filter model.
 */
export function FilterSheet({ active, initial, onApply, children, title, description, className }: FilterSheetProps) {
  const t = useTranslations("filters");
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<FilterValues>(initial);
  // Every open starts from what the page shows now, not from the last draft.
  const changeOpen = (next: boolean) => {
    if (next) setDraft(initial);
    setOpen(next);
  };
  const set = React.useCallback(
    (key: string, value: string) =>
      setDraft((current) => {
        const next = { ...current };
        if (value) next[key] = value;
        else delete next[key];
        return next;
      }),
    [],
  );

  return (
    <Sheet open={open} onOpenChange={changeOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="secondary" size="sm" className={className}>
          <SlidersHorizontal className="size-4" aria-hidden="true" /> {t("button")}
          {active.length > 0 ? (
            <>
              <span
                aria-hidden="true"
                className="rounded-full bg-primary-subtle px-1.5 text-xs font-medium text-primary-strong tabular-nums"
              >
                {active.length}
              </span>
              <span className="sr-only">{t("count", { count: active.length })}</span>
            </>
          ) : null}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-sm">
        <SheetHeader className="border-b border-border px-4 py-3 pr-12">
          <SheetTitle>{title ?? t("title")}</SheetTitle>
          <SheetDescription>{description ?? t("description")}</SheetDescription>
        </SheetHeader>
        <div data-slot="filter-sheet-body" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
          {children(draft, set)}
        </div>
        <SheetFooter>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDraft({})}>
            {t("clearAll")}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              onApply(draft);
              setOpen(false);
            }}
          >
            {t("apply")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** Removable chips for the applied filters, with one Clear all when there are several. */
export function ActiveFilterChips({
  active,
  onRemove,
  onClear,
  className,
}: {
  active: ActiveFilter[];
  onRemove: (key: string) => void;
  onClear?: () => void;
  className?: string;
}) {
  const t = useTranslations("filters");
  if (active.length === 0) return null;
  return (
    <div data-slot="active-filter-chips" className={cn("flex flex-wrap items-center gap-1", className)}>
      {active.map((filter) => (
        <button
          key={filter.key}
          type="button"
          onClick={() => onRemove(filter.key)}
          aria-label={t("remove", { name: filter.label })}
          className="inline-flex h-6 max-w-full items-center gap-1 rounded-full border border-primary/30 bg-primary-subtle px-2 text-xs text-primary-strong outline-none hover:bg-primary-subtle/70 focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <span className="truncate">{filter.label}</span>
          <X aria-hidden="true" className="size-3 shrink-0" />
        </button>
      ))}
      {onClear && active.length > 1 ? (
        <button
          type="button"
          onClick={onClear}
          className="h-6 rounded-full px-2 text-xs text-muted-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          {t("clearAll")}
        </button>
      ) : null}
    </div>
  );
}

/** One labelled field inside a filter sheet. */
export function FilterField({ id, label, children }: { id?: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
