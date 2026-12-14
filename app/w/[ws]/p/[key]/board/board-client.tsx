"use client";

import {
  type CollisionDetection,
  closestCorners,
  DndContext,
  type DragEndEvent,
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
import { deleteSavedFilterAction, saveSavedFilterAction, updateIssueAction } from "@/app/actions/issues";
import { BoardColumn } from "@/components/board/board-column";
import { dragAnnouncements } from "@/components/board/drag-announcements";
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
import type { Priority } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import type { StatusCategory } from "@/components/ui/lozenge";
import { ResultCount } from "@/components/ui/result-count";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { matchesClientFilters } from "@/lib/issues/filter-model";
import { type BoardViewState, boardViewParams, parseBoardViewParams } from "@/lib/issues/saved-view-params";
import { rankBetween } from "@/lib/rank";
import { formatIssueKey } from "@/lib/utils";
import { BoardOverlays } from "./board-overlays-client";
import { type BoardFilters, type BoardPerson, BoardToolbar } from "./board-toolbar-client";

export type IssueView = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  type: string;
  typeName: string;
  typeColor: string;
  typeParentRule: "none" | "epic_child" | "subtask" | "any";
  status: string;
  statusName: string;
  category: StatusCategory;
  priority: Priority;
  assignee: BoardPerson | null;
  points: number;
  labels: string[];
  epicTitle: string;
  blocked: boolean;
  /** Checklist rollup (B11) shown as the n/m chip on the card. */
  checklistDone: number;
  checklistTotal: number;
  /** Fractional index inside its column; persisted on drag so reorders survive a reload. */
  rank: string | null;
};

type Props = {
  workspaceId: string;
  workspaceSlug: string;
  projectId: string;
  projectKey: string;
  issues: IssueView[];
  statuses: { key: string; name: string; category: StatusCategory }[];
  people: BoardPerson[];
  labels: { id: string; name: string }[];
  currentUserId: string;
  /** Server-side total matching the loaded window (A2a honest counts). */
  totalIssues?: number;
  initialSelectedKey: string | null;
  hasActiveSprint: boolean;
  initialFilters: BoardFilters;
  savedViews: { id: string; name: string; mine: boolean; params: Record<string, string> }[];
};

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
  currentUserId,
  totalIssues,
  initialSelectedKey,
  hasActiveSprint,
  initialFilters,
  savedViews,
}: Props) {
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

  const statusByKey = new Map(statuses.map((status) => [status.key, status]));
  const statusName = (key: string) => statusByKey.get(key)?.name ?? key;

  // Shared filter predicate (lib/issues/filter-model): the board filters its
  // loaded sprint window in the browser with the same model the server runs.
  const visible = items.filter((issue) =>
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
        assigneeId: filters.assigneeId || undefined,
        label: filters.label || undefined,
        typeKey: filters.type || undefined,
        epicTitle: filters.epic || undefined,
        mineForUserId: filters.mine ? currentUserId : undefined,
        blockedOnly: filters.blocked,
      },
    ),
  );
  const epics = [...new Set(items.map((issue) => issue.epicTitle).filter(Boolean))];
  const activeIssue = items.find((issue) => issue.id === activeId) ?? null;

  const toViewState = (value: BoardFilters): BoardViewState => ({ ...value, q: value.query });
  const urlFor = (next: BoardFilters, key: string | null) => {
    const params = new URLSearchParams(boardViewParams(toViewState(next)));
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
    const next: BoardFilters = {
      scope: decoded.scope,
      query: decoded.q,
      assigneeId: decoded.assigneeId,
      label: decoded.label,
      type: decoded.type,
      epic: decoded.epic,
      mine: decoded.mine,
      blocked: decoded.blocked,
      groupBy: decoded.groupBy,
    };
    setActiveViewId(id);
    commitFilters(next);
    setActiveViewId(id);
  };

  const [deletingViewId, setDeletingViewId] = useState<string | null>(null);
  const [deleteViewTarget, setDeleteViewTarget] = useState<{ id: string; name: string } | null>(null);
  const movingRef = useRef(false);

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
  const persistMove = async (issue: IssueView, status: string, rank: string | null, previous: IssueView[]) => {
    if (movingRef.current) return;
    movingRef.current = true;
    try {
      const key = formatIssueKey(projectKey, issue.number);
      const result = await updateIssueAction({ workspaceId, key, status, ...(rank ? { rank } : {}) });
      if (!result.ok) {
        setItems(previous);
        toast.error(result.error.message);
        return;
      }
      toast.success(t("movedTo", { key, status: statusName(status) }));
    } finally {
      movingRef.current = false;
    }
  };

  const endDrag = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    // One move write at a time: a second drag landing mid-flight would be
    // reverted by the first write's stale rollback snapshot.
    if (movingRef.current) return;
    if (!over || String(over.id) === String(active.id)) return;
    const dragged = items.find((issue) => issue.id === String(active.id));
    if (!dragged) return;
    const target = String(over.id);
    const overIssue = items.find((issue) => issue.id === target);
    const status = statusByKey.has(target) ? target : overIssue?.status;
    if (!status) return;
    // Cards render with the largest rank first, so a rank between `over` (below) and
    // the card above it puts the dragged card exactly where it was dropped. Without
    // persisting the rank, same-column reorders would revert on reload.
    const columnIssues = items.filter((issue) => issue.status === status && issue.id !== dragged.id);
    let rank: string | null = null;
    if (overIssue && overIssue.id !== dragged.id) {
      const index = columnIssues.findIndex((issue) => issue.id === overIssue.id);
      rank =
        index >= 0
          ? rankBetween(columnIssues[index]?.rank ?? null, columnIssues[index - 1]?.rank ?? null)
          : rankBetween(columnIssues[0]?.rank ?? null, null);
    } else if (columnIssues.length > 0) {
      rank = rankBetween(null, columnIssues[columnIssues.length - 1]?.rank ?? null);
    } else {
      rank = rankBetween(null, null);
    }
    const previous = items;
    setItems((prev) => {
      let next = prev.map((issue) => (issue.id === dragged.id ? { ...issue, status, rank: rank ?? issue.rank } : issue));
      if (overIssue && overIssue.id !== dragged.id) {
        const from = next.findIndex((issue) => issue.id === dragged.id);
        const to = next.findIndex((issue) => issue.id === overIssue.id);
        if (from >= 0 && to >= 0) {
          const reordered = [...next];
          const [moved] = reordered.splice(from, 1);
          if (moved) reordered.splice(to, 0, moved);
          next = reordered;
        }
      }
      return next;
    });
    void persistMove(dragged, status, rank, previous);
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
                : group.items.map((issue) => (
                    <SortableBoardCard
                      key={issue.id}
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
                  ))}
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
      autoScroll={false}
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={{ announcements: dragAnnouncements(td as (key: string, values: Record<string, string>) => string) }}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragCancel={() => setActiveId(null)}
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
        <BoardToolbar
          filters={filters}
          people={people}
          labels={labels}
          epics={epics}
          currentUserId={currentUserId}
          onChange={onFiltersChange}
        />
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
        <div className="flex gap-4 overflow-x-auto pt-1">{statuses.map((column) => renderColumn(column.key))}</div>
        {totalIssues !== undefined && totalIssues > issues.length ? <ResultCount shown={issues.length} total={totalIssues} /> : null}
      </div>
      <DragOverlay>
        {activeIssue ? (
          <div className="w-64">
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
          </div>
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
