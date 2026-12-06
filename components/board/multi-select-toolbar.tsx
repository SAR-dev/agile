"use client";

import { ArrowRight, Trash2, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type MultiSelectToolbarProps = {
  count: number;
  onClear?: () => void;
  onMove?: () => void;
  onAssign?: () => void;
  onSetPriority?: () => void;
  onDelete?: () => void;
  className?: string;
};

/** Appears only when rows are selected; groups the bulk actions in one dense bar. */
function MultiSelectToolbar({ count, onClear, onMove, onAssign, onSetPriority, onDelete, className }: MultiSelectToolbarProps) {
  if (count <= 0) return null;

  return (
    <div
      data-slot="multi-select-toolbar"
      role="toolbar"
      aria-label="Bulk actions"
      className={cn("flex min-h-8 flex-wrap items-center gap-2 rounded-lg border border-border bg-muted px-2 py-1", className)}
    >
      <span className="text-xs font-medium">{count} selected</span>
      <span aria-hidden="true" className="h-4 w-px bg-border" />
      <Button size="sm" variant="ghost" onClick={onMove}>
        <ArrowRight className="size-4" /> Move
      </Button>
      <Button size="sm" variant="ghost" onClick={onAssign}>
        <UserRound className="size-4" /> Assign
      </Button>
      <Button size="sm" variant="ghost" onClick={onSetPriority}>
        Set priority
      </Button>
      <Button size="sm" variant="ghost" onClick={onDelete} className="text-destructive">
        <Trash2 className="size-4" /> Delete
      </Button>
      <div className="flex-1" />
      <Button size="icon-sm" variant="ghost" onClick={onClear} aria-label="Clear selection">
        <X className="size-4" />
      </Button>
    </div>
  );
}

export type { MultiSelectToolbarProps };
export { MultiSelectToolbar };
