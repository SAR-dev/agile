"use client";

import { closestCorners, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { startSprintAction } from "@/app/actions/sprints";
import { dragAnnouncements } from "@/components/board/drag-announcements";
import { MultiSelectToolbar } from "@/components/board/multi-select-toolbar";
import { SprintSectionHeader } from "@/components/board/sprint-section-header";
import { IssueSheet } from "@/components/issues/issue-sheet";
import { useSelectedIssue } from "@/components/issues/use-selected-issue";
import { EmptyState } from "@/components/ui/empty-state";
import { formatIssueKey } from "@/lib/utils";
import { BacklogEpicSidebar } from "./backlog-epic-sidebar";
import { BacklogSection } from "./backlog-section";
import { BacklogToolbar } from "./backlog-toolbar";
import type { BacklogProps, IssueView, SprintView } from "./backlog-types";
import { DeleteViewDialog, SaveViewDialog } from "./backlog-view-dialogs";
import { useBacklogFilters } from "./use-backlog-filters";
import { useBacklogMoves } from "./use-backlog-moves";
import { useBacklogSavedViews } from "./use-backlog-saved-views";

export type { IssueView, SprintView } from "./backlog-types";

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
}: BacklogProps) {
  const router = useRouter();
  const t = useTranslations("backlog");
  const terr = useTranslations("errors");
  const ti = useTranslations("issues");
  const tn = useTranslations("nav");
  const td = useTranslations("board");
  const [items, setItems] = useState<IssueView[]>(issues);
  const [startingSprintId, setStartingSprintId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => setItems(issues), [issues]);

  const { selected: selectedKey, openIssue: selectIssue, closeIssue } = useSelectedIssue(initialSelectedKey);
  const { filters, epic, activeViewId, setActiveViewId, onFiltersChange, setEpicAndSync, applySavedView } = useBacklogFilters({
    initialFilters,
    initialEpic,
    selectedKey,
    savedViews,
  });
  const {
    saveViewOpen,
    setSaveViewOpen,
    saveViewName,
    setSaveViewName,
    savingView,
    deletingViewId,
    deleteViewTarget,
    setDeleteViewTarget,
    saveCurrentView,
    deleteView,
  } = useBacklogSavedViews({ workspaceId, projectId, filters, epic, activeViewId, setActiveViewId });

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

  const openIssue = (issue: IssueView, opener?: HTMLElement | null) => selectIssue(formatIssueKey(issue.projectKey, issue.number), opener);
  const { bulkMoving, endDrag, moveSelected } = useBacklogMoves({
    workspaceId,
    projectKey,
    items,
    setItems,
    sectionIds: sections.map((section) => section.id),
    selectedIds,
    setSelectedIds,
  });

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
        <BacklogToolbar
          filters={filters}
          people={people}
          labelOptions={labelOptions}
          savedViews={savedViews}
          activeViewId={activeViewId}
          deletingViewId={deletingViewId}
          onFiltersChange={onFiltersChange}
          onSelectView={applySavedView}
          onSaveCurrent={() => setSaveViewOpen(true)}
          onDeleteView={(id) => setDeleteViewTarget({ id, name: savedViews.find((view) => view.id === id)?.name ?? "" })}
        />
        <MultiSelectToolbar
          count={selectedIds.length}
          disabled={bulkMoving}
          onClear={() => setSelectedIds([])}
          onMove={() => void moveSelected(sections[0]?.id ?? null)}
        />
        <div className="flex gap-4">
          <BacklogEpicSidebar epics={epics} epic={epic} onSelect={setEpicAndSync} />
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {filtered.length === 0 ? <EmptyState title={t("empty")} /> : null}
            {sections.map((section) => (
              <BacklogSection
                key={section.id}
                id={section.id}
                header={
                  <SprintSectionHeader
                    name={section.name}
                    startDate={section.sprint?.startsOn ?? "—"}
                    endDate={section.sprint?.endsOn ?? "—"}
                    goal={section.sprint?.goal}
                    issueCount={filtered.filter((issue) => issue.sprintId === section.id).length}
                    points={filtered.filter((issue) => issue.sprintId === section.id).reduce((sum, issue) => sum + issue.points, 0)}
                    active={section.sprint?.state === "active"}
                    startDisabled={startingSprintId === section.id}
                    onStartSprint={
                      section.sprint && section.sprint.state === "planned" ? () => void startSprint(section.sprint) : undefined
                    }
                  />
                }
                sectionIssues={filtered.filter((issue) => issue.sprintId === section.id)}
                allIssues={issues}
                sectionTotals={sectionTotals}
                workspaceId={workspaceId}
                projectKey={projectKey}
                workspaceSlug={workspaceSlug}
                selectedIds={selectedIds}
                setSelectedIds={setSelectedIds}
                onOpenIssue={openIssue}
              />
            ))}
            <BacklogSection
              id="backlog"
              header={
                <div className="flex items-center gap-2 border-b border-border pb-2">
                  <span className="font-semibold">{tn("backlog")}</span>
                  <span className="text-xs text-muted-foreground">
                    {t("sectionMeta", {
                      issues: filtered.filter((issue) => issue.sprintId === null).length,
                      points: filtered.filter((issue) => issue.sprintId === null).reduce((sum, issue) => sum + issue.points, 0),
                    })}
                  </span>
                </div>
              }
              sectionIssues={filtered.filter((issue) => issue.sprintId === null)}
              allIssues={issues}
              sectionTotals={sectionTotals}
              workspaceId={workspaceId}
              projectKey={projectKey}
              workspaceSlug={workspaceSlug}
              selectedIds={selectedIds}
              setSelectedIds={setSelectedIds}
              onOpenIssue={openIssue}
            />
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
      <SaveViewDialog
        open={saveViewOpen}
        onOpenChange={(open) => {
          if (!open && savingView) return;
          setSaveViewOpen(open);
        }}
        name={saveViewName}
        onNameChange={setSaveViewName}
        saving={savingView}
        onSave={() => void saveCurrentView()}
      />
      <DeleteViewDialog
        open={deleteViewTarget !== null}
        onOpenChange={(open) => {
          if (!open && deletingViewId) return;
          if (!open) setDeleteViewTarget(null);
        }}
        deleting={deletingViewId !== null}
        onDelete={() => {
          if (deleteViewTarget) void deleteView(deleteViewTarget.id);
        }}
      />
    </DndContext>
  );
}
