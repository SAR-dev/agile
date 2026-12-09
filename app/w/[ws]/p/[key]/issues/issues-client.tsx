"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { createIssueAction } from "@/app/actions/issues";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import { BulkSelectionBar } from "@/components/issues/bulk-selection-bar";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { FilterBar, type FilterChip, type SavedFilter } from "@/components/issues/filter-bar";
import { IssueSheet } from "@/components/issues/issue-sheet";
import type { IssuePerson, LabelOption, ParentOption, SprintOption } from "@/components/issues/pickers";
import { toIssueType, toPriority, toStatus } from "@/components/issues/pickers";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { IssueDetail, IssueSummary } from "@/lib/issues/service";
import { formatIssueKey } from "@/lib/utils";

export type IssueRow = {
  id: string;
  key: string;
  projectKey: string;
  number: number;
  title: string;
  type: IssueSummary["type"];
  status: IssueSummary["status"];
  priority: IssueSummary["priority"];
  assignee: { id: string; name: string } | null;
  reporter: { id: string; name: string };
  points: number | null;
  labels: { id: string; name: string }[];
  epicTitle: string | null;
  sprintName: string | null;
  updatedAt: string;
  childDone: number;
  childTotal: number;
  blocked: boolean;
};

type Props = {
  workspaceId: string;
  projectKey: string;
  rows: IssueRow[];
  selectedDetail: IssueDetail | null;
  people: IssuePerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
};

const COLUMNS = ["Key", "Title", "Type", "Status", "Priority", "Assignee", "Sprint", "Points", "Labels", "Updated"];
const SAVED: SavedFilter[] = [
  { id: "mine", label: "My open issues" },
  { id: "blocked", label: "Blocked issues" },
  { id: "bugs", label: "Bugs" },
];
const PRIORITY_ORDER: Record<string, number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 };

