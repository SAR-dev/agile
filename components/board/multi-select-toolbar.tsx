"use client";

import { ArrowRight, Trash2, UserRound, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type MultiSelectToolbarProps = {
  count: number;
  onClear?: () => void;
  onMove?: () => void;
  onAssign?: () => void;
  onSetPriority?: () => void;
  onDelete?: () => void;
  /** True while a bulk action is in flight; every button disables. */
  disabled?: boolean;
  className?: string;
};

/** Appears only when rows are selected; groups the bulk actions in one dense bar. */
function MultiSelectToolbar({ count, onClear, onMove, onAssign, onSetPriority, onDelete, disabled, className }: MultiSelectToolbarProps) {
  const t = useTranslations("board");
  if (count <= 0) return null;

  return (
    <div
      data-slot="multi-select-toolbar"
      role="toolbar"
      aria-label={t("bulkActions")}
      className={cn("flex min-h-8 flex-wrap items-center gap-2 rounded-lg border border-border bg-muted px-2 py-1", className)}
    >
      <span className="text-xs font-medium">{t("selected", { count })}</span>
      <span aria-hidden="true" className="h-4 w-px bg-border" />
      {onMove ? (
        <Button size="sm" variant="ghost" disabled={disabled} aria-busy={disabled || undefined} onClick={onMove}>
          <ArrowRight className="size-4" /> {t("move")}
        </Button>
      ) : null}
      {onAssign ? (
        <Button size="sm" variant="ghost" disabled={disabled} aria-busy={disabled || undefined} onClick={onAssign}>
          <UserRound className="size-4" /> {t("assign")}
        </Button>
      ) : null}
      {onSetPriority ? (
        <Button size="sm" variant="ghost" disabled={disabled} aria-busy={disabled || undefined} onClick={onSetPriority}>
          {t("setPriority")}
        </Button>
      ) : null}
      {onDelete ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled}
          aria-busy={disabled || undefined}
          onClick={onDelete}
          className="text-destructive"
        >
          <Trash2 className="size-4" /> {t("delete")}
        </Button>
      ) : null}
      <div className="flex-1" />
      <Button size="icon-sm" variant="ghost" disabled={disabled} onClick={onClear} aria-label={t("clearSelection")}>
        <X className="size-4" />
      </Button>
    </div>
  );
}

export type { MultiSelectToolbarProps };
export { MultiSelectToolbar };
