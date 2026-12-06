"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { FilterBar, type FilterChip, type SavedFilter } from "@/components/issues/filter-bar";
import { IssuePanel, type PanelIssue } from "@/components/issues/issue-panel";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatDateTime } from "@/lib/mock/api";
import type { Issue, Person, Sprint } from "@/lib/mock/types";
import { formatIssueKey } from "@/lib/utils";

type Props = {
  projectKey: string;
  issues: Issue[];
  sprints: Sprint[];
  labels: { id: string; name: string }[];
  currentUser: Person;
  selectedKey: string | null;
};

const COLUMNS = ["Key", "Title", "Type", "Status", "Priority", "Assignee", "Sprint", "Points", "Labels", "Updated"];
const SAVED: SavedFilter[] = [
  { id: "mine", label: "My open issues" },
  { id: "blocked", label: "Blocked issues" },
  { id: "bugs", label: "Bugs" },
];
const PRIORITY_ORDER: Record<Priority, number> = { highest: 0, high: 1, medium: 2, low: 3 };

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

/** Filterable, sortable issue table; row clicks keep the selected key in the URL. */
export function IssuesContent({ projectKey, issues, sprints, labels, currentUser, selectedKey }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [items, setItems] = useState<Issue[]>(issues);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string[]>([]);
  const [sort, setSort] = useState("Updated");
  const [groupBy, setGroupBy] = useState("None");
  const [hidden, setHidden] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(selectedKey);
  const [createOpen, setCreateOpen] = useState(false);

  const chips: FilterChip[] = [
    { id: "open", label: "Open", active: active.includes("open") },
    { id: "mine", label: "Only my issues", active: active.includes("mine") },
    { id: "blocked", label: "Blocked", active: active.includes("blocked") },
    { id: "high", label: "High priority", active: active.includes("high") },
    { id: "bug", label: "Bugs", active: active.includes("bug") },
  ];
  const visible = items.filter((issue) => {
    const text = query.trim().toLowerCase();
    if (
      text &&
      !`${formatIssueKey(issue.projectKey, issue.number)} ${issue.title} ${issue.labels.join(" ")}`.toLowerCase().includes(text)
    ) {
      return false;
    }
    if (active.includes("open") && issue.status === "done") return false;
    if (active.includes("mine") && issue.assignee?.id !== currentUser.id) return false;
    if (active.includes("blocked") && !issue.blocked) return false;
    if (active.includes("high") && !["high", "highest"].includes(issue.priority)) return false;
    if (active.includes("bug") && issue.type !== "bug") return false;
    return true;
  });
  const sorted = [...visible].sort((a, b) => {
    if (sort === "Created") return b.createdAt.localeCompare(a.createdAt);
    if (sort === "Priority") return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (sort === "Due date") return (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
    return b.updatedAt.localeCompare(a.updatedAt);
  });
  const groupLabel = (issue: Issue) => {
    if (groupBy === "Status") return issue.status.replace("_", " ");
    if (groupBy === "Assignee") return issue.assignee?.name ?? "Unassigned";
    if (groupBy === "Epic") return issue.epic ?? "No epic";
    return "All issues";
  };
  const groups: { label: string; issues: Issue[] }[] = [];
  const byLabel = new Map<string, Issue[]>();
  for (const issue of sorted) {
    const label = groupLabel(issue);
    const bucket = byLabel.get(label) ?? [];
    bucket.push(issue);
    byLabel.set(label, bucket);
  }
  for (const [label, groupIssues] of byLabel) groups.push({ label, issues: groupIssues });

  const openIssue = (issue: Issue) => {
    const key = formatIssueKey(issue.projectKey, issue.number);
    setSelected(key);
    router.replace(`${pathname}?selected=${key}`, { scroll: false });
  };
  const closeIssue = () => {
    setSelected(null);
    router.replace(pathname, { scroll: false });
  };
  const show = (column: string) => !hidden.includes(column);
  const colSpan = COLUMNS.filter(show).length;
  const selectedIssue = items.find((issue) => formatIssueKey(issue.projectKey, issue.number) === selected) ?? null;

  const createIssue = (title: string, type: Issue["type"] = "task", priority: Priority = "medium", description = "") => {
    const number = Math.max(0, ...items.map((issue) => issue.number)) + 1;
    const stamp = sprints[0]?.startsOn ?? "2026-12-06";
    const issue: Issue = {
      id: `local-${number}`,
      workspaceId: "",
      projectKey,
      number,
      title,
      type,
      status: "todo",
      priority,
      reporter: currentUser,
      points: 2,
      labels: [],
      description,
      createdAt: stamp,
      updatedAt: stamp,
      childDone: 0,
      childTotal: 0,
      comments: [],
    };
    setItems((prev) => [...prev, issue]);
    toast.success(`${formatIssueKey(projectKey, number)} created`);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Button type="button" onClick={() => setCreateOpen(true)}>
          Create issue
        </Button>
        <span className="text-xs text-muted-foreground">Select a row to open the issue panel.</span>
      </div>
      <FilterBar
        query={query}
        onQueryChange={setQuery}
        filters={chips}
        onToggleFilter={(id) => setActive((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))}
        sort={sort}
        onSortChange={setSort}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
        columns={COLUMNS}
        hiddenColumns={hidden}
        onToggleColumn={(column) =>
          setHidden((prev) => (prev.includes(column) ? prev.filter((item) => item !== column) : [...prev, column]))
        }
        savedFilters={SAVED}
        onApplySaved={(id) => setActive(id === "mine" ? ["mine", "open"] : [id])}
      />
      {sorted.length === 0 ? (
        <EmptyState
          title="No issues match these filters"
          action={
            <Button
              onClick={() => {
                setQuery("");
                setActive([]);
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {show("Key") ? <TableHead>Key</TableHead> : null}
              {show("Title") ? <TableHead>Summary</TableHead> : null}
              {show("Type") ? <TableHead>Type</TableHead> : null}
              {show("Status") ? <TableHead>Status</TableHead> : null}
              {show("Priority") ? <TableHead>Priority</TableHead> : null}
              {show("Assignee") ? <TableHead>Assignee</TableHead> : null}
              {show("Sprint") ? <TableHead>Sprint</TableHead> : null}
              {show("Points") ? <TableHead>Points</TableHead> : null}
              {show("Labels") ? <TableHead>Labels</TableHead> : null}
              {show("Updated") ? <TableHead>Updated</TableHead> : null}
            </TableRow>
          </TableHeader>
          {groups.map((group) => (
            <TableBody key={group.label}>
              {groupBy !== "None" ? (
                <TableRow className="bg-muted/60">
                  <TableCell colSpan={colSpan} className="font-semibold capitalize text-foreground">
                    {group.label}
                  </TableCell>
                </TableRow>
              ) : null}
              {group.issues.map((issue) => (
                <TableRow key={issue.id} onClick={() => openIssue(issue)} className="cursor-pointer">
                  {show("Key") ? (
                    <TableCell>
                      <button type="button" onClick={() => openIssue(issue)} className="text-left hover:text-primary">
                        <IssueKey projectKey={issue.projectKey} number={issue.number} />
                      </button>
                    </TableCell>
                  ) : null}
                  {show("Title") ? (
                    <TableCell className="max-w-72">
                      <span className="block truncate">{issue.title}</span>
                    </TableCell>
                  ) : null}
                  {show("Type") ? (
                    <TableCell>
                      <TypeDot type={issue.type} />
                    </TableCell>
                  ) : null}
                  {show("Status") ? (
                    <TableCell>
                      <StatusLozenge status={issue.status} />
                    </TableCell>
                  ) : null}
                  {show("Priority") ? (
                    <TableCell>
                      <PriorityIcon priority={issue.priority} />
                    </TableCell>
                  ) : null}
                  {show("Assignee") ? (
                    <TableCell>
                      {issue.assignee ? (
                        <span className="flex items-center gap-1.5">
                          <UserAvatar id={issue.assignee.id} name={issue.assignee.name} className="size-5" />
                          <span className="truncate">{issue.assignee.name}</span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  ) : null}
                  {show("Sprint") ? (
                    <TableCell className="text-xs text-muted-foreground">
                      {sprints.find((sprint) => sprint.id === issue.sprintId)?.name ?? "—"}
                    </TableCell>
                  ) : null}
                  {show("Points") ? <TableCell className="font-mono text-xs">{issue.points}</TableCell> : null}
                  {show("Labels") ? (
                    <TableCell>
                      <span
                        className="flex gap-1"
                        title={issue.labels.map((label) => labels.find((item) => item.id === label)?.name ?? label).join(", ")}
                      >
                        {issue.labels.slice(0, 1).map((label) => (
                          <Lozenge key={label}>{labels.find((item) => item.id === label)?.name ?? label}</Lozenge>
                        ))}
                        {issue.labels.length > 1 ? <Lozenge>+{issue.labels.length - 1}</Lozenge> : null}
                      </span>
                    </TableCell>
                  ) : null}
                  {show("Updated") ? <TableCell className="text-xs text-muted-foreground">{formatDate(issue.updatedAt)}</TableCell> : null}
                </TableRow>
              ))}
            </TableBody>
          ))}
        </Table>
      )}
      <InlineCreateRow projectKey={projectKey} onCreate={(title) => createIssue(title)} />
      <CreateIssueDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreate={(draft) => createIssue(draft.title, draft.type, draft.priority, draft.description)}
      />
      {selectedIssue ? (
        <IssuePanel issue={panelIssue(selectedIssue, currentUser)} open onOpenChange={(open) => (open ? undefined : closeIssue())} />
      ) : null}
    </div>
  );
}
