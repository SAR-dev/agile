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
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { BacklogRow } from "@/components/board/backlog-row";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { MultiSelectToolbar } from "@/components/board/multi-select-toolbar";
import { SprintSectionHeader } from "@/components/board/sprint-section-header";
import { StartSprintDialog } from "@/components/board/start-sprint-dialog";
import { IssuePanel, type PanelIssue } from "@/components/issues/issue-panel";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, formatDateTime } from "@/lib/mock/api";
import type { Issue, Person, Sprint } from "@/lib/mock/types";
import { cn, formatIssueKey } from "@/lib/utils";

type Props = {
  projectKey: string;
  sprints: Sprint[];
  issues: Issue[];
  currentUser: Person;
  selectedKey: string | null;
  initialEpic: string | null;
};

function SectionDropZone({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cn("flex flex-col gap-0.5 rounded-lg p-0.5 transition-colors", isOver && "bg-accent/60")}>
      {children}
    </div>
  );
}

function panelIssue(issue: Issue, currentUser: Person): PanelIssue {
  return {
    projectKey: issue.projectKey,
    number: issue.number,
    title: issue.title,
    description: issue.description,
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    assigneeId: issue.assignee?.id,
    reporter: { id: issue.reporter.id, name: issue.reporter.name },
    sprintId: issue.sprintId,
    estimate: issue.points,
    labelIds: issue.labels,
    dueDate: issue.dueDate,
    blockedBy: issue.blocked ? 1 : 0,
    watching: false,
    watchers: [{ id: currentUser.id, name: currentUser.name }],
    createdAt: formatDate(issue.createdAt),
    updatedAt: formatDateTime(issue.updatedAt),
  };
}

