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
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { BoardColumn } from "@/components/board/board-column";
import { SortableBoardCard } from "@/components/board/sortable-board-card";
import { StartSprintDialog } from "@/components/board/start-sprint-dialog";
import { SwimlaneHeader } from "@/components/board/swimlane-header";
import type { NewIssueDraft } from "@/components/issues/create-issue-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { StatusKey } from "@/components/ui/lozenge";
import type { Issue, Person, Sprint } from "@/lib/mock/types";
import { formatIssueKey } from "@/lib/utils";
import { BoardOverlays } from "./board-overlays-client";
import { type BoardFilters, BoardToolbar } from "./board-toolbar-client";

type Props = {
  ws: string;
  projectKey: string;
  sprint: Sprint | null;
  issues: Issue[];
  people: Person[];
  labels: { id: string; name: string }[];
  currentUser: Person;
  selectedKey: string | null;
  initialEpic: string | null;
};

const COLUMNS: { status: StatusKey; name: string }[] = [
  { status: "todo", name: "To do" },
  { status: "in_progress", name: "In progress" },
  { status: "done", name: "Done" },
];

const DEFAULT_FILTERS: BoardFilters = {
  query: "",
  assigneeId: "",
  label: "",
  type: "",
  epic: "",
  mine: false,
  blocked: false,
  groupBy: "none",
};

