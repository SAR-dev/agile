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
/** For a sheet with multi-select fields. Empty list/absent = off. */
export type MultiFilterValues = Record<string, string | string[]>;

type FilterSheetProps<V extends string | string[]> = {
  /** Applied filters: counted on the button and shown as chips. */
  active: ActiveFilter[];
  /** Current values, copied into the draft every time the sheet opens. */
  initial: Record<string, V>;
  /** Applies the draft: the page writes its URL params and keeps what the sheet does not own. */
  onApply: (values: Record<string, V>) => void;
  /** The fields, rendered from the draft. */
  children: (draft: Record<string, V>, set: (key: string, value: V) => void) => React.ReactNode;
  /** Why the draft cannot be applied; shown under the fields and disables Apply. */
  error?: (draft: Record<string, V>) => string | null;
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
export function FilterSheet<V extends string | string[] = string>({
  active,
  initial,
  onApply,
  children,
  error,
  title,
  description,
  className,
}: FilterSheetProps<V>) {
  const t = useTranslations("filters");
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<Record<string, V>>(initial);
  // Every open starts from what the page shows now, not from the last draft.
  const changeOpen = (next: boolean) => {
    if (next) setDraft(initial);
    setOpen(next);
  };
  const set = React.useCallback(
    (key: string, value: V) =>
      setDraft((current) => {
        const next = { ...current };
        if (value.length > 0) next[key] = value;
        else delete next[key];
        return next;
      }),
    [],
  );

  const problem = error?.(draft) ?? null;

  return (
    <Sheet open={open} onOpenChange={changeOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="secondary" size="sm" className={className} data-filter-trigger>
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
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
        </div>
        <SheetFooter>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDraft({})}>
            {t("clearAll")}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={problem !== null}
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
  const chips = React.useRef<HTMLDivElement>(null);
  const removed = React.useRef<number | null>(null);
  const keys = active.map((filter) => filter.key).join("|");
  // Removal can be async (a URL change), so focus moves once the chips have changed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `keys` is the trigger.
  React.useEffect(() => {
    if (removed.current === null) return;
    const buttons = chips.current?.querySelectorAll<HTMLButtonElement>("button[data-chip]");
    const next = buttons?.[Math.min(removed.current, buttons.length - 1)];
    (next ?? document.querySelector<HTMLButtonElement>("[data-filter-trigger]"))?.focus();
    removed.current = null;
  }, [keys]);
  if (active.length === 0) return null;
  return (
    <div ref={chips} data-slot="active-filter-chips" className={cn("flex flex-wrap items-center gap-1", className)}>
      {active.map((filter, index) => (
        <button
          key={filter.key}
          type="button"
          data-chip
          onClick={() => {
            removed.current = index;
            onRemove(filter.key);
          }}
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