/** Backlog sections with epic filtering, multi-select, dnd-kit moves and the issue panel. */
export function BacklogContent({ projectKey, sprints, issues, currentUser, selectedKey, initialEpic }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [items, setItems] = useState<Issue[]>(issues);
  const [epic, setEpic] = useState(initialEpic ?? "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(selectedKey);
  const [startingFor, setStartingFor] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const epics = [...new Set(items.map((issue) => issue.epic).filter((value): value is string => Boolean(value)))];
  const filtered = items.filter((issue) => !epic || issue.epic === epic);
  const active = sprints.find((sprint) => sprint.state === "active");
  const future = sprints.filter((sprint) => sprint.state === "future");
  const selectedIssue = items.find((issue) => formatIssueKey(issue.projectKey, issue.number) === selected) ?? null;

  const toggleSelected = (id: string, checked: boolean) =>
    setSelectedIds((prev) => (checked ? [...prev, id] : prev.filter((item) => item !== id)));
  const openIssue = (issue: Issue) => {
    const key = formatIssueKey(issue.projectKey, issue.number);
    setSelected(key);
    router.replace(`${pathname}?selected=${key}`, { scroll: false });
  };
  const closeIssue = () => {
    setSelected(null);
    router.replace(pathname, { scroll: false });
  };

  const createIssue = (title: string, sprintId?: string) => {
    const number = Math.max(0, ...items.map((issue) => issue.number)) + 1;
    const stamp = sprints[0]?.startsOn ?? "2026-12-06";
    const issue: Issue = {
      id: `local-${number}`,
      workspaceId: "",
      projectKey,
      number,
      title,
      type: "task",
      status: "todo",
      priority: "medium",
      reporter: currentUser,
      points: 2,
      labels: [],
      description: "",
      sprintId,
      createdAt: stamp,
      updatedAt: stamp,
      childDone: 0,
      childTotal: 0,
      comments: [],
    };
    setItems((prev) => [...prev, issue]);
    toast.success(`${formatIssueKey(projectKey, number)} created`);
  };

  const endDrag = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    const dragged = String(active.id);
    const target = String(over.id);
    const isSection = target === "backlog" || sprints.some((sprint) => sprint.id === target);
    if (isSection) {
      setItems((prev) =>
        prev.map((issue) => (issue.id === dragged ? { ...issue, sprintId: target === "backlog" ? undefined : target } : issue)),
      );
      toast.success("Issue moved", { description: target === "backlog" ? "Moved to backlog" : "Moved into sprint" });
      return;
    }
    setItems((prev) => {
      const from = prev.findIndex((issue) => issue.id === dragged);
      const to = prev.findIndex((issue) => issue.id === target);
      if (from < 0 || to < 0 || from === to) return prev;
      const next = [...prev];
      const moved = next.splice(from, 1)[0];
      if (!moved) return prev;
      next.splice(to, 0, moved);
      return next;
    });
  };

  const renderRows = (sectionIssues: Issue[]) => (
    <SortableContext items={sectionIssues.map((issue) => issue.id)} strategy={verticalListSortingStrategy}>
      {sectionIssues.map((issue) => (
        <BacklogRow
          key={issue.id}
          id={issue.id}
          projectKey={issue.projectKey}
          number={issue.number}
          title={issue.title}
          type={issue.type}
          priority={issue.priority}
          status={issue.status}
          points={issue.points}
          assignee={issue.assignee}
          selected={selectedIds.includes(issue.id)}
          onSelectChange={(checked) => toggleSelected(issue.id, checked)}
          onOpen={() => openIssue(issue)}
        />
      ))}
    </SortableContext>
  );

  const renderSection = (id: string, header: ReactNode, sectionIssues: Issue[]) => (
    <section key={id} className="flex flex-col gap-1">
      {header}
      <SectionDropZone id={id}>
        {renderRows(sectionIssues)}
        {sectionIssues.length === 0 ? (
          <div className="flex h-8 items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground">
            Drop issues here
          </div>
        ) : null}
      </SectionDropZone>
      <InlineCreateRow projectKey={projectKey} onCreate={(title) => createIssue(title, id === "backlog" ? undefined : id)} />
    </section>
  );

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={endDrag} onDragCancel={() => undefined}>
      <div className="flex flex-col gap-3">
        <MultiSelectToolbar
          count={selectedIds.length}
          onClear={() => setSelectedIds([])}
          onMove={() => toast.success(`${selectedIds.length} issues moved`)}
          onAssign={() => toast.success("Assignee updated")}
          onDelete={() => toast.success(`${selectedIds.length} issues deleted`)}
        />
        <div className="flex gap-4">
          <aside className="hidden w-44 shrink-0 flex-col gap-0.5 border-r border-border pr-3 md:flex">
            <span className="pb-1 text-[11px] font-semibold uppercase text-muted-foreground">Epics</span>
            <button
              type="button"
              onClick={() => setEpic("")}
              className={cn("h-7 rounded-md px-2 text-left text-sm hover:bg-accent", !epic && "bg-primary-subtle text-primary-strong")}
            >
              All epics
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
            {filtered.length === 0 ? <EmptyState title="Backlog is empty. Add an issue to start planning." /> : null}
            {active
              ? renderSection(
                  active.id,
                  <SprintSectionHeader
                    name={active.name}
                    startDate={formatDate(active.startsOn)}
                    endDate={formatDate(active.endsOn)}
                    goal={active.goal}
                    issueCount={active.issueCount}
                    points={active.pointsCommitted}
                    active
                  />,
                  filtered.filter((issue) => issue.sprintId === active.id),
                )
              : null}
            {future.map((sprint) =>
              renderSection(
                sprint.id,
                <SprintSectionHeader
                  name={sprint.name}
                  startDate={formatDate(sprint.startsOn)}
                  endDate={formatDate(sprint.endsOn)}
                  goal={sprint.goal}
                  issueCount={sprint.issueCount}
                  points={sprint.pointsCommitted}
                  onStartSprint={() => setStartingFor(sprint.id)}
                />,
                filtered.filter((issue) => issue.sprintId === sprint.id),
              ),
            )}
            {renderSection(
              "backlog",
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <span className="font-semibold">Backlog</span>
                <span className="text-xs text-muted-foreground">
                  {filtered.filter((issue) => !issue.sprintId).length} issues ·{" "}
                  {filtered.filter((issue) => !issue.sprintId).reduce((sum, issue) => sum + issue.points, 0)} pts
                </span>
              </div>,
              filtered.filter((issue) => !issue.sprintId),
            )}
          </div>
        </div>
      </div>
      {startingFor ? (
        <StartSprintDialog
          open
          trigger={<button type="button" className="sr-only" aria-label="Start sprint" />}
          onOpenChange={(open) => {
            if (!open) setStartingFor(null);
          }}
          defaultName={sprints.find((sprint) => sprint.id === startingFor)?.name}
          onStart={({ name }) => {
            toast.success(`${name} started`);
            setStartingFor(null);
          }}
        />
      ) : null}
      {selectedIssue ? (
        <IssuePanel
          issue={panelIssue(selectedIssue, currentUser)}
          open
          onOpenChange={(open) => {
            if (!open) closeIssue();
          }}
        />
      ) : null}
    </DndContext>
  );
}
