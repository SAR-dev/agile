"use client";

import { DndContext, DragOverlay } from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { startSprintAction } from "@/app/actions/sprints";
import { BacklogRow } from "@/components/board/backlog-row";
import { collisionDetection, useDragSensors } from "@/components/board/dnd-setup";
import { dragAnnouncements } from "@/components/board/drag-announcements";
import { MultiSelectToolbar } from "@/components/board/multi-select-toolbar";
import { PendingMovesBar } from "@/components/board/pending-moves-bar";
import { SprintSectionHeader } from "@/components/board/sprint-section-header";
import { IssueSheet } from "@/components/issues/issue-sheet";
import { useSelectedIssue } from "@/components/issues/use-selected-issue";
import { EmptyState } from "@/components/ui/empty-state";
import { sectionOf } from "@/lib/issues/backlog-cards";
import { formatIssueKey } from "@/lib/utils";
import { BacklogEpicSidebar } from "./backlog-epic-sidebar";
import { BacklogSection } from "./backlog-section";
import { BacklogToolbar } from "./backlog-toolbar";
import type { BacklogProps, IssueView, SprintView } from "./backlog-types";
import { DeleteViewDialog, LeaveMovesDialog, SaveViewDialog } from "./backlog-view-dialogs";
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
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const sensors = useDragSensors();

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

  const { pending, shown, activeIssue, dragHandlers, moveSelected, submit } = useBacklogMoves({
    workspaceId,
    projectKey,
    items,
    setItems,
  });
  const epics = [...new Set(items.map((issue) => issue.epicTitle).filter(Boolean))];
  const filtered = shown.filter((issue) => !epic || issue.epicTitle === epic);
  // From the saved issues, so a section does not vanish while its last row is dragged out.
  const extraSprintIds = [
    ...new Set(items.map((issue) => issue.sprintId).filter((id): id is string => Boolean(id) && !sprints.some((s) => s.id === id))),
  ];
  const sections = [
    ...sprints.map((sprint) => ({ id: sprint.id, name: sprint.name, sprint })),
    ...extraSprintIds.map((id) => ({ id, name: ti("sprint"), sprint: null })),
  ];
  const sectionName = (id: string) => sections.find((section) => section.id === id)?.name ?? tn("backlog");
  const visibleIds = new Set(filtered.filter((issue) => !collapsed.includes(sectionOf(issue.sprintId))).map((issue) => issue.id));
  const hiddenChanges = [...pending.moves.keys()].filter((id) => !visibleIds.has(id)).length;
  const failedChanges = [...pending.moves.values()].filter((move) => move.error).length;
  const pendingFor = (id: string) => {
    const move = pending.moves.get(id);
    if (!move) return undefined;
    return {
      fromSection: move.from.status === move.to.status ? null : sectionName(move.from.status),
      error: move.error,
      disabled: pending.submitting,
      onUndo: () => pending.undo(id),
    };
  };
  const sectionProps = (id: string) => ({
    id,
    collapsed: collapsed.includes(id),
    onToggle: () => setCollapsed((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id])),
    pendingFor,
    dragDisabled: pending.submitting,
  });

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
  return (
    <DndContext
      id="backlog-dnd"
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={{ announcements: dragAnnouncements(td as (key: string, values: Record<string, string>) => string) }}
      {...dragHandlers}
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
          disabled={pending.submitting}
          onClear={() => setSelectedIds([])}
          onMove={() => {
            moveSelected(selectedIds, sections[0]?.id ?? null);
            setSelectedIds([]);
          }}
        />
        <div className="flex gap-4">
          <BacklogEpicSidebar epics={epics} epic={epic} onSelect={setEpicAndSync} />
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {filtered.length === 0 ? <EmptyState title={t("empty")} /> : null}
            {sections.map((section) => (
              <BacklogSection
                key={section.id}
                {...sectionProps(section.id)}
                header={
                  <SprintSectionHeader
                    name={section.name}
                    startDate={section.sprint?.startsOn ?? "—"}
                    endDate={section.sprint?.endsOn ?? "—"}
                    goal={section.sprint?.goal}
                    issueCount={filtered.filter((issue) => issue.sprintId === section.id).length}
                    points={filtered.filter((issue) => issue.sprintId === section.id).reduce((sum, issue) => sum + issue.points, 0)}
                    active={section.sprint?.state === "active"}
                    startDisabled={startingSprintId === section.id || pending.moves.size > 0}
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
              {...sectionProps("backlog")}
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
        {pending.moves.size > 0 ? (
          <PendingMovesBar
            count={pending.moves.size}
            hidden={hiddenChanges}
            failed={failedChanges}
            submitting={pending.submitting}
            onDiscard={pending.discard}
            onSubmit={() => void submit()}
          />
        ) : null}
      </div>
      <DragOverlay>
        {activeIssue ? <BacklogRow {...activeIssue} selected={selectedIds.includes(activeIssue.id)} isOverlay /> : null}
      </DragOverlay>
      <LeaveMovesDialog open={pending.leaving} count={pending.moves.size} onStay={pending.stay} onLeave={pending.confirmLeave} />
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