/** Client shell for the board: filters, dnd-kit columns, quick create and the issue panel. */
export function BoardContent({ ws, projectKey, sprint, issues, people, labels, currentUser, selectedKey, initialEpic }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [items, setItems] = useState<Issue[]>(issues);
  const [filters, setFilters] = useState<BoardFilters>({ ...DEFAULT_FILTERS, epic: initialEpic ?? "" });
  const [selected, setSelected] = useState<string | null>(selectedKey);
  const [watching, setWatching] = useState(false);
  const [createStatus, setCreateStatus] = useState<StatusKey | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const sprintIssues = sprint ? items.filter((issue) => issue.sprintId === sprint.id) : [];
  const epics = [...new Set(sprintIssues.map((issue) => issue.epic).filter((epic): epic is string => Boolean(epic)))];
  const visible = sprintIssues.filter((issue) => {
    const query = filters.query.trim().toLowerCase();
    if (query && !`${formatIssueKey(issue.projectKey, issue.number)} ${issue.title}`.toLowerCase().includes(query)) return false;
    if (filters.assigneeId && issue.assignee?.id !== filters.assigneeId) return false;
    if (filters.label && !issue.labels.includes(filters.label)) return false;
    if (filters.type && issue.type !== filters.type) return false;
    if (filters.epic && issue.epic !== filters.epic) return false;
    if (filters.mine && issue.assignee?.id !== currentUser.id) return false;
    if (filters.blocked && !issue.blocked) return false;
    return true;
  });
  const selectedIssue = items.find((issue) => formatIssueKey(issue.projectKey, issue.number) === selected) ?? null;
  const activeIssue = items.find((issue) => issue.id === activeId) ?? null;

  const openIssue = (issue: Issue) => {
    const key = formatIssueKey(issue.projectKey, issue.number);
    setSelected(key);
    router.replace(`${pathname}?selected=${key}`, { scroll: false });
  };
  const closeIssue = () => {
    setSelected(null);
    router.replace(pathname, { scroll: false });
  };

  const endDrag = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over) return;
    const dragged = String(active.id);
    const target = String(over.id);
    if (COLUMNS.some((column) => column.status === target)) {
      setItems((prev) => prev.map((issue) => (issue.id === dragged ? { ...issue, status: target as StatusKey } : issue)));
      toast.success("Issue moved", { description: `Status changed to ${target.replace("_", " ")}` });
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

  const renderColumn = ({ status, name }: { status: StatusKey; name: string }) => {
    const list = visible.filter((issue) => issue.status === status);
    const groups: { label: string; items: Issue[] }[] = [];
    if (filters.groupBy === "none") {
      groups.push({ label: "", items: list });
    } else {
      const byKey = new Map<string, Issue[]>();
      for (const issue of list) {
        const key = filters.groupBy === "assignee" ? (issue.assignee?.name ?? "Unassigned") : (issue.epic ?? "No epic");
        const bucket = byKey.get(key) ?? [];
        bucket.push(issue);
        byKey.set(key, bucket);
      }
      for (const [label, groupItems] of byKey) groups.push({ label, items: groupItems });
    }

    return (
      <BoardColumn
        key={status}
        id={status}
        name={name}
        status={status}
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
                      priority={issue.priority}
                      points={issue.points}
                      epic={issue.epic}
                      assignee={issue.assignee}
                      blocked={issue.blocked}
                      selected={selected === formatIssueKey(issue.projectKey, issue.number)}
                      onSelect={() => openIssue(issue)}
                    />
                  ))}
            </div>
          ))}
        </SortableContext>
        {list.length === 0 ? (
          <div className="flex h-16 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
            Drop issues here
          </div>
        ) : null}
      </BoardColumn>
    );
  };

  const createIssue = (draft: NewIssueDraft) => {
    if (!sprint) return;
    const number = Math.max(0, ...items.map((issue) => issue.number)) + 1;
    const issue: Issue = {
      id: `local-${number}`,
      workspaceId: "",
      projectKey,
      number,
      title: draft.title,
      type: draft.type,
      status: createStatus ?? "todo",
      priority: draft.priority,
      reporter: currentUser,
      points: 2,
      labels: [],
      description: draft.description,
      sprintId: sprint.id,
      createdAt: sprint.startsOn,
      updatedAt: sprint.startsOn,
      childDone: 0,
      childTotal: 0,
      comments: [],
    };
    setItems((prev) => [...prev, issue]);
    setCreateStatus(null);
    toast.success(`${formatIssueKey(projectKey, number)} created`);
  };

  if (!sprint) {
    return (
      <EmptyState
        title="No active sprint. Start one or plan issues in the backlog first."
        action={
          <div className="flex gap-2">
            <Button asChild variant="secondary">
              <Link href={`/w/${ws}/p/${projectKey}/backlog`}>Go to backlog</Link>
            </Button>
            <StartSprintDialog trigger={<Button>Start sprint</Button>} onStart={({ name }) => toast.success(`${name} started`)} />
          </div>
        }
      />
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={endDrag}
    >
      <div className="flex flex-col gap-3">
        <BoardToolbar
          filters={filters}
          people={people}
          labels={labels}
          epics={epics}
          currentUserId={currentUser.id}
          onChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
        />
        <div className="flex gap-4 overflow-x-auto pt-1">{COLUMNS.map((column) => renderColumn(column))}</div>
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
              priority={activeIssue.priority}
              points={activeIssue.points}
              epic={activeIssue.epic}
              assignee={activeIssue.assignee}
              blocked={activeIssue.blocked}
              isOverlay
            />
          </div>
        ) : null}
      </DragOverlay>
      <BoardOverlays
        createStatus={createStatus}
        onCreate={createIssue}
        onCloseCreate={() => setCreateStatus(null)}
        selectedIssue={selectedIssue}
        watching={watching}
        currentUser={currentUser}
        onCloseIssue={closeIssue}
        onTitleChange={(title) => {
          setItems((prev) => prev.map((issue) => (issue.id === selectedIssue?.id ? { ...issue, title } : issue)));
          toast.success("Title updated");
        }}
        onFieldChange={(field, value) => {
          setItems((prev) => prev.map((issue) => (issue.id === selectedIssue?.id ? ({ ...issue, [field]: value } as Issue) : issue)));
          toast.success(`Updated ${field}`);
        }}
        onWatchToggle={setWatching}
      />
    </DndContext>
  );
}
