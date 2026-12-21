"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { createBaselineAction, createIssueAction, listIssuesPageAction } from "@/app/actions/issues";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { type BulkFieldOption, BulkSelectionBar } from "@/components/issues/bulk-selection-bar";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { FilterBar, type FilterChip, type SavedFilter, type StoredFilter } from "@/components/issues/filter-bar";
import { IssueSheet } from "@/components/issues/issue-sheet";
import type { IssuePerson, LabelOption, ParentOption, SprintOption } from "@/components/issues/pickers/types";
import { useIssueCreatedToast } from "@/components/issues/use-issue-created-toast";
import { useSelectedIssue } from "@/components/issues/use-selected-issue";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResultCount } from "@/components/ui/result-count";
import { RowToneLegend } from "@/components/ui/row-tone";
import { buildIssuesCsv, csvFilename, downloadCsv } from "@/lib/export/csv";
import { todayISO } from "@/lib/format/date";
import { applyIssueSheetParams, chipParams, chipsToParams, clearIssueFilterParams } from "@/lib/issues/filter-model";
import { type IssueSort, parseIssueSort } from "@/lib/issues/pagination";
import { tonesPresent } from "@/lib/issues/row-tone";
import type { IssueSummary } from "@/lib/issues/types";
import { waitsForEnter } from "@/lib/search/query";
import { formatIssueKey } from "@/lib/utils";
import { type FilterSources, useIssueFilterChips } from "./issue-filter-chips";
import { IssuesFilterSheet } from "./issues-filter-sheet";
import { IssuesTable } from "./issues-table";
import { SearchHelp } from "./search-help";
import { useSavedFilters } from "./use-saved-filters";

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
  assignee: { id: string; name: string; avatarUrl?: string | null } | null;
  reporter: { id: string; name: string };
  points: number | null;
  labels: { id: string; name: string; color?: string }[];
  epicTitle: string | null;
  sprintName: string | null;
  releaseId: string | null;
  releaseName: string | null;
  componentId: string | null;
  componentName: string | null;
  updatedAt: string;
  dueDate: string | null;
  childDone: number;
  childTotal: number;
  checklistDone: number;
  checklistTotal: number;
  blocked: boolean;
};

type Props = {
  workspaceId: string;
  projectId: string;
  projectKey: string;
  initialSavedFilters: StoredFilter[];
  statuses: { key: string; name: string; category: "todo" | "doing" | "done" }[];
  rows: IssueRow[];
  /** Server-side total matching the active filters (A2a honest counts). */
  totalIssues?: number;
  /** Cursor for the next server page, or null at the end (A2b). */
  initialNextCursor?: string | null;
  /** Active server-side sort (A2b). */
  initialSort?: IssueSort;
  workspaceSlug: string;
  /** Names for the filter sheet and chips, archived values included. */
  filterSources: FilterSources;
  initialSelectedKey: string | null;
  people: IssuePerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
  releases: { id: string; name: string }[];
  components: { id: string; name: string }[];
  /** Project custom fields offered by bulk custom updates (A5). */
  fields?: BulkFieldOption[];
  /** Active server-side filter params (everything except `selected`). */
  filterParams: Record<string, string>;
  queryText: string;
  parentOptions: ParentOption[];
};

const COLUMNS = [
  "Key",
  "Title",
  "Type",
  "Status",
  "Priority",
  "Assignee",
  "Sprint",
  "Release",
  "Component",
  "Points",
  "Labels",
  "Checklist",
  "Updated",
];

/** FilterBar sort labels <-> server sort keys (A2b). */
const SORT_LABELS: Record<IssueSort, string> = {
  updated: "Updated",
  created: "Created",
  "created-asc": "Created",
  due: "Due date",
  priority: "Priority",
  rank: "Updated",
};
const SORT_KEYS: Record<string, IssueSort> = {
  Updated: "updated",
  Created: "created",
  "Due date": "due",
  Priority: "priority",
};

