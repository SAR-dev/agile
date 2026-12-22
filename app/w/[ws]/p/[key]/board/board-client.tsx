"use client";

import {
  type CollisionDetection,
  closestCorners,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { deleteSavedFilterAction, saveSavedFilterAction } from "@/app/actions/issues";
import { BoardColumn } from "@/components/board/board-column";
import { BoardScroller } from "@/components/board/board-scroller";
import { dragAnnouncements } from "@/components/board/drag-announcements";
import { PendingMovesBar } from "@/components/board/pending-moves-bar";
import { SortableBoardCard } from "@/components/board/sortable-board-card";
import { SwimlaneHeader } from "@/components/board/swimlane-header";
import { SavedViewMenu } from "@/components/issues/saved-view-menu";
import { useSelectedIssue } from "@/components/issues/use-selected-issue";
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
import { matchesClientFilters } from "@/lib/issues/filter-model";
import { dropIndex, type Placement, placementAt, projectCards } from "@/lib/issues/pending-moves";
import { type BoardViewState, boardViewParams, parseBoardViewParams } from "@/lib/issues/saved-view-params";
import { toSearchParams } from "@/lib/search-params";
import { formatIssueKey } from "@/lib/utils";
import { BoardOverlays } from "./board-overlays-client";
import { type BoardFilters, BoardToolbar } from "./board-toolbar-client";
import type { BoardContentProps, IssueView } from "./board-types";
import { usePendingMoves } from "./use-pending-moves";

export type { IssueView } from "./board-types";

/** Pointer position decides the target column; corners are only a fallback. */
const collisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  return pointer.length > 0 ? pointer : closestCorners(args);
};

