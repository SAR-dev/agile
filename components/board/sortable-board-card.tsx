"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { TicketCard } from "@/components/tickets/ticket-card";
import type { Priority } from "@/components/ui/ticket-meta";
import type { CardGitStatus } from "@/lib/devlinks/card-status";
import { cn } from "@/lib/utils";

type SortableBoardCardProps = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  type: string;
  typeName: string;
  typeColor: string;
  priority: Priority;
  points?: number | null;
  epic?: string | null;
  assignee?: { id: string; name: string; avatarUrl?: string | null } | null;
  blocked?: boolean;
  gitStatus?: CardGitStatus | null;
  selected?: boolean;
  /** Checklist rollup chip (B11), rendered when total > 0. */
  checklist?: { done: number; total: number };
  /** Render the card in a DragOverlay: no sortable registration, just the floating face. */
  isOverlay?: boolean;
  /** Set while the card has an unsaved move. */
  pending?: {
    /** Saved status name, when the column changed. */
    fromStatus: string | null;
    error?: string;
    disabled: boolean;
    onUndo: () => void;
  };
  /** Blocks dragging while moves are being saved. */
  dragDisabled?: boolean;
  onSelect?: (opener: HTMLElement) => void;
  href?: string;
  className?: string;
};

function BoardCardFace({
  projectKey,
  number,
  title,
  type,
  typeName,
  typeColor,
  priority,
  points,
  epic,
  assignee,
  blocked,
  gitStatus,
  selected,
  checklist,
  isOverlay,
  onSelect,
  href,
  className,
}: SortableBoardCardProps) {
  return (
    <TicketCard
      projectKey={projectKey}
      number={number}
      title={title}
      type={type}
      typeName={typeName}
      typeColor={typeColor}
      priority={priority}
      points={points}
      epic={epic}
      assignee={assignee}
      blocked={blocked}
      gitStatus={gitStatus}
      selected={selected}
      checklist={checklist}
      href={href}
      onClick={(event) => onSelect?.(event.currentTarget)}
      className={cn(isOverlay && "cursor-grabbing shadow-md ring-1 ring-ring/30", className)}
    />
  );
}

function SortableCard(props: SortableBoardCardProps) {
  const t = useTranslations("board");
  const { id, onSelect, className, pending, dragDisabled } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    data: { title: props.title },
    disabled: { draggable: dragDisabled },
  });
  // Drag runs from the grip handle only (pointer, touch and keyboard): the card
  // itself keeps its click-to-open behaviour.
  const wasDraggingRef = React.useRef(false);
  const dragEndedAtRef = React.useRef(0);
  React.useEffect(() => {
    if (!isDragging) {
      if (wasDraggingRef.current) dragEndedAtRef.current = Date.now();
      return;
    }
    wasDraggingRef.current = true;
    dragEndedAtRef.current = 0;
    // A drag ends with a click dispatched wherever the pointer was released —
    // often not on the card or the handle, so no card click handler ever clears
    // the suppression flag and the next genuine click would be swallowed.
    // Swallow that one drag-end click at capture phase (registered at drag
    // start, consumed by the drag-end click itself); the timestamp check in
    // handleSelect is the backstop for clicks that slip past it.
    const swallow = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    return () => window.removeEventListener("click", swallow, { capture: true });
  }, [isDragging]);
  const handleSelect = (opener: HTMLElement) => {
    // Suppress only the click that ends the drag: one arriving before the
    // drag-end transition was recorded, or within a beat of it. A later click
    // is a genuine attempt to open the ticket.
    const endedAt = dragEndedAtRef.current;
    if (wasDraggingRef.current && (endedAt === 0 || Date.now() - endedAt < 250)) {
      wasDraggingRef.current = false;
      dragEndedAtRef.current = 0;
      return;
    }
    wasDraggingRef.current = false;
    dragEndedAtRef.current = 0;
    onSelect?.(opener);
  };

  return (
    <div
      ref={setNodeRef}
      data-slot="sortable-board-card"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-pending={pending ? "true" : undefined}
      className={cn(
        "group relative",
        pending && "rounded-lg bg-card shadow-md ring-2 ring-primary [&_[data-slot=ticket-card]]:border-transparent",
        isDragging && "opacity-40",
      )}
    >
      <BoardCardFace {...props} onSelect={handleSelect} className={className} />
      <button
        type="button"
        aria-label={t("dragNamed", { label: props.title })}
        data-slot="board-card-drag-handle"
        className="absolute top-1 right-1 inline-flex min-h-6 min-w-6 touch-none items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-accent focus-visible:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-70"
        {...attributes}
        {...listeners}
        // The click that ends a handle drag lands on this button, not the card,
        // so it must clear the suppression flag the drag set — otherwise the
        // next genuine card click is swallowed instead of opening the ticket.
        onClick={() => {
          wasDraggingRef.current = false;
        }}
      >
        <GripVertical className="size-4" />
      </button>
      {pending ? (
        <div className="flex flex-col gap-1 px-3 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="rounded bg-primary px-1.5 py-0.5 font-semibold text-primary-foreground">{t("notSaved")}</span>
            {pending.fromStatus ? <span className="text-muted-foreground">{t("wasStatus", { status: pending.fromStatus })}</span> : null}
            <button
              type="button"
              disabled={pending.disabled}
              aria-label={t("undoNamed", { label: props.title })}
              onClick={pending.onUndo}
              className="ml-auto min-h-6 rounded px-1 font-medium text-primary underline underline-offset-2 disabled:opacity-50"
            >
              {t("undo")}
            </button>
          </div>
          {pending.error ? <p className="text-destructive">{pending.error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/** dnd-kit sortable wrapper around TicketCard. Use `isOverlay` inside DragOverlay. */
function SortableBoardCard(props: SortableBoardCardProps) {
  return props.isOverlay ? <BoardCardFace {...props} /> : <SortableCard {...props} />;
}

export type { SortableBoardCardProps };
export { SortableBoardCard };
