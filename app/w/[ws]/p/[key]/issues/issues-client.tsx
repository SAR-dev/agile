"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { createIssueAction, deleteSavedFilterAction, saveSavedFilterAction, setSavedFilterSharedAction } from "@/app/actions/issues";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import { BulkSelectionBar } from "@/components/issues/bulk-selection-bar";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { FilterBar, type FilterChip, type SavedFilter, type StoredFilter } from "@/components/issues/filter-bar";
import { IssueSheet } from "@/components/issues/issue-sheet";
import { type IssuePerson, type LabelOption, type ParentOption, type SprintOption, toPriority } from "@/components/issues/pickers/types";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { IssueDetail, IssueSummary } from "@/lib/issues/types";
import { formatIssueKey } from "@/lib/utils";

export type IssueRow = {
  id: string;
  key: string;
  projectKey: string;
  number: number;
  title: string;
  type: IssueSummary["type"];
  typeName: IssueSummary["typeName"];
  typeColor: IssueSummary["typeColor"];
  typeParentRule: IssueSummary["typeParentRule"];
  status: IssueSummary["status"];
  statusName: IssueSummary["statusName"];
  category: IssueSummary["category"];
  priority: IssueSummary["priority"];
  assignee: { id: string; name: string } | null;
  reporter: { id: string; name: string };
  points: number | null;
  labels: { id: string; name: string }[];
  epicTitle: string | null;
  sprintName: string | null;
  releaseId: string | null;
  releaseName: string | null;
  componentId: string | null;
  componentName: string | null;
  updatedAt: string;
  childDone: number;
  childTotal: number;
  blocked: boolean;
};

type Props = {
  workspaceId: string;
  projectId: string;
  projectKey: string;
  initialSavedFilters: StoredFilter[];
  statuses: { key: string; name: string; category: "todo" | "doing" | "done" }[];
  rows: IssueRow[];
  selectedDetail: IssueDetail | null;
  people: IssuePerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
  releases: { id: string; name: string }[];
  components: { id: string; name: string }[];
  /** Active server-side filter params (everything except `selected`). */
  filterParams: Record<string, string>;
  queryText: string;
  parentOptions: ParentOption[];
};

/** Maps a filter chip id to its URL param(s); the server executes the params. */
function chipParams(params: Record<string, string>, chip: string, on: boolean): Record<string, string> {
  const next = { ...params };
  const set = (key: string, value: string) => {
    if (on) next[key] = value;
    else delete next[key];
  };
  if (chip === "open") set("open", "1");
  else if (chip === "mine") {
    if (on) next.assignee = "me";
    else if (next.assignee === "me") delete next.assignee;
  } else if (chip === "blocked") set("blocked", "1");
  else if (chip === "high") set("priorities", "high,highest");
  else if (chip === "bug") {
    if (on) next.type = "bug";
    else if (next.type === "bug") delete next.type;
  } else if (chip.startsWith("release:")) {
    const id = chip.slice("release:".length);
    if (on) next.release = id;
    else if (next.release === id) delete next.release;
  } else if (chip.startsWith("component:")) {
    const id = chip.slice("component:".length);
    if (on) next.component = id;
    else if (next.component === id) delete next.component;
  }
  return next;
}

function chipsToParams(chips: string[]): Record<string, string> {
  return chips.reduce<Record<string, string>>((acc, chip) => chipParams(acc, chip, true), {});
}

function activeChipsFromParams(params: Record<string, string>): string[] {
  return [
    ...(params.open === "1" ? ["open"] : []),
    ...(params.assignee === "me" ? ["mine"] : []),
    ...(params.blocked === "1" ? ["blocked"] : []),
    ...(params.priorities?.includes("high") ? ["high"] : []),
    ...(params.type === "bug" ? ["bug"] : []),
    ...(params.release ? [`release:${params.release}`] : []),
    ...(params.component ? [`component:${params.component}`] : []),
  ];
}

const COLUMNS = ["Key", "Title", "Type", "Status", "Priority", "Assignee", "Sprint", "Release", "Component", "Points", "Labels", "Updated"];
const PRIORITY_ORDER: Record<string, number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 };

