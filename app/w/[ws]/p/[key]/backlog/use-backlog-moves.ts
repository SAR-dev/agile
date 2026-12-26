"use client";

import type { DragEndEvent, DragOverEvent } from "@dnd-kit/core";
import { useTranslations } from "next-intl";
import { type Dispatch, type SetStateAction, useState } from "react";
import { toast } from "sonner";
import { usePendingMoves } from "@/components/board/use-pending-moves";
import { sectionOf, sprintOf, toCard } from "@/lib/tickets/backlog-cards";
import { applySaved, dropIndex, type Placement, placementAt, projectCards } from "@/lib/tickets/pending-moves";
import { formatTicketKey } from "@/lib/utils";
import type { TicketView } from "./backlog-types";

type Options = {
  workspaceId: string;
  projectKey: string;
  items: TicketView[];
  setItems: Dispatch<SetStateAction<TicketView[]>>;
};

/** Drag and bulk moves between sprint sections, held until they are submitted. */
export function useBacklogMoves({ workspaceId, projectKey, items, setItems }: Options) {
  const tb = useTranslations("boardPage");
  const terr = useTranslations("errors");
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Section the dragged row is hovering, so a gap opens there before the drop. */
  const [preview, setPreview] = useState<(Placement & { id: string }) | null>(null);
  const pending = usePendingMoves({
    workspaceId,
    toPatch: ({ to }) => ({ sprintId: sprintOf(to.status), ...(to.rank ? { rank: to.rank } : {}) }),
    onSaved: ({ id, status, rank, updatedAt }) => setItems((prev) => applySaved(prev, id, { sprintId: sprintOf(status), rank, updatedAt })),
    messages: { conflict: tb("pendingConflict"), unexpected: terr("unexpected") },
  });

  const cards = items.map(toCard);
  const byId = new Map(items.map((ticket) => [ticket.id, ticket]));
  /** The tickets as they look with held moves and the live drag preview applied. */
  const shown = projectCards(cards, pending.moves, preview).flatMap((card) => {
    const ticket = byId.get(card.id);
    return ticket ? [{ ...ticket, sprintId: sprintOf(card.status), rank: card.rank }] : [];
  });

  /** The section and index a drag event points at, or null outside the lists. */
  const dropTarget = ({ active, over }: DragOverEvent | DragEndEvent) => {
    if (!over) return null;
    const id = String(active.id);
    const overId = String(over.id);
    // Anything that is not a row is a section's drop zone.
    const overTicket = shown.find((ticket) => ticket.id === overId);
    const section = overTicket ? sectionOf(overTicket.sprintId) : overId;
    const columnIds = shown.filter((ticket) => sectionOf(ticket.sprintId) === section).map((ticket) => ticket.id);
    const rect = active.rect.current.translated;
    const below = rect !== null && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
    return { id, section, index: dropIndex(columnIds, id, overId, below) };
  };

  const clearDrag = () => {
    setActiveId(null);
    setPreview(null);
  };

  const onDragStart = ({ active }: { active: { id: string | number } }) => setActiveId(String(active.id));

  // Within a section the sortable list opens the gap itself; across sections the
  // row has to join the target list first.
  const onDragOver = (event: DragOverEvent) => {
    const target = dropTarget(event);
    const current = shown.find((ticket) => ticket.id === target?.id);
    if (!target || !current || sectionOf(current.sprintId) === target.section) return;
    setPreview({ id: target.id, ...placementAt(cards, pending.moves, target.id, target.section, target.index) });
  };

  /** Dropping only records the move; nothing is saved until Submit. */
  const onDragEnd = (event: DragEndEvent) => {
    const target = dropTarget(event);
    const dragged = byId.get(String(event.active.id));
    clearDrag();
    if (!target || !dragged) return;
    pending.move(cards, dragged.id, formatTicketKey(projectKey, dragged.number), target.section, target.index);
  };

  /** Queue the selected tickets at the top of a section, keeping their order. */
  const moveSelected = (ids: string[], sprintId: string | null) => {
    const chosen = shown.filter((ticket) => ids.includes(ticket.id));
    for (const [index, ticket] of chosen.entries()) {
      pending.move(cards, ticket.id, formatTicketKey(projectKey, ticket.number), sectionOf(sprintId), index);
    }
  };

  const submit = async () => {
    const { saved, failed } = await pending.submit();
    if (saved > 0) toast.success(tb("changesSaved", { count: saved }));
    if (failed > 0) toast.error(tb("changesFailed", { count: failed }));
  };

  return {
    pending,
    shown,
    activeTicket: activeId ? (byId.get(activeId) ?? null) : null,
    dragHandlers: { onDragStart, onDragOver, onDragEnd, onDragCancel: clearDrag },
    moveSelected,
    submit,
  };
}
