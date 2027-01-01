"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { createTicketAction, listTicketsPageAction } from "@/app/actions/tickets";
import { InlineCreateRow } from "@/components/board/inline-create-row";
import { BulkSelectionBar } from "@/components/tickets/bulk-selection-bar";
import { CreateTicketDialog } from "@/components/tickets/create-ticket-dialog";
import { FilterBar, type FilterChip } from "@/components/tickets/filter-bar";
import { TicketSheet } from "@/components/tickets/ticket-sheet";
import { useSelectedTicket } from "@/components/tickets/use-selected-ticket";
import { useTicketCreatedToast } from "@/components/tickets/use-ticket-created-toast";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { ResultCount } from "@/components/ui/result-count";
import { todayISO } from "@/lib/format/date";
import { chipParams } from "@/lib/tickets/filter-model";
import { formatTicketKey } from "@/lib/utils";
import { exportTicketsCsv } from "./export-tickets-csv";
import { SnapshotBaselineDialog } from "./snapshot-baseline-dialog";
import { useTicketFilterChips } from "./ticket-filter-chips";
import { groupTicketRows, useTicketListLabels } from "./ticket-list-labels";
import type { TicketsContentProps } from "./tickets-content-props";
import { TicketsFilterSheet } from "./tickets-filter-sheet";
import { COLUMNS, type TicketRow } from "./tickets-row";
import { TicketsTable } from "./tickets-table";
import { useSavedFilters } from "./use-saved-filters";
import { useTicketListUrl } from "./use-ticket-list-url";

/** Filterable, sortable ticket table backed by the real ticket list. */
export function TicketsContent({
  workspaceId,
  projectId,
  projectKey,
  initialSavedFilters,
  statuses,
  transitions,
  filterSources,
  rows,
  totalTickets,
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
}: TicketsContentProps) {
  const router = useRouter();
  const t = useTranslations("ticketsPage");
  const ti = useTranslations("tickets");

  const { selected: selectedKey, openTicket: selectTicket, closeTicket } = useSelectedTicket(initialSelectedKey);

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
  } = useTicketListUrl({ filterParams, queryText, selectedKey, initialSort });

  const [extraRows, setExtraRows] = useState<TicketRow[]>([]);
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
  const showCreated = useTicketCreatedToast();
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const { serverSaved, saveStoredFilter, toggleStoredShared, deleteStored } = useSavedFilters({
    workspaceId,
    projectId,
    projectKey,
    initial: initialSavedFilters,
  });

  const { columnLabel, columnId, savedFilters, groupLabel } = useTicketListLabels(groupBy);
  const chips: FilterChip[] = useTicketFilterChips(filterParams, { ...filterSources, people, sprints, labels, components, fields });
  // Filtering, sorting and paging already happened server-side (A2b); grouping
  // stays client-side over the accumulated pages.
  const sorted = [...rows, ...extraRows.filter((extra) => !rows.some((row) => row.id === extra.id))];

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    const result = await listTicketsPageAction({ workspaceId, projectKey, params: filterParams, cursor: nextCursor, sort: serverSort });
    setLoadingMore(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setExtraRows((prev) => [...prev, ...result.data.rows.filter((row) => ![...rows, ...prev].some((known) => known.id === row.id))]);
    setNextCursor(result.data.nextCursor);
  };
  const groups = groupTicketRows(sorted, groupLabel);

  const openTicket = (ticket: TicketRow, opener?: HTMLElement | null) =>
    selectTicket(formatTicketKey(ticket.projectKey, ticket.number), opener);
  const show = (column: string) => !hidden.includes(column);
  const colSpan = COLUMNS.filter(show).length;
  /** Resolves to whether the ticket was created, so the composer keeps the typed title on failure. */
  const inlineCreate = async (title: string): Promise<boolean> => {
    const result = await createTicketAction({ workspaceId, projectKey, title });
    if (!result.ok) {
      toast.error(result.error.message);
      return false;
    }
    showCreated(formatTicketKey(result.data.projectKey, result.data.number));
    router.refresh();
    return true;
  };
  const openFullCreate = (title: string) => {
    setCreateTitle(title);
    setCreateOpen(true);
  };
  const exportCsv = () =>
    exportTicketsCsv(sorted, projectKey, totalTickets, (shown, total) => toast.warning(t("exportTruncated", { shown, total })));
  const today = todayISO();
  return (
    <div className="flex flex-col gap-3">
      <FilterBar
        query={query}
        onQueryChange={onQueryChange}
        onQuerySubmit={applyQuery}
        searchPlaceholder={t("searchPlaceholder")}
        filters={chips}
        onToggleFilter={(chip) => replaceParams(chipParams(filterParams, chip, false))}
        onClearFilters={clearFilters}
        filterSheet={
          <TicketsFilterSheet
            params={filterParams}
            active={chips.map((chip) => ({ key: chip.id, label: chip.label }))}
            sources={{ ...filterSources, people, sprints, labels, components, fields }}
            onApply={applySheet}
          />
        }
        menu={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moreActions")}>
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={sorted.length === 0} onSelect={exportCsv}>
                {t("exportCsv")}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={sorted.length === 0} onSelect={() => setSnapshotOpen(true)}>
                {t("snapshotBaseline")}
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/w/${workspaceSlug}/p/${projectKey}/tickets?deleted=1`}>{ti("trash")}</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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
        selected={sorted.filter((ticket) => selected.includes(ticket.id))}
        people={people}
        statuses={statuses}
        transitions={transitions}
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
            <TicketsTable
              groups={groups}
              groupBy={groupBy}
              colSpan={colSpan}
              todayISO={today}
              show={show}
              selected={selected}
              sortedIds={sorted.map((ticket) => ticket.id)}
              onToggleSelectAll={(checked) => setSelected(checked ? sorted.map((ticket) => ticket.id) : [])}
              onToggleSelect={(id, checked) =>
                setSelected((current) => (checked ? [...current, id] : current.filter((item) => item !== id)))
              }
              workspaceSlug={workspaceSlug}
              selectedKey={selectedKey}
              onOpen={openTicket}
            />
          </>
        )}
      </div>
      {totalTickets !== undefined && sorted.length > 0 ? (
        <ResultCount
          shown={sorted.length}
          total={totalTickets}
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
      <CreateTicketDialog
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
      />
      <TicketSheet
        workspaceId={workspaceId}
        ticketKey={selectedKey}
        open={selectedKey !== null}
        onOpenChange={(open) => {
          if (!open) closeTicket();
        }}
      />
    </div>
  );
}
