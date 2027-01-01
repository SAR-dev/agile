"use client";

import { DndContext, type DragEndEvent, type DragOverEvent, DragOverlay, TraversalOrder } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { deleteSavedFilterAction, saveSavedFilterAction } from "@/app/actions/tickets";
import { BoardColumn } from "@/components/board/board-column";
import { BoardScroller } from "@/components/board/board-scroller";
import { collisionDetection, useDragSensors } from "@/components/board/dnd-setup";
import { dragAnnouncements } from "@/components/board/drag-announcements";
import { PendingMovesBar } from "@/components/board/pending-moves-bar";
import { SortableBoardCard } from "@/components/board/sortable-board-card";
import { SwimlaneHeader } from "@/components/board/swimlane-header";
import { usePendingMoves } from "@/components/board/use-pending-moves";
import { RequiredFieldsDialog } from "@/components/tickets/required-fields-dialog";
import { SavedViewMenu } from "@/components/tickets/saved-view-menu";
import { useSelectedTicket } from "@/components/tickets/use-selected-ticket";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResultCount } from "@/components/ui/result-count";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { toSearchParams } from "@/lib/search-params";
import { matchesClientFilters } from "@/lib/tickets/filter-model";
import { applySaved, dropIndex, type Placement, placementAt, projectCards } from "@/lib/tickets/pending-moves";
import { type BoardViewState, boardViewParams, parseBoardViewParams } from "@/lib/tickets/saved-view-params";
import { cn, formatTicketKey } from "@/lib/utils";
import { canMove } from "@/lib/workspaces/transition-rules";
import { BoardOverlays } from "./board-overlays-client";
import { type BoardFilters, BoardToolbar } from "./board-toolbar-client";
import type { BoardContentProps, TicketView } from "./board-types";

export type { TicketView } from "./board-types";