/** Filterable, sortable issue table backed by the real issue list. */
export function IssuesContent({ workspaceId, projectKey, rows, selectedDetail, people, sprints, labels }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string[]>([]);
  const [sort, setSort] = useState("Updated");
  const [groupBy, setGroupBy] = useState("None");
  const [hidden, setHidden] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const currentUserId = people[0]?.id ?? "";

  const chips: FilterChip[] = [
    { id: "open", label: "Open", active: active.includes("open") },
    { id: "mine", label: "Only my issues", active: active.includes("mine") },
    { id: "blocked", label: "Blocked", active: active.includes("blocked") },
    { id: "high", label: "High priority", active: active.includes("high") },
    { id: "bug", label: "Bugs", active: active.includes("bug") },
  ];
  const visible = rows.filter((issue) => {
    const text = query.trim().toLowerCase();
    if (text && !`${issue.key} ${issue.title} ${issue.labels.map((label) => label.name).join(" ")}`.toLowerCase().includes(text))
      return false;
    if (active.includes("open") && issue.status === "done") return false;
    if (active.includes("mine") && issue.assignee?.id !== currentUserId) return false;
    if (active.includes("blocked") && !issue.blocked) return false;
    if (active.includes("high") && !["high", "highest"].includes(issue.priority)) return false;
    if (active.includes("bug") && issue.type !== "bug") return false;
    return true;
  });
  const sorted = [...visible].sort((a, b) => {
    if (sort === "Priority") return (PRIORITY_ORDER[a.priority] ?? 2) - (PRIORITY_ORDER[b.priority] ?? 2);
    return b.number - a.number;
  });
  const groupLabel = (issue: IssueRow) => {
    if (groupBy === "Status") return issue.status.replace("_", " ");
    if (groupBy === "Assignee") return issue.assignee?.name ?? "Unassigned";
    if (groupBy === "Epic") return issue.epicTitle ?? "No epic";
    return "All issues";
  };
  const groups: { label: string; issues: IssueRow[] }[] = [];
  const byLabel = new Map<string, IssueRow[]>();
  for (const issue of sorted) {
    const label = groupLabel(issue);
    const bucket = byLabel.get(label) ?? [];
    bucket.push(issue);
    byLabel.set(label, bucket);
  }
  for (const [label, groupIssues] of byLabel) groups.push({ label, issues: groupIssues });

  const openIssue = (issue: IssueRow) => {
    const key = formatIssueKey(issue.projectKey, issue.number);
    router.replace(`${pathname}?selected=${key}`, { scroll: false });
  };
  const closeIssue = () => router.replace(pathname, { scroll: false });
  const show = (column: string) => !hidden.includes(column);
  const colSpan = COLUMNS.filter(show).length;
  const inlineCreate = async (title: string) => {
    const result = await createIssueAction({ workspaceId, projectKey, title });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success("Issue created");
    router.refresh();
  };
  const parents: ParentOption[] = rows
    .filter((issue) => issue.type === "epic")
    .map((issue) => ({ id: issue.id, projectKey: issue.projectKey, number: issue.number, title: issue.title }));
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
        onApplyFilterState={({ chips, query: savedQuery }) => {
          setActive(chips);
          setQuery(savedQuery);
        }}
        storageKey={`agile:saved-filters:${projectKey}`}
      />
      <BulkSelectionBar
        workspaceId={workspaceId}
        projectKey={projectKey}
        selected={sorted.filter((issue) => selected.includes(issue.id))}
        people={people}
        onClear={() => setSelected([])}
      />
      {sorted.length === 0 ? (
        <EmptyState
          title="No issues match these filters"
          action={
            <Button
              type="button"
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
              <TableHead className="w-8">
                <Checkbox
                  aria-label="Select all issues"
                  checked={sorted.length > 0 && selected.length === sorted.length}
                  onCheckedChange={(value) => setSelected(value === true ? sorted.map((issue) => issue.id) : [])}
                />
              </TableHead>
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
                <TableRow
                  key={issue.id}
                  onClick={() => openIssue(issue)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") openIssue(issue);
                  }}
                  tabIndex={0}
                  aria-label={`Open ${issue.key}: ${issue.title}`}
                  className="cursor-pointer"
                >
                  <TableCell onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select ${issue.key}`}
                      checked={selected.includes(issue.id)}
                      onCheckedChange={(value) =>
                        setSelected((current) => (value === true ? [...current, issue.id] : current.filter((id) => id !== issue.id)))
                      }
                    />
                  </TableCell>
                  {show("Key") ? (
                    <TableCell>
                      <button type="button" onClick={() => openIssue(issue)} className="text-left hover:text-primary">
                        <IssueKey projectKey={issue.projectKey} number={issue.number} />
                      </button>
                    </TableCell>
                  ) : null}
                  {show("Title") ? (
                    <TableCell className="max-w-72">
                      <span className="flex max-w-full items-center gap-1.5">
                        <span className="min-w-0 truncate">{issue.title}</span>
                        <BlockedBadge count={issue.blocked ? 1 : 0} />
                      </span>
                    </TableCell>
                  ) : null}
                  {show("Type") ? (
                    <TableCell>
                      <TypeDot type={toIssueType(issue.type)} />
                    </TableCell>
                  ) : null}
                  {show("Status") ? (
                    <TableCell>
                      <StatusLozenge status={toStatus(issue.status)} />
                    </TableCell>
                  ) : null}
                  {show("Priority") ? (
                    <TableCell>
                      <PriorityIcon priority={toPriority(issue.priority)} />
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
                  {show("Sprint") ? <TableCell className="text-xs text-muted-foreground">{issue.sprintName ?? "—"}</TableCell> : null}
                  {show("Points") ? <TableCell className="font-mono text-xs">{issue.points ?? "—"}</TableCell> : null}
                  {show("Labels") ? (
                    <TableCell>
                      <span className="flex gap-1" title={issue.labels.map((label) => label.name).join(", ")}>
                        {issue.labels.slice(0, 1).map((label) => (
                          <Lozenge key={label.id}>{label.name}</Lozenge>
                        ))}
                        {issue.labels.length > 1 ? <Lozenge>+{issue.labels.length - 1}</Lozenge> : null}
                      </span>
                    </TableCell>
                  ) : null}
                  {show("Updated") ? <TableCell className="text-xs text-muted-foreground">{issue.updatedAt}</TableCell> : null}
                </TableRow>
              ))}
            </TableBody>
          ))}
        </Table>
      )}
      <InlineCreateRow projectKey={projectKey} onCreate={(title) => void inlineCreate(title)} />
      <CreateIssueDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        workspaceId={workspaceId}
        projectKey={projectKey}
        people={people}
        sprints={sprints}
        labels={labels}
        parents={parents}
      />
      {selectedDetail ? (
        <IssueSheet
          workspaceId={workspaceId}
          issueKey={formatIssueKey(selectedDetail.projectKey, selectedDetail.number)}
          open
          onOpenChange={(open) => {
            if (!open) closeIssue();
          }}
        />
      ) : null}
    </div>
  );
}
