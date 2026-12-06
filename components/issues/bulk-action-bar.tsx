"use client";

import { CircleCheck, Flag, FolderInput, Trash2, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type BulkActionBarProps = {
  selectedCount: number;
  onClear?: () => void;
  onAssign?: () => void;
  onStatus?: () => void;
  onPriority?: () => void;
  onMove?: () => void;
  onDelete?: () => void;
  className?: string;
};

/** Floating action bar shown while issues are selected. */
function BulkActionBar({ selectedCount, onClear, onAssign, onStatus, onPriority, onMove, onDelete, className }: BulkActionBarProps) {
  if (selectedCount <= 0) return null;
  return (
    <div
      data-slot="bulk-action-bar"
      role="toolbar"
      aria-label={`${selectedCount} issues selected`}
      className={cn(
        "inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1.5 shadow-md",
        className,
      )}
    >
      <span className="px-2 text-sm font-medium">
        <span className="font-mono">{selectedCount}</span> selected
      </span>
      <span className="hidden h-5 w-px bg-border sm:block" />
      <Button type="button" variant="ghost" size="sm" onClick={onAssign}>
        <UserRound className="size-4" /> Assign
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onStatus}>
        <CircleCheck className="size-4" /> Status
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onPriority}>
        <Flag className="size-4" /> Priority
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onMove}>
        <FolderInput className="size-4" /> Move
      </Button>
      <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={onDelete}>
        <Trash2 className="size-4" /> Delete
      </Button>
      <span className="hidden h-5 w-px bg-border sm:block" />
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Clear selection" onClick={onClear}>
        <X className="size-4" />
      </Button>
    </div>
  );
}

export { BulkActionBar };