/** Filterable, sortable issue table backed by the real issue list. */
export function IssuesContent({
  workspaceId,
  projectId,
  projectKey,
  initialSavedFilters,
  statuses,
  rows,
  selectedDetail,
  people,
  sprints,
  labels,
  releases,
  components,
  filterParams,
  queryText,
  parentOptions,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("issuesPage");
  const ti = useTranslations("issues");
  const te = useTranslations("enums");
  const [query, setQuery] = useState(queryText);
  const queryTimer = useRef<number | undefined>(undefined);
  useEffect(() => setQuery(queryText), [queryText]);
  const active = activeChipsFromParams(filterParams);

  const replaceParams = (next: Record<string, string>) => {
    const qs = new URLSearchParams(next).toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const toggleChip = (chip: string) => replaceParams(chipParams(filterParams, chip, !active.includes(chip)));
  const applyChips = (chips: string[], text: string) => {
    const next = chipsToParams(chips);
    if (text.trim()) next.q = text.trim();
    replaceParams(next);
  };
  const onQueryChange = (value: string) => {
    setQuery(value);
    window.clearTimeout(queryTimer.current);
    queryTimer.current = window.setTimeout(() => {
      const next = { ...filterParams };
      if (value.trim()) next.q = value.trim();
      else delete next.q;
      replaceParams(next);
    }, 350);
  };
  const [sort, setSort] = useState("Updated");
  const [groupBy, setGroupBy] = useState("None");
  const [hidden, setHidden] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [serverSaved, setServerSaved] = useState<StoredFilter[]>(initialSavedFilters);
  // One-time migration: saved filters kept in localStorage before server-side
  // persistence are uploaded once, then the local copy is dropped.
  useEffect(() => {
    const key = `agile:saved-filters:${projectKey}`;
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return;
    }
    if (!raw) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!Array.isArray(parsed)) return;
    const valid = parsed.filter(
      (item): item is StoredFilter =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as StoredFilter).label === "string" &&
        Array.isArray((item as StoredFilter).chips) &&
        typeof (item as StoredFilter).query === "string",
    );
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Storage unavailable; the migrated copies (if any) still saved server-side below.
    }
    if (valid.length === 0) return;
    void (async () => {
      const saved: StoredFilter[] = [];
      for (const item of valid) {
        const result = await saveSavedFilterAction({
          workspaceId,
          projectId,
          name: item.label,
          query: { chips: item.chips, query: item.query },
        });
        if (result.ok) saved.push(result.data);
      }
      if (saved.length > 0) setServerSaved((prev) => [...prev.filter((p) => !saved.some((s) => s.label === p.label)), ...saved]);
    })();
  }, [projectKey, projectId, workspaceId]);

  const saveStoredFilter = (filter: StoredFilter) => {
    void saveSavedFilterAction({
      workspaceId,
      projectId,
      name: filter.label,
      query: { chips: filter.chips, query: filter.query },
      shared: filter.shared ?? false,
    }).then((result) => {
      if (result.ok) setServerSaved((prev) => [...prev.filter((p) => !(p.mine !== false && p.label === result.data.label)), result.data]);
      else toast.error(result.error.message);
    });
  };

  const toggleStoredShared = (filter: StoredFilter, shared: boolean) => {
    void setSavedFilterSharedAction({ workspaceId, id: filter.id, shared }).then((result) => {
      if (result.ok) setServerSaved((prev) => prev.map((item) => (item.id === result.data.id ? result.data : item)));
      else toast.error(result.error.message);
    });
  };

  const deleteStored = (filter: StoredFilter) => {
    void deleteSavedFilterAction({ workspaceId, id: filter.id }).then((result) => {
      if (result.ok) setServerSaved((prev) => prev.filter((item) => item.id !== filter.id));
      else toast.error(result.error.message);
    });
  };

  const columnLabels: Record<string, string> = {
    Key: t("columnKey"),
    Title: t("columnTitle"),
    Type: t("columnType"),
    Status: t("columnStatus"),
    Priority: t("columnPriority"),
    Assignee: t("columnAssignee"),
    Sprint: t("columnSprint"),
    Release: t("columnRelease"),
    Component: t("columnComponent"),
    Points: t("columnPoints"),
    Labels: t("columnLabels"),
    Updated: t("columnUpdated"),
  };
  const columnLabel = (column: string) => columnLabels[column] ?? column;
  const columnId = (label: string) => COLUMNS.find((column) => columnLabel(column) === label) ?? label;

  const savedFilters: SavedFilter[] = [
    { id: "mine", label: t("savedMine") },
    { id: "blocked", label: t("savedBlocked") },
    { id: "bugs", label: t("savedBugs") },
  ];
  const chips: FilterChip[] = [
    { id: "open", label: t("chipOpen"), active: active.includes("open") },
    { id: "mine", label: t("chipMine"), active: active.includes("mine") },
    { id: "blocked", label: t("chipBlocked"), active: active.includes("blocked") },
    { id: "high", label: t("chipHigh"), active: active.includes("high") },
    { id: "bug", label: t("chipBugs"), active: active.includes("bug") },
    ...releases.map((release) => ({
      id: `release:${release.id}`,
      label: release.name,
      active: active.includes(`release:${release.id}`),
    })),
    ...components.map((component) => ({
      id: `component:${component.id}`,
      label: component.name,
      active: active.includes(`component:${component.id}`),
    })),
  ];
  // Filtering already happened server-side from the URL params; sorting and
  // grouping stay client-side over the returned window.
  const sorted = [...rows].sort((a, b) => {
    if (sort === "Priority") return (PRIORITY_ORDER[a.priority] ?? 2) - (PRIORITY_ORDER[b.priority] ?? 2);
    return b.number - a.number;
  });
  const groupLabel = (issue: IssueRow) => {
    if (groupBy === "Status") return te(`issueStatus.${issue.status}`);
    if (groupBy === "Assignee") return issue.assignee?.name ?? ti("unassigned");
    if (groupBy === "Epic") return issue.epicTitle ?? t("noEpic");
    if (groupBy === "Release") return issue.releaseName ?? t("noRelease");
    if (groupBy === "Component") return issue.componentName ?? t("noComponent");
    return t("allIssues");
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
    const params = new URLSearchParams({ ...filterParams, selected: key });
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };
  const closeIssue = () => replaceParams(filterParams);
  const show = (column: string) => !hidden.includes(column);
  const colSpan = COLUMNS.filter(show).length;
  const inlineCreate = async (title: string) => {
    const result = await createIssueAction({ workspaceId, projectKey, title });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("issueCreated"));
    router.refresh();
  };
  const parents: ParentOption[] = parentOptions;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Button type="button" onClick={() => setCreateOpen(true)}>
          {ti("createIssue")}
        </Button>
        <span className="text-xs text-muted-foreground">{t("selectRowHint")}</span>
      </div>
      <FilterBar
        query={query}
        onQueryChange={onQueryChange}
        filters={chips}
        onToggleFilter={toggleChip}
        sort={sort}
        onSortChange={setSort}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
        columns={COLUMNS.map(columnLabel)}
        hiddenColumns={hidden.map(columnLabel)}
        onToggleColumn={(column) => {
          const id = columnId(column);
          setHidden((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
        }}
        savedFilters={savedFilters}
        onApplySaved={(id) => applyChips(id === "mine" ? ["mine", "open"] : [id], "")}
        onApplyFilterState={({ chips, query: savedQuery }) => applyChips(chips, savedQuery)}
        storedFilters={serverSaved}
        onSaveStoredFilter={saveStoredFilter}
        onToggleStoredShared={toggleStoredShared}
        onDeleteStored={deleteStored}
      />
      <BulkSelectionBar
        workspaceId={workspaceId}
        projectKey={projectKey}
        selected={sorted.filter((issue) => selected.includes(issue.id))}
        people={people}
        statuses={statuses}
        onClear={() => setSelected([])}
      />
      {sorted.length === 0 ? (
        <EmptyState
          title={t("noMatch")}
          action={
            <Button
              type="button"
              onClick={() => {
                setQuery("");
                replaceParams({});
              }}
            >
              {t("clearFilters")}
            </Button>
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">
                <Checkbox
                  aria-label={t("selectAll")}
                  checked={sorted.length > 0 && selected.length === sorted.length}
                  onCheckedChange={(value) => setSelected(value === true ? sorted.map((issue) => issue.id) : [])}
                />
              </TableHead>
              {show("Key") ? <TableHead>{t("columnKey")}</TableHead> : null}
              {show("Title") ? <TableHead>{t("columnSummary")}</TableHead> : null}
              {show("Type") ? <TableHead>{t("columnType")}</TableHead> : null}
              {show("Status") ? <TableHead>{t("columnStatus")}</TableHead> : null}
              {show("Priority") ? <TableHead>{t("columnPriority")}</TableHead> : null}
              {show("Assignee") ? <TableHead>{t("columnAssignee")}</TableHead> : null}
              {show("Sprint") ? <TableHead>{t("columnSprint")}</TableHead> : null}
              {show("Release") ? <TableHead>{t("columnRelease")}</TableHead> : null}
              {show("Component") ? <TableHead>{t("columnComponent")}</TableHead> : null}
              {show("Points") ? <TableHead>{t("columnPoints")}</TableHead> : null}
              {show("Labels") ? <TableHead>{t("columnLabels")}</TableHead> : null}
              {show("Updated") ? <TableHead>{t("columnUpdated")}</TableHead> : null}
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
                  aria-label={ti("openIssue", { key: issue.key, title: issue.title })}
                  className="cursor-pointer"
                >
                  <TableCell onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                      aria-label={t("selectIssue", { key: issue.key })}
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
                      <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
                    </TableCell>
                  ) : null}
                  {show("Status") ? (
                    <TableCell>
                      <StatusLozenge category={issue.category} label={issue.statusName} />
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
                  {show("Release") ? <TableCell className="text-xs text-muted-foreground">{issue.releaseName ?? "—"}</TableCell> : null}
                  {show("Component") ? <TableCell className="text-xs text-muted-foreground">{issue.componentName ?? "—"}</TableCell> : null}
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