/** Client shell for the board: filters, dnd-kit columns, quick create and the ticket panel. */
export function BoardContent({
  workspaceId,
  workspaceSlug,
  projectId,
  projectKey,
  tickets,
  statuses,
  transitions = [],
  people,
  labels,
  ticketTypes,
  currentUserId,
  canCreate,
  totalTickets,
  initialSelectedKey,
  hasActiveSprint,
  initialFilters,
  savedViews,
}: BoardContentProps) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("boardPage");
  const terr = useTranslations("errors");
  const td = useTranslations("board");
  const _te = useTranslations("enums");
  const ti = useTranslations("tickets");
  const ts = useTranslations("shell");
  const [items, setItems] = useState<TicketView[]>(tickets);
  const [filters, setFilters] = useState<BoardFilters>(initialFilters);
  const [activeViewId, setActiveViewId] = useState<string | undefined>(undefined);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [saveViewName, setSaveViewName] = useState("");
  const [savingView, setSavingView] = useState(false);
  const urlTimer = useRef<number | undefined>(undefined);
  const { selected, openTicket: selectTicket, closeTicket } = useSelectedTicket(initialSelectedKey);
  const [createStatus, setCreateStatus] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const sensors = useDragSensors();

  useEffect(() => setItems(tickets), [tickets]);
  useEffect(() => setFilters(initialFilters), [initialFilters]);
  useEffect(() => () => window.clearTimeout(urlTimer.current), []);

  const pending = usePendingMoves({
    workspaceId,
    toPatch: ({ to }) => ({ status: to.status, ...(to.rank ? { rank: to.rank } : {}) }),
    onSaved: ({ id, ...saved }) => setItems((prev) => applySaved(prev, id, saved)),
    messages: { conflict: t("pendingConflict"), unexpected: terr("unexpected"), subtasksOpen: ti("transitionSubtasksOpen") },
  });
  /** Column the dragged card is hovering, so a gap opens there before the drop. */
  const [preview, setPreview] = useState<(Placement & { id: string }) | null>(null);
  const shown = projectCards(items, pending.moves, preview);
  /** A held move is saved as one step, so it is judged from the card's saved status. */
  const mayDrop = (id: string | null, status: string) => {
    const saved = items.find((ticket) => ticket.id === id);
    return (
      !saved || canMove(transitions, saved.type, saved.status, status, { assigneeId: saved.assignee?.id, reporterId: saved.reporterId })
    );
  };
  /** Card whose required-fields dialog was closed; the next submit asks again. */
  const [dismissed, setDismissed] = useState<string[]>([]);
  const needsFields = pending.submitting
    ? undefined
    : [...pending.moves.values()].find((move) => move.missing && !dismissed.includes(move.id));

  const statusByKey = new Map(statuses.map((status) => [status.key, status]));
  const statusName = (key: string) => statusByKey.get(key)?.name ?? key;

  // Shared filter predicate (lib/tickets/filter-model): the board filters its
  // loaded sprint window in the browser with the same model the server runs.
  const visible = shown.filter((ticket) =>
    matchesClientFilters(
      {
        key: formatTicketKey(ticket.projectKey, ticket.number),
        title: ticket.title,
        labels: ticket.labels,
        assigneeId: ticket.assignee?.id ?? null,
        type: ticket.type,
        epicTitle: ticket.epicTitle,
        blocked: ticket.blocked,
      },
      {
        text: filters.query,
        assigneeIds: filters.assigneeIds,
        labels: filters.labels,
        typeKeys: filters.types,
        epicTitles: filters.epics,
        mineForUserId: filters.mine ? currentUserId : undefined,
        blockedOnly: filters.blocked,
      },
    ),
  );
  const epics = [...new Set(items.map((ticket) => ticket.epicTitle).filter(Boolean))];
  const activeTicket = items.find((ticket) => ticket.id === activeId) ?? null;
  const hiddenChanges = [...pending.moves.keys()].filter((id) => !visible.some((ticket) => ticket.id === id)).length;
  const failedChanges = [...pending.moves.values()].filter((move) => move.error).length;

  const toViewState = (value: BoardFilters): BoardViewState => ({ ...value, q: value.query });
  const urlFor = (next: BoardFilters, key: string | null) => {
    const params = toSearchParams(boardViewParams(toViewState(next)));
    if (key) params.set("selected", key);
    const search = params.toString();
    return search ? `${pathname}?${search}` : pathname;
  };
  /** Persist filters to the URL (debounced for text typing); server re-renders scope+filters. */
  const commitFilters = (next: BoardFilters, debounce = false) => {
    setFilters(next);
    setActiveViewId(undefined);
    window.clearTimeout(urlTimer.current);
    urlTimer.current = window.setTimeout(() => router.replace(urlFor(next, selected), { scroll: false }), debounce ? 300 : 0);
  };
  const onFiltersChange = (patch: Partial<BoardFilters>) => {
    const onlyQuery = Object.keys(patch).length === 1 && "query" in patch;
    commitFilters({ ...filters, ...patch }, onlyQuery);
  };

  const applySavedView = (id: string) => {
    const view = savedViews.find((entry) => entry.id === id);
    if (!view) return;
    const decoded = parseBoardViewParams(view.params, hasActiveSprint);
    const { q, ...rest } = decoded;
    const next: BoardFilters = { ...rest, query: q };
    setActiveViewId(id);
    commitFilters(next);
    setActiveViewId(id);
  };

  const [deletingViewId, setDeletingViewId] = useState<string | null>(null);
  const [deleteViewTarget, setDeleteViewTarget] = useState<{ id: string; name: string } | null>(null);

  const saveCurrentView = async () => {
    if (savingView) return;
    setSavingView(true);
    try {
      const result = await saveSavedFilterAction({
        workspaceId,
        projectId,
        name: saveViewName.trim(),
        shared: false,
        query: { version: 2, params: boardViewParams(toViewState(filters)) },
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setSaveViewOpen(false);
      setSaveViewName("");
      toast.success(t("viewSaved"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setSavingView(false);
    }
  };

  const deleteView = async (id: string) => {
    if (deletingViewId) return;
    setDeletingViewId(id);
    try {
      const result = await deleteSavedFilterAction({ workspaceId, id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeleteViewTarget(null);
      if (activeViewId === id) setActiveViewId(undefined);
      toast.success(t("viewDeleted"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setDeletingViewId(null);
    }
  };
  /** The column and index a drag event points at, or null outside the board. */
  const dropTarget = ({ active, over }: DragOverEvent | DragEndEvent) => {
    if (!over) return null;
    const id = String(active.id);
    const overId = String(over.id);
    const status = statusByKey.has(overId) ? overId : shown.find((ticket) => ticket.id === overId)?.status;
    if (!status || !mayDrop(id, status)) return null;
    const columnIds = shown.filter((ticket) => ticket.status === status).map((ticket) => ticket.id);
    const rect = active.rect.current.translated;
    const below = rect !== null && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
    return { id, status, index: dropIndex(columnIds, id, overId, below) };
  };

  // Within a column the sortable list opens the gap itself; across columns the
  // card has to join the target list first.
  const dragOver = (event: DragOverEvent) => {
    const target = dropTarget(event);
    // Nowhere the card may go: take back the gap opened in an earlier column.
    if (!target) return setPreview(null);
    if (shown.find((ticket) => ticket.id === target.id)?.status === target.status) return;
    setPreview({ id: target.id, ...placementAt(items, pending.moves, target.id, target.status, target.index) });
  };

  const clearDrag = () => {
    setActiveId(null);
    setPreview(null);
  };

  /** Dropping only records the move; nothing is saved until Submit. */
  const endDrag = (event: DragEndEvent) => {
    const target = dropTarget(event);
    const dragged = items.find((ticket) => ticket.id === String(event.active.id));
    clearDrag();
    if (!target || !dragged) return;
    pending.move(items, dragged.id, formatTicketKey(projectKey, dragged.number), target.status, target.index);
  };

  const submitMoves = async () => {
    setDismissed([]);
    const { saved, failed } = await pending.submit();
    if (saved > 0) toast.success(t("changesSaved", { count: saved }));
    if (failed > 0) toast.error(t("changesFailed", { count: failed }));
  };

  const renderColumn = (status: string) => {
    const meta = statusByKey.get(status);
    const list = visible.filter((ticket) => ticket.status === status);
    const groups: { label: string; items: TicketView[] }[] = [];
    if (filters.groupBy === "none") {
      groups.push({ label: "", items: list });
    } else {
      const byKey = new Map<string, TicketView[]>();
      for (const ticket of list) {
        const key = filters.groupBy === "assignee" ? (ticket.assignee?.name ?? ti("unassigned")) : ticket.epicTitle || t("noEpic");
        byKey.set(key, [...(byKey.get(key) ?? []), ticket]);
      }
      for (const [label, groupItems] of byKey) groups.push({ label, items: groupItems });
    }

    return (
      <BoardColumn
        key={status}
        id={status}
        name={meta?.name ?? statusName(status)}
        category={meta?.category ?? "todo"}
        count={list.length}
        points={list.reduce((sum, ticket) => sum + ticket.points, 0)}
        onCreate={canCreate ? () => setCreateStatus(status) : undefined}
        blocked={!mayDrop(activeId, status)}
      >
        <SortableContext items={list.map((ticket) => ticket.id)} strategy={verticalListSortingStrategy}>
          {groups.map((group) => (
            <div key={group.label || "all"} className="flex flex-col gap-2">
              {group.label ? (
                <SwimlaneHeader
                  groupBy={filters.groupBy === "assignee" ? "assignee" : "epic"}
                  label={group.label}
                  avatar={group.items[0]?.assignee}
                  count={group.items.length}
                  points={group.items.reduce((sum, ticket) => sum + ticket.points, 0)}
                  collapsed={collapsed.includes(group.label)}
                  onToggle={() =>
                    setCollapsed((prev) =>
                      prev.includes(group.label) ? prev.filter((item) => item !== group.label) : [...prev, group.label],
                    )
                  }
                />
              ) : null}
              {collapsed.includes(group.label)
                ? null
                : group.items.map((ticket) => {
                    const move = pending.moves.get(ticket.id);
                    return (
                      <SortableBoardCard
                        key={ticket.id}
                        dragDisabled={pending.submitting}
                        pending={
                          move
                            ? {
                                fromStatus: move.from.status === move.to.status ? null : statusName(move.from.status),
                                error: move.error,
                                disabled: pending.submitting,
                                onUndo: () => pending.undo(ticket.id),
                              }
                            : undefined
                        }
                        id={ticket.id}
                        projectKey={ticket.projectKey}
                        number={ticket.number}
                        title={ticket.title}
                        type={ticket.type}
                        typeName={ticket.typeName}
                        typeColor={ticket.typeColor}
                        priority={ticket.priority}
                        points={ticket.points}
                        epic={ticket.epicTitle || null}
                        assignee={ticket.assignee}
                        blocked={ticket.blocked}
                        gitStatus={ticket.gitStatus}
                        checklist={{ done: ticket.checklistDone, total: ticket.checklistTotal }}
                        selected={selected === formatTicketKey(ticket.projectKey, ticket.number)}
                        href={`/w/${workspaceSlug}/tickets/${formatTicketKey(ticket.projectKey, ticket.number)}`}
                        onSelect={(opener) => selectTicket(formatTicketKey(ticket.projectKey, ticket.number), opener)}
                      />
                    );
                  })}
            </div>
          ))}
        </SortableContext>
        {list.length === 0 ? (
          <div className="flex h-16 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
            {t("dropTickets")}
          </div>
        ) : null}
      </BoardColumn>
    );
  };

  return (
    <DndContext
      id="board-dnd"
      // Up and down only: sideways scrolling belongs to BoardScroller's edge strips.
      // Innermost first, so a column scrolls before the page does.
      autoScroll={{
        order: TraversalOrder.ReversedTreeOrder,
        threshold: { x: 0, y: 0.15 },
        canScroll: (element) => !element.hasAttribute("data-board-viewport"),
      }}
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={{ announcements: dragAnnouncements(td as (key: string, values: Record<string, string>) => string) }}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragOver={dragOver}
      onDragCancel={clearDrag}
      onDragEnd={endDrag}
    >
      {/* The unsaved-moves bar sticks to the bottom, so columns leave room for it above their Create button. */}
      <div className={cn("flex flex-col gap-3", pending.moves.size > 0 && "[--board-reserve:7rem]")}>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            value={filters.scope}
            onValueChange={(value) => value && onFiltersChange({ scope: value as BoardFilters["scope"] })}
            aria-label={t("scopeActive")}
            className="flex-wrap"
          >
            <ToggleGroupItem value="backlog" className="h-7 px-2.5 text-xs">
              {t("scopeBacklog")}
            </ToggleGroupItem>
            <ToggleGroupItem value="active" disabled={!hasActiveSprint} className="h-7 px-2.5 text-xs">
              {t("scopeActive")}
            </ToggleGroupItem>
            <ToggleGroupItem value="all" className="h-7 px-2.5 text-xs">
              {t("scopeAll")}
            </ToggleGroupItem>
          </ToggleGroup>
          <div className="flex-1" />
          <SavedViewMenu
            views={savedViews}
            activeId={activeViewId}
            disabled={deletingViewId !== null}
            onSelect={applySavedView}
            onSaveCurrent={() => setSaveViewOpen(true)}
            onDelete={(id) => setDeleteViewTarget({ id, name: savedViews.find((view) => view.id === id)?.name ?? "" })}
          />
        </div>
        <BoardToolbar
          filters={filters}
          people={people}
          labels={labels}
          ticketTypes={ticketTypes}
          epics={epics}
          onChange={onFiltersChange}
        />
        {items.length === 0 ? (
          <EmptyState
            title={t("noTickets")}
            action={
              <Button
                type="button"
                onClick={() => setCreateStatus(statuses.find((s) => s.category === "todo")?.key ?? statuses[0]?.key ?? "todo")}
              >
                {ts("createTicket")}
              </Button>
            }
          />
        ) : null}
        <BoardScroller dragging={activeId !== null}>{statuses.map((column) => renderColumn(column.key))}</BoardScroller>
        {totalTickets !== undefined && totalTickets > tickets.length ? <ResultCount shown={tickets.length} total={totalTickets} /> : null}
        {pending.moves.size > 0 ? (
          <PendingMovesBar
            count={pending.moves.size}
            hidden={hiddenChanges}
            failed={failedChanges}
            submitting={pending.submitting}
            onDiscard={pending.discard}
            onSubmit={() => void submitMoves()}
          />
        ) : null}
      </div>
      <DragOverlay>
        {activeTicket ? (
          // No width here: DragOverlay is already the size of the card being dragged.
          <SortableBoardCard
            id={activeTicket.id}
            projectKey={activeTicket.projectKey}
            number={activeTicket.number}
            title={activeTicket.title}
            type={activeTicket.type}
            typeName={activeTicket.typeName}
            typeColor={activeTicket.typeColor}
            priority={activeTicket.priority}
            points={activeTicket.points}
            epic={activeTicket.epicTitle || null}
            assignee={activeTicket.assignee}
            blocked={activeTicket.blocked}
            gitStatus={activeTicket.gitStatus}
            checklist={{ done: activeTicket.checklistDone, total: activeTicket.checklistTotal }}
            isOverlay
          />
        ) : null}
      </DragOverlay>
      {needsFields?.missing ? (
        <RequiredFieldsDialog
          key={needsFields.id}
          missing={needsFields.missing}
          people={people}
          labels={labels}
          onCancel={() => setDismissed((prev) => [...prev, needsFields.id])}
          onSubmit={(values) =>
            void pending.resolve(needsFields.id, values).then(({ saved }) => {
              if (saved > 0) toast.success(t("changesSaved", { count: saved }));
            })
          }
        />
      ) : null}
      <BoardOverlays
        workspaceId={workspaceId}
        projectKey={projectKey}
        createStatus={createStatus}
        onCloseCreate={() => setCreateStatus(null)}
        selectedKey={selected}
        onCloseTicket={closeTicket}
      />
      <Dialog
        open={saveViewOpen}
        onOpenChange={(open) => {
          if (!open && savingView) return;
          setSaveViewOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void saveCurrentView();
            }}
            className="flex flex-col gap-3"
          >
            <DialogHeader>
              <DialogTitle>{t("saveViewTitle")}</DialogTitle>
              <DialogDescription className="sr-only">{t("saveViewDescription")}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="board-view-name">{t("viewName")}</Label>
              <Input
                id="board-view-name"
                autoFocus
                value={saveViewName}
                maxLength={80}
                disabled={savingView}
                onChange={(event) => setSaveViewName(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={savingView || !saveViewName.trim()} aria-busy={savingView || undefined}>
                {t("saveViewTitle")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={pending.leaving} onOpenChange={(open) => !open && pending.stay()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("leaveTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("leaveBody", { count: pending.moves.size })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={pending.stay}>{t("stay")}</AlertDialogCancel>
            <AlertDialogAction onClick={pending.confirmLeave}>{t("leave")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteViewTarget !== null}
        onOpenChange={(open) => {
          if (!open && deletingViewId) return;
          if (!open) setDeleteViewTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteViewTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteViewBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingViewId !== null}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deletingViewId !== null}
              aria-busy={deletingViewId !== null || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deleteViewTarget) void deleteView(deleteViewTarget.id);
              }}
            >
              {t("deleteViewTitle")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DndContext>
  );
}