/** Client shell for the board: filters, dnd-kit columns, quick create and the issue panel. */
export function BoardContent({
  workspaceId,
  workspaceSlug,
  projectId,
  projectKey,
  issues,
  statuses,
  people,
  labels,
  issueTypes,
  currentUserId,
  totalIssues,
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
  const ti = useTranslations("issues");
  const ts = useTranslations("shell");
  const [items, setItems] = useState<IssueView[]>(issues);
  const [filters, setFilters] = useState<BoardFilters>(initialFilters);
  const [activeViewId, setActiveViewId] = useState<string | undefined>(undefined);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [saveViewName, setSaveViewName] = useState("");
  const [savingView, setSavingView] = useState(false);
  const urlTimer = useRef<number | undefined>(undefined);
  const { selected, openIssue: selectIssue, closeIssue } = useSelectedIssue(initialSelectedKey);
  const [createStatus, setCreateStatus] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => setItems(issues), [issues]);
  useEffect(() => setFilters(initialFilters), [initialFilters]);
  useEffect(() => () => window.clearTimeout(urlTimer.current), []);
  const pending = usePendingMoves({
    workspaceId,
    onSaved: ({ id, ...saved }) => setItems((prev) => prev.map((issue) => (issue.id === id ? { ...issue, ...saved } : issue))),
    messages: { conflict: t("pendingConflict"), unexpected: terr("unexpected") },
  });
  /** Column the dragged card is hovering, so a gap opens there before the drop. */
  const [preview, setPreview] = useState<(Placement & { id: string }) | null>(null);
  const shown = projectCards(items, pending.moves, preview);

  const statusByKey = new Map(statuses.map((status) => [status.key, status]));
  const statusName = (key: string) => statusByKey.get(key)?.name ?? key;

  // Shared filter predicate (lib/issues/filter-model): the board filters its
  // loaded sprint window in the browser with the same model the server runs.
  const visible = shown.filter((issue) =>
    matchesClientFilters(
      {
        key: formatIssueKey(issue.projectKey, issue.number),
        title: issue.title,
        labels: issue.labels,
        assigneeId: issue.assignee?.id ?? null,
        type: issue.type,
        epicTitle: issue.epicTitle,
        blocked: issue.blocked,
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
  const epics = [...new Set(items.map((issue) => issue.epicTitle).filter(Boolean))];
  const activeIssue = items.find((issue) => issue.id === activeId) ?? null;
  const hiddenChanges = [...pending.moves.keys()].filter((id) => !visible.some((issue) => issue.id === id)).length;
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
    const status = statusByKey.has(overId) ? overId : shown.find((issue) => issue.id === overId)?.status;
    if (!status) return null;
    const columnIds = shown.filter((issue) => issue.status === status).map((issue) => issue.id);
    const rect = active.rect.current.translated;
    const below = rect !== null && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
    return { id, status, index: dropIndex(columnIds, id, overId, below) };
  };

  // Within a column the sortable list opens the gap itself; across columns the
  // card has to join the target list first.
  const dragOver = (event: DragOverEvent) => {
    const target = dropTarget(event);
    if (!target || shown.find((issue) => issue.id === target.id)?.status === target.status) return;
    setPreview({ id: target.id, ...placementAt(items, pending.moves, target.id, target.status, target.index) });
  };

  const clearDrag = () => {
    setActiveId(null);
    setPreview(null);
  };

  /** Dropping only records the move; nothing is saved until Submit. */
  const endDrag = (event: DragEndEvent) => {
    const target = dropTarget(event);
    const dragged = items.find((issue) => issue.id === String(event.active.id));
    clearDrag();
    if (!target || !dragged) return;
    pending.move(items, dragged.id, formatIssueKey(projectKey, dragged.number), target.status, target.index);
  };

  const submitMoves = async () => {
    const { saved, failed } = await pending.submit();
    if (saved > 0) toast.success(t("changesSaved", { count: saved }));
    if (failed > 0) toast.error(t("changesFailed", { count: failed }));
  };

  const renderColumn = (status: string) => {
    const meta = statusByKey.get(status);
    const list = visible.filter((issue) => issue.status === status);
    const groups: { label: string; items: IssueView[] }[] = [];
    if (filters.groupBy === "none") {
      groups.push({ label: "", items: list });
    } else {
      const byKey = new Map<string, IssueView[]>();
      for (const issue of list) {
        const key = filters.groupBy === "assignee" ? (issue.assignee?.name ?? ti("unassigned")) : issue.epicTitle || t("noEpic");
        byKey.set(key, [...(byKey.get(key) ?? []), issue]);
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
        points={list.reduce((sum, issue) => sum + issue.points, 0)}
        onCreate={() => setCreateStatus(status)}
      >
        <SortableContext items={list.map((issue) => issue.id)} strategy={verticalListSortingStrategy}>
          {groups.map((group) => (
            <div key={group.label || "all"} className="flex flex-col gap-2">
              {group.label ? (
                <SwimlaneHeader
                  groupBy={filters.groupBy === "assignee" ? "assignee" : "epic"}
                  label={group.label}
                  avatar={group.items[0]?.assignee}
                  count={group.items.length}
                  points={group.items.reduce((sum, issue) => sum + issue.points, 0)}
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
                : group.items.map((issue) => {
                    const move = pending.moves.get(issue.id);
                    return (
                      <SortableBoardCard
                        key={issue.id}
                        dragDisabled={pending.submitting}
                        pending={
                          move
                            ? {
                                fromStatus: move.from.status === move.to.status ? null : statusName(move.from.status),
                                error: move.error,
                                disabled: pending.submitting,
                                onUndo: () => pending.undo(issue.id),
                              }
                            : undefined
                        }
                        id={issue.id}
                        projectKey={issue.projectKey}
                        number={issue.number}
                        title={issue.title}
                        type={issue.type}
                        typeName={issue.typeName}
                        typeColor={issue.typeColor}
                        priority={issue.priority}
                        points={issue.points}
                        epic={issue.epicTitle || null}
                        assignee={issue.assignee}
                        blocked={issue.blocked}
                        checklist={{ done: issue.checklistDone, total: issue.checklistTotal }}
                        selected={selected === formatIssueKey(issue.projectKey, issue.number)}
                        href={`/w/${workspaceSlug}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
                        onSelect={(opener) => selectIssue(formatIssueKey(issue.projectKey, issue.number), opener)}
                      />
                    );
                  })}
            </div>
          ))}
        </SortableContext>
        {list.length === 0 ? (
          <div className="flex h-16 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
            {t("dropIssues")}
          </div>
        ) : null}
      </BoardColumn>
    );
  };

  return (
    <DndContext
      id="board-dnd"
      // Up and down only: sideways scrolling belongs to BoardScroller's edge strips.
      autoScroll={{ threshold: { x: 0, y: 0.15 }, canScroll: (element) => !element.hasAttribute("data-board-viewport") }}
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={{ announcements: dragAnnouncements(td as (key: string, values: Record<string, string>) => string) }}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragOver={dragOver}
      onDragCancel={clearDrag}
      onDragEnd={endDrag}
    >
      <div className="flex flex-col gap-3">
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
        <BoardToolbar filters={filters} people={people} labels={labels} issueTypes={issueTypes} epics={epics} onChange={onFiltersChange} />
        {items.length === 0 ? (
          <EmptyState
            title={t("noIssues")}
            action={
              <Button
                type="button"
                onClick={() => setCreateStatus(statuses.find((s) => s.category === "todo")?.key ?? statuses[0]?.key ?? "todo")}
              >
                {ts("createIssue")}
              </Button>
            }
          />
        ) : null}
        <BoardScroller dragging={activeId !== null}>{statuses.map((column) => renderColumn(column.key))}</BoardScroller>
        {totalIssues !== undefined && totalIssues > issues.length ? <ResultCount shown={issues.length} total={totalIssues} /> : null}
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
        {activeIssue ? (
          // No width here: DragOverlay is already the size of the card being dragged.
          <SortableBoardCard
            id={activeIssue.id}
            projectKey={activeIssue.projectKey}
            number={activeIssue.number}
            title={activeIssue.title}
            type={activeIssue.type}
            typeName={activeIssue.typeName}
            typeColor={activeIssue.typeColor}
            priority={activeIssue.priority}
            points={activeIssue.points}
            epic={activeIssue.epicTitle || null}
            assignee={activeIssue.assignee}
            blocked={activeIssue.blocked}
            checklist={{ done: activeIssue.checklistDone, total: activeIssue.checklistTotal }}
            isOverlay
          />
        ) : null}
      </DragOverlay>
      <BoardOverlays
        workspaceId={workspaceId}
        projectKey={projectKey}
        createStatus={createStatus}
        onCloseCreate={() => setCreateStatus(null)}
        selectedKey={selected}
        onCloseIssue={closeIssue}
      />
      <Dialog
        open={saveViewOpen}
        onOpenChange={(open) => {
          if (!open && savingView) return;
          setSaveViewOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("saveViewTitle")}</DialogTitle>
            <DialogDescription className="sr-only">{t("saveViewDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="board-view-name">{t("viewName")}</Label>
            <Input
              id="board-view-name"
              value={saveViewName}
              maxLength={80}
              disabled={savingView}
              onChange={(event) => setSaveViewName(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              disabled={savingView || !saveViewName.trim()}
              aria-busy={savingView || undefined}
              onClick={() => void saveCurrentView()}
            >
              {t("saveViewTitle")}
            </Button>
          </DialogFooter>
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
