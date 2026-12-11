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
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { updateIssueAction } from "@/app/actions/issues";
import { BacklogRow } from "@/components/board/backlog-row";
import { MultiSelectToolbar } from "@/components/board/multi-select-toolbar";
import { SprintSectionHeader } from "@/components/board/sprint-section-header";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { IssueSheet } from "@/components/issues/issue-sheet";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { Priority } from "@/components/ui/issue-meta";
import type { StatusCategory } from "@/components/ui/lozenge";
import { ResultCount } from "@/components/ui/result-count";
import type { IssueDetail } from "@/lib/issues/types";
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

type Props = {
  workspaceId: string;
  projectKey: string;
  sprints: SprintView[];
  issues: IssueView[];
  /** Server totals per section id ("backlog" or sprint id) for honest counts (A2a). */
  sectionTotals?: Record<string, number>;
  selectedDetail: IssueDetail | null;
  initialEpic: string | null;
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
export function BacklogContent({ workspaceId, projectKey, sprints, issues, sectionTotals, selectedDetail, initialEpic }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("backlog");
  const ti = useTranslations("issues");
  const tn = useTranslations("nav");
  const [items, setItems] = useState<IssueView[]>(issues);
  const [epic, setEpic] = useState(initialEpic ?? "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => setItems(issues), [issues]);

  const epics = [...new Set(items.map((issue) => issue.epicTitle).filter(Boolean))];
  const filtered = items.filter((issue) => !epic || issue.epicTitle === epic);
  const extraSprintIds = [
    ...new Set(items.map((issue) => issue.sprintId).filter((id): id is string => Boolean(id) && !sprints.some((s) => s.id === id))),
  ];
  const sections = [
    ...sprints.map((sprint) => ({ id: sprint.id, name: sprint.name, sprint })),
    ...extraSprintIds.map((id) => ({ id, name: ti("sprint"), sprint: null })),
  ];

  const buildUrl = (key: string | null) => {
    const params = new URLSearchParams();
    if (key) params.set("selected", key);
    if (epic) params.set("epic", epic);
    const search = params.toString();
    return search ? `${pathname}?${search}` : pathname;
  };
  const openIssue = (issue: IssueView) => router.replace(buildUrl(formatIssueKey(issue.projectKey, issue.number)), { scroll: false });
  const closeIssue = () => router.replace(buildUrl(null), { scroll: false });

  const persistSprint = async (issue: IssueView, sprintId: string | null, previous: IssueView[], rank?: string | null) => {
    const key = formatIssueKey(projectKey, issue.number);
    const result = await updateIssueAction({ workspaceId, key, sprintId, ...(rank ? { rank } : {}) });
    if (!result.ok) {
      setItems(previous);
      toast.error(result.error.message);
      return;
    }
    toast.success(sprintId ? t("movedIntoSprint") : t("movedToBacklog"));
  };

  const endDrag = ({ active, over }: DragEndEvent) => {
    if (!over) return;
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

  const moveSelected = (targetSprintId: string | null) => {
    const chosen = items.filter((issue) => selectedIds.includes(issue.id));
    if (chosen.length === 0) return;
    const previous = items;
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
    setSelectedIds([]);
    for (const issue of chosen) void persistSprint(issue, targetSprintId, previous, ranks.get(issue.id));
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
          onOpen={() => openIssue(issue)}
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
    <DndContext id="backlog-dnd" sensors={sensors} collisionDetection={closestCorners} onDragEnd={endDrag} onDragCancel={() => undefined}>
      <div className="flex flex-col gap-3">
        <MultiSelectToolbar
          count={selectedIds.length}
          onClear={() => setSelectedIds([])}
          onMove={() => moveSelected(sections[0]?.id ?? null)}
        />
        <div className="flex gap-4">
          <aside className="hidden w-44 shrink-0 flex-col gap-0.5 border-r border-border pr-3 md:flex">
            <span className="pb-1 text-[11px] font-semibold uppercase text-muted-foreground">{tn("epics")}</span>
            <button
              type="button"
              onClick={() => setEpic("")}
              className={cn("h-7 rounded-md px-2 text-left text-sm hover:bg-accent", !epic && "bg-primary-subtle text-primary-strong")}
            >
              {t("allEpics")}
            </button>
            {epics.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setEpic(name)}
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
      {selectedDetail ? (
        <IssueSheet
          workspaceId={workspaceId}
          issueKey={formatIssueKey(selectedDetail.projectKey, selectedDetail.number)}
          open
          onOpenChange={(next) => {
            if (!next) closeIssue();
          }}
        />
      ) : null}
    </DndContext>
  );
}
