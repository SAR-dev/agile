"use client";

import { ArrowDownUp, Columns3, Rows3 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { type SavedFilter, SavedFiltersMenu, type StoredFilter } from "@/components/tickets/saved-filters-menu";
import { TicketSearchInput } from "@/components/tickets/ticket-search/ticket-search-input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ActiveFilterChips } from "@/components/ui/filter-sheet";
import { chipsToParams } from "@/lib/tickets/filter-model";
import { cn } from "@/lib/utils";

export type FilterChip = { id: string; label: string; active?: boolean };
export type { SavedFilter, StoredFilter };

type FilterBarProps = {
  query?: string;
  onQueryChange?: (query: string) => void;
  /** Enter in the search box. */
  onQuerySubmit?: (query: string) => void;
  searchPlaceholder?: string;
  /** Shown below the search box. */
  searchHint?: string;
  /** Sits right of the search box. */
  searchHelp?: React.ReactNode;
  filters?: FilterChip[];
  onToggleFilter?: (id: string) => void;
  /** Restore a whole filter state (full param record), used by saved filters. */
  onApplyFilterState?: (state: { params: Record<string, string> }) => void;
  /** Full current param record for saving (parent owns sort/group/columns state). */
  paramsForSave?: () => Record<string, string>;
  sort?: string;
  onSortChange?: (value: string) => void;
  groupBy?: string;
  onGroupByChange?: (value: string) => void;
  columns?: string[];
  hiddenColumns?: string[];
  onToggleColumn?: (id: string) => void;
  savedFilters?: SavedFilter[];
  onApplySaved?: (id: string) => void;
  /** The user's server-saved filters for this list (Phase 0: persisted per user+project). */
  storedFilters?: StoredFilter[];
  /** Persist a newly saved filter; return false to keep the dialog open (parent keeps `storedFilters` in sync). */
  onSaveStoredFilter?: (filter: StoredFilter) => unknown;
  /** Share/unshare an own saved filter with the workspace (Phase 5). */
  onToggleStoredShared?: (filter: StoredFilter, shared: boolean) => unknown;
  /** Delete an own saved filter. */
  onDeleteStored?: (filter: StoredFilter) => unknown;
  /** The filter sheet for this list (its trigger and fields). Without it no Filters button renders. */
  filterSheet?: React.ReactNode;
  /** Clears every filter (the chips' Clear all). */
  onClearFilters?: () => void;
  className?: string;
};

const SORTS = ["Updated", "Created", "Priority", "Due date"];
const GROUPS = ["None", "Status", "Assignee", "Epic", "Release", "Component"];
const DEFAULT_COLUMNS = ["Key", "Summary", "Status", "Assignee", "Points"];

function useValue<T>(external: T | undefined, fallback: T) {
  const [internal, setInternal] = React.useState<T>(fallback);
  return [
    external ?? internal,
    (next: T) => {
      if (external === undefined) setInternal(next);
    },
  ] as const;
}

/** Dense ticket-list toolbar: search, filter chips, sort, group, columns, saved filters. */
function FilterBar(props: FilterBarProps) {
  const t = useTranslations("tickets");
  const hintId = React.useId();
  const [query, setQuery] = useValue(props.query, "");
  const [sort, setSort] = useValue(props.sort, "Updated");
  const [groupBy, setGroupBy] = useValue(props.groupBy, "None");
  const [hidden, setHidden] = useValue(props.hiddenColumns, [] as string[]);
  const columns = props.columns ?? DEFAULT_COLUMNS;
  const filters = props.filters ?? [];
  const saved = props.savedFilters ?? [];
  // The picked value stays the canonical English id (callers compare against it);
  // only what the menu shows is translated.
  const sortLabels: Record<string, string> = {
    Updated: t("filterSortUpdated"),
    Created: t("filterSortCreated"),
    Priority: t("filterSortPriority"),
    "Due date": t("filterSortDueDate"),
  };
  const groupLabels: Record<string, string> = {
    None: t("filterGroupNone"),
    Status: t("filterGroupStatus"),
    Assignee: t("filterGroupAssignee"),
    Epic: t("filterGroupEpic"),
    Release: t("filterGroupRelease"),
    Component: t("filterGroupComponent"),
  };
  const columnLabels: Record<string, string> = {
    Key: t("filterColumnKey"),
    Summary: t("filterColumnSummary"),
    Status: t("filterColumnStatus"),
    Assignee: t("filterColumnAssignee"),
    Points: t("filterColumnPoints"),
  };

  /** What a new saved filter captures: the parent's snapshot (sort/group/columns), else the chips and the query. */
  const buildParams = () =>
    props.paramsForSave?.() ?? {
      ...chipsToParams(filters.filter((chip) => chip.active).map((chip) => chip.id)),
      ...(query ? { q: query } : {}),
    };

  return (
    <div data-slot="filter-bar" className={cn("flex flex-col gap-2", props.className)}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-48 flex-1 flex-col gap-1 sm:max-w-72">
          <TicketSearchInput
            label={t("searchTickets")}
            placeholder={props.searchPlaceholder ?? t("searchTickets")}
            aria-describedby={props.searchHint ? hintId : undefined}
            onKeyDown={(event) => {
              // Enter also confirms an IME composition; that is not a search.
              if (event.key === "Enter" && !event.nativeEvent.isComposing) props.onQuerySubmit?.(query);
            }}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              props.onQueryChange?.(event.target.value);
            }}
            onClear={() => {
              setQuery("");
              props.onQueryChange?.("");
            }}
            inputClassName="h-7 text-xs"
          />
          {props.searchHint ? (
            <p id={hintId} role="status" className="text-xs text-muted-foreground">
              {props.searchHint}
            </p>
          ) : null}
        </div>
        {props.searchHelp}
        {props.filterSheet}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" size="sm">
                <ArrowDownUp className="size-4" /> {t("filterSort", { value: sortLabels[sort] ?? sort })}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t("filterSortBy")}</DropdownMenuLabel>
              {SORTS.map((item) => (
                <DropdownMenuItem
                  key={item}
                  onSelect={() => {
                    setSort(item);
                    props.onSortChange?.(item);
                  }}
                >
                  {sortLabels[item] ?? item}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" size="sm">
                <Rows3 className="size-4" /> {t("filterGroup", { value: groupLabels[groupBy] ?? groupBy })}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t("filterGroupBy")}</DropdownMenuLabel>
              {GROUPS.map((item) => (
                <DropdownMenuItem
                  key={item}
                  onSelect={() => {
                    setGroupBy(item);
                    props.onGroupByChange?.(item);
                  }}
                >
                  {groupLabels[item] ?? item}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" size="sm">
                <Columns3 className="size-4" /> {t("filterColumns")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t("filterVisibleColumns")}</DropdownMenuLabel>
              {columns.map((column) => (
                <DropdownMenuCheckboxItem
                  key={column}
                  checked={!hidden.includes(column)}
                  onCheckedChange={() => {
                    setHidden(hidden.includes(column) ? hidden.filter((item) => item !== column) : [...hidden, column]);
                    props.onToggleColumn?.(column);
                  }}
                >
                  {columnLabels[column] ?? column}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <SavedFiltersMenu
            saved={saved}
            stored={props.storedFilters}
            buildParams={buildParams}
            onQuerySync={setQuery}
            onApplySaved={props.onApplySaved}
            onApplyFilterState={props.onApplyFilterState}
            onSaveStoredFilter={props.onSaveStoredFilter}
            onToggleStoredShared={props.onToggleStoredShared}
            onDeleteStored={props.onDeleteStored}
          />
        </div>
      </div>
      <ActiveFilterChips
        active={filters.filter((chip) => chip.active).map((chip) => ({ key: chip.id, label: chip.label }))}
        onRemove={(key) => props.onToggleFilter?.(key)}
        onClear={props.onClearFilters}
      />
    </div>
  );
}

export { FilterBar };