/** Filterable, sortable issue table backed by the real issue list. */
export function IssuesContent({
  workspaceId,
  projectId,
  projectKey,
  initialSavedFilters,
  statuses,
  filterSources,
  rows,
  totalIssues,
  initialNextCursor = null,
  initialSort = "updated",
  workspaceSlug,
  initialSelectedKey,
  people,
  sprints,
  labels,
  releases,
  components,
  fields = [],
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
  // The URL holds the trimmed query; keep the box as typed when only the spacing differs.
  useEffect(() => setQuery((typed) => (typed.trim() === queryText ? typed : queryText)), [queryText]);

  const { selected: selectedKey, openIssue: selectIssue, closeIssue } = useSelectedIssue(initialSelectedKey);

  const [pending, startTransition] = useTransition();
  const replaceParams = (next: Record<string, string>) => {
    const params = new URLSearchParams(next);
    if (selectedKey) params.set("selected", selectedKey);
    const qs = params.toString();
    // The current rows stay on screen (marked busy) until the new ones arrive.
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  const applyChips = (chips: string[], text: string) => {
    window.clearTimeout(queryTimer.current);
    setQuery(text);
    const next = chipsToParams(chips);
    if (text.trim()) next.q = text.trim();
    replaceParams(next);
  };
  const applyQuery = (value: string) => {
    window.clearTimeout(queryTimer.current);
    const next = { ...filterParams };
    if (value.trim()) next.q = value.trim();
    else delete next.q;
    replaceParams(next);
  };
  const onQueryChange = (value: string) => {
    setQuery(value);
    window.clearTimeout(queryTimer.current);
    // A half-typed `status:` would empty the list, so structured queries apply on Enter.
    if (!waitsForEnter(value)) queryTimer.current = window.setTimeout(() => applyQuery(value), 350);
  };
  const applySheet = (draft: Record<string, string>) => replaceParams(applyIssueSheetParams(filterParams, draft));
  const clearFilters = () => replaceParams(clearIssueFilterParams(filterParams));
  const clearSearchAndFilters = () => {
    window.clearTimeout(queryTimer.current);
    setQuery("");
    const { q: _q, ...rest } = filterParams;
    replaceParams(clearIssueFilterParams(rest));
  };
  const [sortLabel, setSortLabel] = useState(SORT_LABELS[initialSort]);
  const serverSort: IssueSort = SORT_KEYS[sortLabel] ?? initialSort;
  const [extraRows, setExtraRows] = useState<IssueRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  // A fresh server page (filter/sort change or refresh) resets accumulation.
  const [prevRows, setPrevRows] = useState(rows);
  if (rows !== prevRows) {
    setPrevRows(rows);
    setExtraRows([]);
    setNextCursor(initialNextCursor);
  }
  const [groupBy, setGroupBy] = useState(filterParams.group ?? "None");
  const [hidden, setHidden] = useState<string[]>(() => (filterParams.cols ? filterParams.cols.split(",").filter(Boolean) : []));

  const handleGroupChange = (value: string) => {
    setGroupBy(value);
    const next = { ...filterParams };
    if (value === "None") delete next.group;
    else next.group = value;
    replaceParams(next);
  };
  const handleToggleColumn = (column: string) => {
    const id = columnId(column);
    const nextHidden = hidden.includes(id) ? hidden.filter((item) => item !== id) : [...hidden, id];
    setHidden(nextHidden);
    const next = { ...filterParams };
    if (nextHidden.length > 0) next.cols = nextHidden.join(",");
    else delete next.cols;
    replaceParams(next);
  };
  const applyViewParams = (params: Record<string, string>) => {
    window.clearTimeout(queryTimer.current);
    setQuery(params.q ?? "");
    setGroupBy(params.group ?? "None");
    setHidden(params.cols ? params.cols.split(",").filter(Boolean) : []);
    setSortLabel(SORT_LABELS[parseIssueSort(params.sort)]);
    replaceParams(params);
  };
  const [createOpen, setCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const showCreated = useIssueCreatedToast();
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [baselineName, setBaselineName] = useState("");
  const [savingBaseline, setSavingBaseline] = useState(false);
  const createSnapshot = async () => {
    if (savingBaseline) return;
    setSavingBaseline(true);
    try {
      const result = await createBaselineAction({ workspaceId, projectKey, name: baselineName.trim(), params: filterParams });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setSnapshotOpen(false);
      setBaselineName("");
      toast.success(t("baselineCreated", { name: result.data.name, count: result.data.itemCount }));
    } finally {
      setSavingBaseline(false);
    }
  };
  const [selected, setSelected] = useState<string[]>([]);
  const { serverSaved, saveStoredFilter, toggleStoredShared, deleteStored } = useSavedFilters({
    workspaceId,
    projectId,
    projectKey,
    initial: initialSavedFilters,
  });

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
    Checklist: t("columnChecklist"),
    Updated: t("columnUpdated"),
  };
  const columnLabel = (column: string) => columnLabels[column] ?? column;
  const columnId = (label: string) => COLUMNS.find((column) => columnLabel(column) === label) ?? label;

  const savedFilters: SavedFilter[] = [
    { id: "mine", label: t("savedMine") },
    { id: "blocked", label: t("savedBlocked") },
    { id: "bugs", label: t("savedBugs") },
    { id: "watching", label: t("savedWatching") },
  ];
  const chips: FilterChip[] = useIssueFilterChips(filterParams, { ...filterSources, people, sprints, labels, components, fields });
  // Filtering, sorting and paging already happened server-side (A2b); grouping
  // stays client-side over the accumulated pages.
  const sorted = [...rows, ...extraRows.filter((extra) => !rows.some((row) => row.id === extra.id))];

  const handleSortChange = (label: string) => {
    setSortLabel(label);
    replaceParams({ ...filterParams, sort: SORT_KEYS[label] ?? "updated" });
  };

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    const result = await listIssuesPageAction({ workspaceId, projectKey, params: filterParams, cursor: nextCursor, sort: serverSort });
    setLoadingMore(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setExtraRows((prev) => [...prev, ...result.data.rows.filter((row) => ![...rows, ...prev].some((known) => known.id === row.id))]);
    setNextCursor(result.data.nextCursor);
  };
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

  const openIssue = (issue: IssueRow, opener?: HTMLElement | null) => selectIssue(formatIssueKey(issue.projectKey, issue.number), opener);
  const show = (column: string) => !hidden.includes(column);
  const colSpan = COLUMNS.filter(show).length;
  /** Resolves to whether the issue was created, so the composer keeps the typed title on failure. */
  const inlineCreate = async (title: string): Promise<boolean> => {
    const result = await createIssueAction({ workspaceId, projectKey, title });
    if (!result.ok) {
      toast.error(result.error.message);
      return false;
    }
    showCreated(formatIssueKey(result.data.projectKey, result.data.number));
    router.refresh();
    return true;
  };
  const openFullCreate = (title: string) => {
    setCreateTitle(title);
    setCreateOpen(true);
  };
  const parents: ParentOption[] = parentOptions;

  const exportCsv = () => {
    downloadCsv(
      csvFilename([projectKey, "issues"]),
      buildIssuesCsv(
        sorted.map((row) => ({
          key: formatIssueKey(row.projectKey, row.number),
          title: row.title,
          typeName: row.typeName,
          statusName: row.statusName,
          category: row.category,
          priority: row.priority,
          assigneeName: row.assignee?.name ?? null,
          reporterName: row.reporter.name,
          points: row.points,
          labels: row.labels.map((label) => label.name),
          epicTitle: row.epicTitle,
          sprintName: row.sprintName,
          dueDate: row.dueDate,
          updatedAt: row.updatedAt,
          blocked: row.blocked,
        })),
      ),
    );
    if (totalIssues !== undefined && totalIssues > sorted.length) {
      toast.warning(t("exportTruncated", { shown: sorted.length, total: totalIssues }));
    }
  };
  const today = todayISO();
  const presentTones = tonesPresent(sorted, today);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => setCreateOpen(true)}>
          {ti("createIssue")}
        </Button>
        <Button type="button" variant="secondary" disabled={sorted.length === 0} onClick={exportCsv}>
          {t("exportCsv")}
        </Button>
        <Button type="button" variant="secondary" disabled={sorted.length === 0} onClick={() => setSnapshotOpen(true)}>
          {t("snapshotBaseline")}
        </Button>
        <span className="text-xs text-muted-foreground">{t("selectRowHint")}</span>
      </div>
      <FilterBar
        query={query}
        onQueryChange={onQueryChange}
        onQuerySubmit={applyQuery}
        searchPlaceholder={t("searchPlaceholder")}
        searchHint={waitsForEnter(query) && query.trim() !== queryText ? t("pressEnter") : undefined}
        searchHelp={<SearchHelp />}
        filters={chips}
        onToggleFilter={(chip) => replaceParams(chipParams(filterParams, chip, false))}
        onClearFilters={clearFilters}
        filterSheet={
          <IssuesFilterSheet
            params={filterParams}
            active={chips.map((chip) => ({ key: chip.id, label: chip.label }))}
            sources={{ ...filterSources, people, sprints, labels, components, fields }}
            onApply={applySheet}
          />
        }
        sort={sortLabel}
        onSortChange={handleSortChange}
        groupBy={groupBy}
        onGroupByChange={handleGroupChange}
        columns={COLUMNS.map(columnLabel)}
        hiddenColumns={hidden.map(columnLabel)}
        onToggleColumn={handleToggleColumn}
        paramsForSave={() => ({
          ...filterParams,
          sort: serverSort,
          ...(groupBy !== "None" ? { group: groupBy } : {}),
          ...(hidden.length > 0 ? { cols: hidden.join(",") } : {}),
        })}
        savedFilters={savedFilters}
        onApplySaved={(id) => applyChips(id === "mine" ? ["mine", "open"] : [id], "")}
        onApplyFilterState={({ params }) => applyViewParams(params)}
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
        sprints={sprints}
        releases={releases}
        components={components}
        labels={labels}
        fields={fields}
        onClear={() => setSelected([])}
      />
      <div className="flex flex-col gap-3" aria-busy={pending || undefined}>
        {sorted.length === 0 ? (
          <EmptyState
            title={t("noMatch")}
            action={
              <Button type="button" onClick={clearSearchAndFilters}>
                {t("clearFilters")}
              </Button>
            }
          />
        ) : (
          <>
            {presentTones.length > 0 ? <RowToneLegend tones={presentTones} className="px-1" /> : null}
            <IssuesTable
              groups={groups}
              groupBy={groupBy}
              colSpan={colSpan}
              todayISO={today}
              show={show}
              selected={selected}
              sortedIds={sorted.map((issue) => issue.id)}
              onToggleSelectAll={(checked) => setSelected(checked ? sorted.map((issue) => issue.id) : [])}
              onToggleSelect={(id, checked) =>
                setSelected((current) => (checked ? [...current, id] : current.filter((item) => item !== id)))
              }
              workspaceSlug={workspaceSlug}
              selectedKey={selectedKey}
              onOpen={openIssue}
            />
          </>
        )}
      </div>
      {totalIssues !== undefined && sorted.length > 0 ? (
        <ResultCount
          shown={sorted.length}
          total={totalIssues}
          onLoadMore={nextCursor ? () => void loadMore() : undefined}
          loading={loadingMore}
        />
      ) : null}
      <Dialog
        open={snapshotOpen}
        onOpenChange={(open) => {
          if (!open && savingBaseline) return;
          setSnapshotOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("snapshotBaseline")}</DialogTitle>
            <DialogDescription>{t("snapshotBaselineHint")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="baseline-name">{t("baselineName")}</Label>
            <Input
              id="baseline-name"
              value={baselineName}
              maxLength={80}
              disabled={savingBaseline}
              placeholder={t("baselineNamePlaceholder")}
              onChange={(event) => setBaselineName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && baselineName.trim()) void createSnapshot();
              }}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={savingBaseline} onClick={() => setSnapshotOpen(false)}>
              {ti("cancel")}
            </Button>
            <Button
              type="button"
              disabled={savingBaseline || !baselineName.trim()}
              aria-busy={savingBaseline || undefined}
              onClick={() => void createSnapshot()}
            >
              {t("snapshotBaseline")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <InlineCreateRow projectKey={projectKey} onCreate={inlineCreate} onMoreOptions={openFullCreate} />
      <CreateIssueDialog
        open={createOpen}
        onOpenChange={(next) => {
          setCreateOpen(next);
          if (!next) setCreateTitle("");
        }}
        defaultTitle={createTitle}
        workspaceId={workspaceId}
        projectKey={projectKey}
        people={people}
        sprints={sprints}
        labels={labels}
        parents={parents}
      />
      <IssueSheet
        workspaceId={workspaceId}
        issueKey={selectedKey}
        open={selectedKey !== null}
        onOpenChange={(open) => {
          if (!open) closeIssue();
        }}
      />
    </div>
  );
}
