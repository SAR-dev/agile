"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { createIssueAction } from "@/app/actions/issues";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { BulkSelectionBar } from "@/components/issues/bulk-selection-bar";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { FilterBar, type FilterChip, type SavedFilter, type StoredFilter } from "@/components/issues/filter-bar";
import { IssueSheet } from "@/components/issues/issue-sheet";
import type { IssuePerson, LabelOption, ParentOption, SprintOption } from "@/components/issues/pickers/types";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ResultCount } from "@/components/ui/result-count";
import { RowToneLegend } from "@/components/ui/row-tone";
import { buildIssuesCsv, csvFilename, downloadCsv } from "@/lib/export/csv";
import { activeChipsFromParams, chipParams, chipsToParams } from "@/lib/issues/filter-model";
import { tonesPresent } from "@/lib/issues/row-tone";
import type { IssueDetail, IssueSummary } from "@/lib/issues/types";
import { formatIssueKey } from "@/lib/utils";
import { IssuesTable } from "./issues-table";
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
  assignee: { id: string; name: string } | null;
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
  totalIssues,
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

  const exportCsv = () => {
    downloadCsv(
      csvFilename([projectKey, "issues"]),
      buildIssuesCsv(
        rows.map((row) => ({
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
    if (totalIssues !== undefined && totalIssues > rows.length) {
      toast.warning(t("exportTruncated", { shown: rows.length, total: totalIssues }));
    }
  };
  const todayISO = new Date().toISOString().slice(0, 10);
  const presentTones = tonesPresent(sorted, todayISO);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Button type="button" onClick={() => setCreateOpen(true)}>
          {ti("createIssue")}
        </Button>
        <Button type="button" variant="secondary" disabled={rows.length === 0} onClick={exportCsv}>
          {t("exportCsv")}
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
        <>
          {presentTones.length > 0 ? <RowToneLegend tones={presentTones} className="px-1" /> : null}
          <IssuesTable
            groups={groups}
            groupBy={groupBy}
            colSpan={colSpan}
            todayISO={todayISO}
            show={show}
            selected={selected}
            sortedIds={sorted.map((issue) => issue.id)}
            onToggleSelectAll={(checked) => setSelected(checked ? sorted.map((issue) => issue.id) : [])}
            onToggleSelect={(id, checked) => setSelected((current) => (checked ? [...current, id] : current.filter((item) => item !== id)))}
            onOpen={openIssue}
          />
        </>
      )}
      {totalIssues !== undefined && totalIssues > rows.length ? <ResultCount shown={rows.length} total={totalIssues} /> : null}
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
