"use client";

import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronDown, ChevronRight } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { deleteSavedFilterAction, saveSavedFilterAction, updateIssueAction } from "@/app/actions/issues";
import { startSprintAction } from "@/app/actions/sprints";
import { BacklogRow } from "@/components/board/backlog-row";
import { dragAnnouncements } from "@/components/board/drag-announcements";
import { MultiSelectToolbar } from "@/components/board/multi-select-toolbar";
import { SprintSectionHeader } from "@/components/board/sprint-section-header";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { IssueSheet } from "@/components/issues/issue-sheet";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle-group";
import { boardViewParams, parseBoardViewParams } from "@/lib/issues/saved-view-params";
import { rankBetween } from "@/lib/rank";
import { cn, formatIssueKey } from "@/lib/utils";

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
  assignee: { id: string; name: string } | null;
  points: number;
  labels: string[];
  epicTitle: string;
  sprintId: string | null;
  /** Fractional index; the list renders largest first. */
  rank: string | null;
  blocked: boolean;
};

export type SprintView = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  goal: string;
  state: "active" | "planned";
};

type BacklogFilters = { q: string; assigneeId: string; label: string; type: string; mine: boolean; blocked: boolean };

type Props = {
  workspaceId: string;
  projectId: string;
  projectKey: string;
  sprints: SprintView[];
  issues: IssueView[];
  /** Server totals per section id ("backlog" or sprint id) for honest counts (A2a). */
  sectionTotals?: Record<string, number>;
  workspaceSlug: string;
  initialSelectedKey: string | null;
  initialEpic: string | null;
  initialFilters: BacklogFilters;
  people: { id: string; name: string }[];
  labelOptions: { id: string; name: string }[];
  savedViews: { id: string; name: string; mine: boolean; params: Record<string, string> }[];
};

const CREATE_TRIGGER_CLASS = "h-8 w-full justify-center border border-dashed border-border-strong text-muted-foreground";

function SectionDropZone({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cn("flex flex-col gap-0.5 rounded-lg p-0.5 transition-colors", isOver && "bg-accent/60")}>
      {children}
    </div>
  );
}

