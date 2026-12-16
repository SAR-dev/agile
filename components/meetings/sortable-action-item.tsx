"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  label: string;
  /** Show a working drag handle (open item, viewer can edit, not mid-edit); otherwise the row only holds its place. */
  draggable: boolean;
  children: ReactNode;
};

/**
 * One action-item row of the meeting detail list (idea E). The handle is a real button, so
 * dnd-kit's keyboard sensor (Space, arrows, Space) works; the up/down buttons in the row stay as
 * the non-drag fallback. Converted rows are registered but disabled so they keep their place
 * and still act as drop targets.
 */
export function SortableActionItem({ id, label, draggable, children }: Props) {
  const t = useTranslations("board");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !draggable,
    data: { title: label },
  });
  return (
    <li
      ref={setNodeRef}
      data-slot="action-item-row"
      data-dragging={isDragging || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex min-h-8 flex-wrap items-center gap-2 py-1", isDragging && "relative z-10 bg-card opacity-70 shadow-sm")}
    >
      {draggable ? (
        <button
          type="button"
          ref={setActivatorNodeRef}
          aria-label={t("dragNamed", { label })}
          data-slot="action-item-handle"
          className="inline-flex min-h-6 min-w-6 touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" aria-hidden="true" />
        </button>
      ) : null}
      {children}
    </li>
  );
}
