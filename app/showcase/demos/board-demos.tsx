"use client";

import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { BacklogRow, type BacklogRowProps } from "@/components/board/backlog-row";
import { BoardColumn } from "@/components/board/board-column";
import { CompleteSprintDialog } from "@/components/board/complete-sprint-dialog";
import { EpicRow } from "@/components/board/epic-row";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { MultiSelectToolbar } from "@/components/board/multi-select-toolbar";
import { SortableBoardCard, type SortableBoardCardProps } from "@/components/board/sortable-board-card";
import { SprintSectionHeader } from "@/components/board/sprint-section-header";
import { StartSprintDialog } from "@/components/board/start-sprint-dialog";
import type { StatusCategory } from "@/components/ui/lozenge";
import { TicketKey } from "@/components/ui/ticket-meta";

/**
 * Self-contained board demos shared by the /showcase catalogue and the
 * marketing landing page (real components, local state, demo data only).
 */

type DemoCard = SortableBoardCardProps & { column: "todo" | "in_progress" | "done" };
type BacklogItem = Omit<BacklogRowProps, "selected" | "onSelectChange" | "onOpen" | "className">;

const makeCard = (id: string, number: number, title: string, column: DemoCard["column"], points: number): DemoCard => ({
  id,
  number,
  title,
  column,
  points,
  projectKey: "ENG",
  type: "story",
  typeName: "Story",
  typeColor: "story",
  priority: "medium",
  epic: "Auth",
  assignee: { id: "u1", name: "Rafi Sayed" },
});

const INITIAL_CARDS: DemoCard[] = [
  makeCard("b1", 41, "Rate limit the login code endpoint", "todo", 3),
  makeCard("b2", 44, "Invite email template with expiry notice", "todo", 2),
  makeCard("b3", 38, "Six-box code input with paste support", "in_progress", 5),
];

const BACKLOG_ITEMS: BacklogItem[] = [
  {
    id: "bl1",
    projectKey: "ENG",
    number: 61,
    title: "Show last active date in session list",
    type: "task",
    priority: "low",
    category: "todo",
    statusName: "To do",
    points: 2,
  },
  {
    id: "bl2",
    projectKey: "ENG",
    number: 62,
    title: "Session revocation does not invalidate tokens",
    type: "bug",
    priority: "high",
    category: "todo",
    statusName: "To do",
    points: 3,
  },
  {
    id: "bl3",
    projectKey: "ENG",
    number: 63,
    title: "Add workspace invite audit event",
    type: "story",
    priority: "medium",
    category: "doing",
    statusName: "In progress",
    points: 5,
  },
];

/**
 * Draggable board columns with inline create. `showDone` adds the Done column
 * (with one finished card) and `showCreate` can hide the inline create row.
 */