/** Backlog sections with epic filtering, multi-select, dnd-kit moves and the issue panel. */
export function BacklogContent({
  workspaceId,
  projectId,
  projectKey,
  sprints,
  issues,
  sectionTotals,
  workspaceSlug,
  initialSelectedKey,
  initialEpic,
  initialFilters,
  people,
  labelOptions,
  savedViews,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("backlog");
  const terr = useTranslations("errors");
  const ti = useTranslations("issues");
  const tn = useTranslations("nav");
  const tb = useTranslations("boardPage");
  const td = useTranslations("board");
  const te = useTranslations("enums");
  const [items, setItems] = useState<IssueView[]>(issues);
  const [epic, setEpic] = useState(initialEpic ?? "");
  const [filters, setFilters] = useState<BacklogFilters>(initialFilters);
  const [activeViewId, setActiveViewId] = useState<string | undefined>(undefined);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [saveViewName, setSaveViewName] = useState("");
  const [savingView, setSavingView] = useState(false);
  const [startingSprintId, setStartingSprintId] = useState<string | null>(null);
  const urlTimer = useRef<number | undefined>(undefined);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => setItems(issues), [issues]);
  useEffect(() => setFilters(initialFilters), [initialFilters]);
  useEffect(() => setEpic(initialEpic ?? ""), [initialEpic]);
  useEffect(() => () => window.clearTimeout(urlTimer.current), []);

  const epics = [...new Set(items.map((issue) => issue.epicTitle).filter(Boolean))];
  const filtered = items.filter((issue) => !epic || issue.epicTitle === epic);
  const extraSprintIds = [
    ...new Set(items.map((issue) => issue.sprintId).filter((id): id is string => Boolean(id) && !sprints.some((s) => s.id === id))),
  ];
  const sections = [
    ...sprints.map((sprint) => ({ id: sprint.id, name: sprint.name, sprint })),
    ...extraSprintIds.map((id) => ({ id, name: ti("sprint"), sprint: null })),
  ];

  const startSprint = async (sprint: SprintView) => {
    if (startingSprintId) return;
    setStartingSprintId(sprint.id);
    try {
      const result = await startSprintAction({ workspaceId, projectKey, sprintId: sprint.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(td("sprintStarted", { name: sprint.name }));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setStartingSprintId(null);
    }
  };

  const { selected: selectedKey, openIssue: selectIssue, closeIssue } = useSelectedIssue(initialSelectedKey);

  const urlFor = (nextFilters: BacklogFilters, nextEpic: string) => {
    const params = new URLSearchParams(
      boardViewParams({
        scope: "all",
        q: nextFilters.q,
        assigneeId: nextFilters.assigneeId,
        label: nextFilters.label,
        type: nextFilters.type,
        epic: nextEpic,
        mine: nextFilters.mine,
        blocked: nextFilters.blocked,
        groupBy: "none",
      }),
    );
    if (selectedKey) params.set("selected", selectedKey);
    const search = params.toString();
    return search ? `${pathname}?${search}` : pathname;
  };
  const commitFilters = (next: BacklogFilters, nextEpic: string = epic, debounce = false) => {
    setFilters(next);
    setEpic(nextEpic);
    setActiveViewId(undefined);
    window.clearTimeout(urlTimer.current);
    urlTimer.current = window.setTimeout(() => router.replace(urlFor(next, nextEpic), { scroll: false }), debounce ? 300 : 0);
  };
  const onFiltersChange = (patch: Partial<BacklogFilters>) => {
    const onlyQuery = Object.keys(patch).length === 1 && "q" in patch;
    commitFilters({ ...filters, ...patch }, epic, onlyQuery);
  };
  const setEpicAndSync = (nextEpic: string) => commitFilters(filters, nextEpic);

  const applySavedView = (id: string) => {
    const view = savedViews.find((entry) => entry.id === id);
    if (!view) return;
    const decoded = parseBoardViewParams(view.params, false);
    const next: BacklogFilters = {
      q: decoded.q,
      assigneeId: decoded.assigneeId,
      label: decoded.label,
      type: decoded.type,
      mine: decoded.mine,
      blocked: decoded.blocked,
    };
    setActiveViewId(id);
    commitFilters(next, decoded.epic);
    setActiveViewId(id);
  };

  const [deletingViewId, setDeletingViewId] = useState<string | null>(null);
  const [deleteViewTarget, setDeleteViewTarget] = useState<{ id: string; name: string } | null>(null);
  const [bulkMoving, setBulkMoving] = useState(false);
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
        query: {
          version: 2,
          params: boardViewParams({
            scope: "all",
            q: filters.q,
            assigneeId: filters.assigneeId,
            label: filters.label,
            type: filters.type,
            epic,
            mine: filters.mine,
            blocked: filters.blocked,
            groupBy: "none",
          }),
        },
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setSaveViewOpen(false);
      setSaveViewName("");
      toast.success(tb("viewSaved"));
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
      toast.success(tb("viewDeleted"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setDeletingViewId(null);
    }
  };
  const openIssue = (issue: IssueView, opener?: HTMLElement | null) => selectIssue(formatIssueKey(issue.projectKey, issue.number), opener);

  const persistSprint = async (issue: IssueView, sprintId: string | null, previous: IssueView[], rank?: string | null) => {
    if (movingRef.current) return;
    movingRef.current = true;
    try {
      const key = formatIssueKey(projectKey, issue.number);
      const result = await updateIssueAction({ workspaceId, key, sprintId, ...(rank ? { rank } : {}) });
      if (!result.ok) {
        setItems(previous);
        toast.error(result.error.message);
        return;
      }
      toast.success(sprintId ? t("movedIntoSprint") : t("movedToBacklog"));
    } finally {
      movingRef.current = false;
    }
  };

  const endDrag = ({ active, over }: DragEndEvent) => {
    if (!over || movingRef.current) return;
    const dragged = items.find((issue) => issue.id === String(active.id));
    if (!dragged) return;
    const target = String(over.id);
    const overIssue = items.find((issue) => issue.id === target);
    const isSection = target === "backlog" || sections.some((section) => section.id === target);
    if (!isSection && !overIssue) return;
    const sprintId = isSection ? (target === "backlog" ? null : target) : (overIssue?.sprintId ?? null);
    // Rows render with the largest rank first, so a rank between `row` (below) and
    // `row - 1` (above) puts the dragged issue exactly where it was dropped.
    const sectionIssues = items.filter((issue) => issue.sprintId === sprintId && issue.id !== dragged.id);
    let rank: string | null = null;
    if (overIssue && overIssue.id !== dragged.id) {
      const index = sectionIssues.findIndex((issue) => issue.id === overIssue.id);
      rank =
        index >= 0
          ? rankBetween(sectionIssues[index]?.rank ?? null, sectionIssues[index - 1]?.rank ?? null)
          : rankBetween(sectionIssues[0]?.rank ?? null, null);
    } else if (sectionIssues.length > 0) {
      rank = rankBetween(null, sectionIssues[sectionIssues.length - 1]?.rank ?? null);
    } else {
      rank = rankBetween(null, null);
    }
    const previous = items;
    setItems((prev) => {
      const next = prev.map((issue) => (issue.id === dragged.id ? { ...issue, sprintId } : issue));
      if (overIssue && overIssue.id !== dragged.id) {
        const from = next.findIndex((issue) => issue.id === dragged.id);
        const to = next.findIndex((issue) => issue.id === overIssue.id);
        if (from >= 0 && to >= 0) {
          const reordered = [...next];
          const [moved] = reordered.splice(from, 1);
          if (moved) reordered.splice(to, 0, moved);
          return reordered;
        }
      }
      return next;
    });
    void persistSprint(dragged, sprintId, previous, rank);
  };

  const moveSelected = async (targetSprintId: string | null) => {
    if (bulkMoving || movingRef.current) return;
    const chosen = items.filter((issue) => selectedIds.includes(issue.id));
    if (chosen.length === 0) return;
    const previous = items;
    const previousById = new Map(previous.map((issue) => [issue.id, issue]));
    // Park the batch at the top of the target section, keeping their relative order.
    const sectionIssues = items.filter((issue) => issue.sprintId === targetSprintId && !selectedIds.includes(issue.id));
    let above: string | null = null;
    const ranks = new Map<string, string | null>();
    for (const issue of chosen) {
      const rank = rankBetween(sectionIssues[0]?.rank ?? null, above);
      ranks.set(issue.id, rank);
      above = rank;
    }
    setItems((prev) => prev.map((issue) => (selectedIds.includes(issue.id) ? { ...issue, sprintId: targetSprintId } : issue)));
    setBulkMoving(true);
    movingRef.current = true;
    const failedIds: string[] = [];
    try {
      for (const issue of chosen) {
        const key = formatIssueKey(projectKey, issue.number);
        const rank = ranks.get(issue.id);
        const result = await updateIssueAction({ workspaceId, key, sprintId: targetSprintId, ...(rank ? { rank } : {}) });
        if (!result.ok) failedIds.push(issue.id);
      }
    } catch {
      for (const issue of chosen) if (!failedIds.includes(issue.id)) failedIds.push(issue.id);
    } finally {
      setBulkMoving(false);
      movingRef.current = false;
    }
    if (failedIds.length > 0) {
      // Roll back only the failed items; successes keep their new section.
      setItems((prev) => prev.map((issue) => (failedIds.includes(issue.id) ? (previousById.get(issue.id) ?? issue) : issue)));
      setSelectedIds(failedIds);
      toast.error(tb("bulkMoveFailed", { count: failedIds.length }));
      return;
    }
    setSelectedIds([]);
    toast.success(tb("bulkMoved", { count: chosen.length }));
    router.refresh();
  };

  const renderRows = (sectionIssues: IssueView[]) => (
    <SortableContext items={sectionIssues.map((issue) => issue.id)} strategy={verticalListSortingStrategy}>
      {sectionIssues.map((issue) => (
        <BacklogRow
          key={issue.id}
          id={issue.id}
          projectKey={issue.projectKey}
          number={issue.number}
          title={issue.title}
          type={issue.type}
          typeColor={issue.typeColor}
          typeName={issue.typeName}
          priority={issue.priority}
          category={issue.category}
          statusName={issue.statusName}
          points={issue.points}
          assignee={issue.assignee}
          selected={selectedIds.includes(issue.id)}
          onSelectChange={(checked) => setSelectedIds((prev) => (checked ? [...prev, issue.id] : prev.filter((id) => id !== issue.id)))}
          href={`/w/${workspaceSlug}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
          onOpen={(opener) => openIssue(issue, opener)}
        />
      ))}
    </SortableContext>
  );

  const renderSection = (id: string, header: ReactNode, sectionIssues: IssueView[]) => {
    const isCollapsed = collapsed.includes(id);
    const Icon = isCollapsed ? ChevronRight : ChevronDown;
    return (
      <section key={id} className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={isCollapsed ? t("expand", { label: id }) : t("collapse", { label: id })}
            aria-expanded={!isCollapsed}
            onClick={() => setCollapsed((prev) => (isCollapsed ? prev.filter((item) => item !== id) : [...prev, id]))}
            className="rounded-md p-0.5 text-muted-foreground hover:bg-accent"
          >
            <Icon className="size-4" />
          </button>
          {header}
        </div>
        {isCollapsed ? null : (
          <SectionDropZone id={id}>
            {renderRows(sectionIssues)}
            {sectionIssues.length === 0 ? (
              <div className="flex h-8 items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground">
                {t("dropIssues")}
              </div>
            ) : null}
          </SectionDropZone>
        )}
        {(() => {
          const total = sectionTotals?.[id];
          const shown = issues.filter((issue) => (id === "backlog" ? issue.sprintId === null : issue.sprintId === id)).length;
          return total !== undefined && total > shown ? <ResultCount shown={shown} total={total} /> : null;
        })()}
        {isCollapsed ? null : (
          <CreateIssueDialog
            workspaceId={workspaceId}
            projectKey={projectKey}
            defaultSprintId={id === "backlog" ? undefined : id}
            trigger={
              <Button type="button" variant="ghost" size="sm" className={CREATE_TRIGGER_CLASS}>
                {tn("create")}
              </Button>
            }
          />
        )}
      </section>
    );
  };

  return (
    <DndContext
      id="backlog-dnd"
      sensors={sensors}
      collisionDetection={closestCorners}
      accessibility={{ announcements: dragAnnouncements(td as (key: string, values: Record<string, string>) => string) }}
      onDragEnd={endDrag}
      onDragCancel={() => undefined}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={t("filterIssues")}
            placeholder={t("filterIssues")}
            value={filters.q}
            onChange={(event) => onFiltersChange({ q: event.target.value })}
            className="h-7 w-48 text-xs"
          />
          <Select
            value={filters.assigneeId || "__any"}
            onValueChange={(value) => onFiltersChange({ assigneeId: value === "__any" ? "" : value })}
          >
            <SelectTrigger aria-label={t("anyAssignee")} className="h-7 w-44 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__any">{t("anyAssignee")}</SelectItem>
              {people.map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filters.label || "__any"} onValueChange={(value) => onFiltersChange({ label: value === "__any" ? "" : value })}>
            <SelectTrigger aria-label={t("anyLabel")} className="h-7 w-40 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__any">{t("anyLabel")}</SelectItem>
              {labelOptions.map((label) => (
                <SelectItem key={label.id} value={label.name}>
                  {label.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filters.type || "__any"} onValueChange={(value) => onFiltersChange({ type: value === "__any" ? "" : value })}>
            <SelectTrigger aria-label={t("anyType")} className="h-7 w-36 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__any">{t("anyType")}</SelectItem>
              {(["story", "task", "bug", "epic"] as const).map((type) => (
                <SelectItem key={type} value={type}>
                  {te(`issueType.${type}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Toggle
            pressed={filters.mine}
            onPressedChange={(mine) => onFiltersChange({ mine })}
            aria-label={t("myIssues")}
            className="h-7 px-2.5 text-xs"
          >
            {t("myIssues")}
          </Toggle>
          <Toggle
            pressed={filters.blocked}
            onPressedChange={(blocked) => onFiltersChange({ blocked })}
            aria-label={t("blocked")}
            className="h-7 px-2.5 text-xs"
          >
            {t("blocked")}
          </Toggle>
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
        <MultiSelectToolbar
          count={selectedIds.length}
          disabled={bulkMoving}
          onClear={() => setSelectedIds([])}
          onMove={() => void moveSelected(sections[0]?.id ?? null)}
        />
        <div className="flex gap-4">
          <aside className="hidden w-44 shrink-0 flex-col gap-0.5 border-r border-border pr-3 md:flex">
            <span className="pb-1 text-[11px] font-semibold uppercase text-muted-foreground">{tn("epics")}</span>
            <button
              type="button"
              onClick={() => setEpicAndSync("")}
              className={cn("h-7 rounded-md px-2 text-left text-sm hover:bg-accent", !epic && "bg-primary-subtle text-primary-strong")}
            >
              {t("allEpics")}
            </button>
            {epics.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setEpicAndSync(name)}
                className={cn(
                  "h-7 truncate rounded-md px-2 text-left text-sm hover:bg-accent",
                  epic === name && "bg-primary-subtle text-primary-strong",
                )}
              >
                {name}
              </button>
            ))}
          </aside>
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {filtered.length === 0 ? <EmptyState title={t("empty")} /> : null}
            {sections.map((section) =>
              renderSection(
                section.id,
                <SprintSectionHeader
                  name={section.name}
                  startDate={section.sprint?.startsOn ?? "—"}
                  endDate={section.sprint?.endsOn ?? "—"}
                  goal={section.sprint?.goal}
                  issueCount={filtered.filter((issue) => issue.sprintId === section.id).length}
                  points={filtered.filter((issue) => issue.sprintId === section.id).reduce((sum, issue) => sum + issue.points, 0)}
                  active={section.sprint?.state === "active"}
                  startDisabled={startingSprintId === section.id}
                  onStartSprint={section.sprint && section.sprint.state === "planned" ? () => void startSprint(section.sprint) : undefined}
                />,
                filtered.filter((issue) => issue.sprintId === section.id),
              ),
            )}
            {renderSection(
              "backlog",
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <span className="font-semibold">{tn("backlog")}</span>
                <span className="text-xs text-muted-foreground">
                  {t("sectionMeta", {
                    issues: filtered.filter((issue) => issue.sprintId === null).length,
                    points: filtered.filter((issue) => issue.sprintId === null).reduce((sum, issue) => sum + issue.points, 0),
                  })}
                </span>
              </div>,
              filtered.filter((issue) => issue.sprintId === null),
            )}
          </div>
        </div>
      </div>
      <IssueSheet
        workspaceId={workspaceId}
        issueKey={selectedKey}
        open={selectedKey !== null}
        onOpenChange={(next) => {
          if (!next) closeIssue();
        }}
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
            <DialogTitle>{tb("saveViewTitle")}</DialogTitle>
            <DialogDescription className="sr-only">{tb("saveViewDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="backlog-view-name">{tb("viewName")}</Label>
            <Input
              id="backlog-view-name"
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
              {tb("saveViewTitle")}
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
            <AlertDialogTitle>{tb("deleteViewTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{tb("deleteViewBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingViewId !== null}>{tb("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deletingViewId !== null}
              aria-busy={deletingViewId !== null || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (deleteViewTarget) void deleteView(deleteViewTarget.id);
              }}
            >
              {tb("deleteViewTitle")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DndContext>
  );
}
