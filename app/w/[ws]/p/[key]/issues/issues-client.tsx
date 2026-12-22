"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { createIssueAction, listIssuesPageAction } from "@/app/actions/issues";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { BulkSelectionBar } from "@/components/issues/bulk-selection-bar";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { FilterBar, type FilterChip } from "@/components/issues/filter-bar";
import { IssueSheet } from "@/components/issues/issue-sheet";
import type { ParentOption } from "@/components/issues/pickers/types";
import { useIssueCreatedToast } from "@/components/issues/use-issue-created-toast";
import { useSelectedIssue } from "@/components/issues/use-selected-issue";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ResultCount } from "@/components/ui/result-count";
import { RowToneLegend } from "@/components/ui/row-tone";
import { todayISO } from "@/lib/format/date";
import { chipParams } from "@/lib/issues/filter-model";
import { tonesPresent } from "@/lib/issues/row-tone";
import { waitsForEnter } from "@/lib/search/query";
import { formatIssueKey } from "@/lib/utils";
import { exportIssuesCsv } from "./export-issues-csv";
import { useIssueFilterChips } from "./issue-filter-chips";
import { groupIssueRows, useIssueListLabels } from "./issue-list-labels";
import type { IssuesContentProps } from "./issues-content-props";
import { IssuesFilterSheet } from "./issues-filter-sheet";
import { COLUMNS, type IssueRow } from "./issues-row";
import { IssuesTable } from "./issues-table";
import { SearchHelp } from "./search-help";
import { SnapshotBaselineDialog } from "./snapshot-baseline-dialog";
import { useIssueListUrl } from "./use-issue-list-url";
import { useSavedFilters } from "./use-saved-filters";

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
}: IssuesContentProps) {
  const router = useRouter();
  const t = useTranslations("issuesPage");
  const ti = useTranslations("issues");

  const { selected: selectedKey, openIssue: selectIssue, closeIssue } = useSelectedIssue(initialSelectedKey);

  const {
    query,
    pending,
    sortLabel,
    serverSort,
    groupBy,
    hidden,
    replaceParams,
    applyChips,
    applyQuery,
    onQueryChange,
    applySheet,
    clearFilters,
    clearSearchAndFilters,
    handleSortChange,
    handleGroupChange,
    handleToggleColumn,
    applyViewParams,
  } = useIssueListUrl({ filterParams, queryText, selectedKey, initialSort });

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

  const [createOpen, setCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const showCreated = useIssueCreatedToast();
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const { serverSaved, saveStoredFilter, toggleStoredShared, deleteStored } = useSavedFilters({
    workspaceId,
    projectId,
    projectKey,
    initial: initialSavedFilters,
  });

  const { columnLabel, columnId, savedFilters, groupLabel } = useIssueListLabels(groupBy);
  const chips: FilterChip[] = useIssueFilterChips(filterParams, { ...filterSources, people, sprints, labels, components, fields });
  // Filtering, sorting and paging already happened server-side (A2b); grouping
  // stays client-side over the accumulated pages.
  const sorted = [...rows, ...extraRows.filter((extra) => !rows.some((row) => row.id === extra.id))];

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
  const groups = groupIssueRows(sorted, groupLabel);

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

  const exportCsv = () =>
    exportIssuesCsv(sorted, projectKey, totalIssues, (shown, total) => toast.warning(t("exportTruncated", { shown, total })));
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
        onToggleColumn={(column) => handleToggleColumn(columnId(column))}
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
      <SnapshotBaselineDialog
        open={snapshotOpen}
        onOpenChange={setSnapshotOpen}
        workspaceId={workspaceId}
        projectKey={projectKey}
        params={filterParams}
      />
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