export function BoardDragDemo({ showDone = false, showCreate = true }: { showDone?: boolean; showCreate?: boolean } = {}) {
  const te = useTranslations("enums");
  const [cards, setCards] = useState<DemoCard[]>(
    showDone ? [...INITIAL_CARDS, makeCard("b4", 46, "Audit log filters", "done", 3)] : INITIAL_CARDS,
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const activeCard = cards.find((card) => card.id === activeId) ?? null;

  const endDrag = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over) return;
    const draggedId = String(active.id);
    const overId = String(over.id);
    if (overId === "todo" || overId === "in_progress" || overId === "done") {
      setCards((prev) => prev.map((card) => (card.id === draggedId ? { ...card, column: overId } : card)));
      return;
    }
    setCards((prev) => {
      const from = prev.findIndex((card) => card.id === draggedId);
      const to = prev.findIndex((card) => card.id === overId);
      if (from < 0 || to < 0 || from === to) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      if (!moved) return prev;
      next.splice(to, 0, moved);
      return next;
    });
  };

  const renderColumn = (column: DemoCard["column"], name: string, category: StatusCategory) => {
    const items = cards.filter((card) => card.column === column);
    return (
      <BoardColumn
        id={column}
        name={name}
        category={category}
        count={items.length}
        points={items.reduce((sum, card) => sum + (card.points ?? 0), 0)}
      >
        <SortableContext items={items.map((card) => card.id)} strategy={verticalListSortingStrategy}>
          {items.map((card) => (
            <SortableBoardCard
              key={card.id}
              {...card}
              onSelect={() => setCards((prev) => prev.map((item) => (item.id === card.id ? { ...item, selected: !item.selected } : item)))}
            />
          ))}
        </SortableContext>
        {showCreate ? (
          <InlineCreateRow
            onCreate={(title) =>
              setCards((prev) => [...prev, { ...makeCard(`b${Date.now()}`, 60 + prev.length, title, column, 2), projectKey: "ENG" }])
            }
          />
        ) : null}
      </BoardColumn>
    );
  };

  return (
    <DndContext
      id="feature-board-dnd"
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={endDrag}
    >
      <div className={showDone ? "flex gap-4 overflow-hidden" : "flex gap-4 overflow-x-auto"}>
        {renderColumn("todo", te("ticketStatus.todo"), "todo")}
        {renderColumn("in_progress", te("ticketStatus.in_progress"), "doing")}
        {showDone ? renderColumn("done", te("ticketStatus.done"), "done") : null}
      </div>
      <DragOverlay>
        {activeCard ? (
          <div className="w-64">
            <SortableBoardCard {...activeCard} isOverlay />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Selectable backlog rows with the bulk toolbar. */
export function BacklogDemo() {
  const [selected, setSelected] = useState<string[]>([]);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const toggle = (id: string, checked: boolean) => setSelected((prev) => (checked ? [...prev, id] : prev.filter((item) => item !== id)));

  return (
    <div className="grid grid-cols-1 gap-2">
      <MultiSelectToolbar count={selected.length} onClear={() => setSelected([])} onMove={() => undefined} onAssign={() => undefined} />
      <DndContext id="feature-backlog-dnd" sensors={sensors}>
        <SortableContext items={BACKLOG_ITEMS.map((item) => item.id)} strategy={verticalListSortingStrategy}>
          {BACKLOG_ITEMS.map((item) => (
            <BacklogRow
              key={item.id}
              {...item}
              selected={selected.includes(item.id)}
              onSelectChange={(checked) => toggle(item.id, checked)}
            />
          ))}
        </SortableContext>
      </DndContext>
    </div>
  );
}

/** Sprint headers and the start/complete dialogs with a live notice. */
export function SprintsDemo() {
  const t = useTranslations("showcase.board");
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <SprintSectionHeader
        name="Sprint 14"
        startDate="Nov 30"
        endDate="Dec 10"
        goal="Ship invite and session fixes"
        ticketCount={7}
        points={24}
      />
      <SprintSectionHeader
        name="Sprint 15"
        startDate="Dec 11"
        endDate="Dec 22"
        ticketCount={5}
        points={18}
        onStartSprint={() => setNotice(t("sprintStarted", { name: "Sprint 15" }))}
      />
      <div className="flex flex-wrap items-center gap-2">
        <StartSprintDialog onStart={({ name }) => setNotice(t("sprintCreated", { name }))} />
        <CompleteSprintDialog
          sprintName="Sprint 14"
          incompleteCount={3}
          onComplete={(destination) => setNotice(t("movedIncompleteTo", { destination }))}
        />
        <span aria-live="polite" className="text-xs text-muted-foreground">
          {notice ?? t("trySprintActions")}
        </span>
      </div>
    </div>
  );
}

/** Epic progress rows, expanded and collapsed. */
export function EpicsDemo() {
  const t = useTranslations("showcase.board");
  return (
    <div className="flex flex-col gap-2">
      <EpicRow projectKey="ENG" number={12} title={t("epicAuth")} ticketCount={4} points={13} completedPoints={8} defaultExpanded>
        <div className="flex h-8 items-center gap-2 text-sm">
          <TicketKey projectKey="ENG" number={41} /> {t("ticketRateLimit")}
        </div>
        <div className="flex h-8 items-center gap-2 text-sm">
          <TicketKey projectKey="ENG" number={52} /> {t("ticketSafari")}
        </div>
      </EpicRow>
      <EpicRow projectKey="ENG" number={15} title={t("epicInvites")} ticketCount={3} points={9} completedPoints={2} />
    </div>
  );
}
