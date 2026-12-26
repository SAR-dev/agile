"use client";

import {
  CalendarClock,
  CircleCheck,
  Component,
  Flag,
  FolderInput,
  Rocket,
  SlidersHorizontal,
  Tag,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { type PerItemResult, PerItemResults } from "@/components/ui/per-item-results";
import { cn } from "@/lib/utils";

type BulkActionBarProps = {
  selectedCount: number;
  onClear?: () => void;
  onAssign?: () => void;
  onStatus?: () => void;
  onPriority?: () => void;
  onMove?: () => void;
  onRelease?: () => void;
  onComponent?: () => void;
  onLabels?: () => void;
  onDue?: () => void;
  onCustom?: () => void;
  onDelete?: () => void;
  /** Wave 0 extension: per-item results of the last batch action, handed to PerItemResults. */
  results?: PerItemResult[];
  onRetryFailed?: () => void;
  resultsLoading?: boolean;
  className?: string;
};

/** Floating action bar shown while tickets are selected. Wave 0: only wired actions render. */
function BulkActionBar({
  selectedCount,
  onClear,
  onAssign,
  onStatus,
  onPriority,
  onMove,
  onRelease,
  onComponent,
  onLabels,
  onDue,
  onCustom,
  onDelete,
  results,
  onRetryFailed,
  resultsLoading,
  className,
}: BulkActionBarProps) {
  const t = useTranslations("tickets");
  if (selectedCount <= 0 && !results?.length) return null;
  const actions = [
    onAssign ? (
      <Button key="assign" type="button" variant="ghost" size="sm" onClick={onAssign}>
        <UserRound className="size-4" /> {t("assign")}
      </Button>
    ) : null,
    onStatus ? (
      <Button key="status" type="button" variant="ghost" size="sm" onClick={onStatus}>
        <CircleCheck className="size-4" /> {t("status")}
      </Button>
    ) : null,
    onPriority ? (
      <Button key="priority" type="button" variant="ghost" size="sm" onClick={onPriority}>
        <Flag className="size-4" /> {t("priority")}
      </Button>
    ) : null,
    onMove ? (
      <Button key="move" type="button" variant="ghost" size="sm" onClick={onMove}>
        <FolderInput className="size-4" /> {t("move")}
      </Button>
    ) : null,
    onRelease ? (
      <Button key="release" type="button" variant="ghost" size="sm" onClick={onRelease}>
        <Rocket className="size-4" /> {t("bulkRelease")}
      </Button>
    ) : null,
    onComponent ? (
      <Button key="component" type="button" variant="ghost" size="sm" onClick={onComponent}>
        <Component className="size-4" /> {t("bulkComponent")}
      </Button>
    ) : null,
    onLabels ? (
      <Button key="labels" type="button" variant="ghost" size="sm" onClick={onLabels}>
        <Tag className="size-4" /> {t("bulkLabels")}
      </Button>
    ) : null,
    onDue ? (
      <Button key="due" type="button" variant="ghost" size="sm" onClick={onDue}>
        <CalendarClock className="size-4" /> {t("bulkDueDate")}
      </Button>
    ) : null,
    onCustom ? (
      <Button key="custom" type="button" variant="ghost" size="sm" onClick={onCustom}>
        <SlidersHorizontal className="size-4" /> {t("bulkCustomField")}
      </Button>
    ) : null,
    onDelete ? (
      <Button key="delete" type="button" variant="ghost" size="sm" className="text-destructive" onClick={onDelete}>
        <Trash2 className="size-4" /> {t("delete")}
      </Button>
    ) : null,
  ].filter(Boolean);

  return (
    <div data-slot="bulk-action-bar" className={cn("flex flex-col gap-2", className)}>
      {selectedCount > 0 ? (
        <div
          role="toolbar"
          aria-label={t("selectedCountAria", { count: selectedCount })}
          className="inline-flex max-w-full flex-wrap items-center gap-1 self-start rounded-lg border border-border bg-card p-1.5 shadow-md"
        >
          <span className="px-2 text-sm font-medium">
            <span>{t("selected", { count: selectedCount })}</span>
          </span>
          {actions.length > 0 ? <span className="hidden h-5 w-px bg-border sm:block" /> : null}
          {actions}
          {actions.length > 0 ? <span className="hidden h-5 w-px bg-border sm:block" /> : null}
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("clearSelection")} onClick={onClear}>
            <X className="size-4" />
          </Button>
        </div>
      ) : null}
      {results ? <PerItemResults results={results} loading={resultsLoading} onRetryFailed={onRetryFailed} className="self-start" /> : null}
    </div>
  );
}

export type { BulkActionBarProps };
export { BulkActionBar };
