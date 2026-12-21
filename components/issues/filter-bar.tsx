"use client";

import { ArrowDownUp, Bookmark, Columns3, Rows3, Share2, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { IssueSearchInput } from "@/components/issues/issue-search/issue-search-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ActiveFilterChips } from "@/components/ui/filter-sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { chipsToParams } from "@/lib/issues/filter-model";
import { cn } from "@/lib/utils";

export type FilterChip = { id: string; label: string; active?: boolean };
export type SavedFilter = { id: string; label: string };
/** A saved view (A10): the full URL param record to restore. */
export type StoredFilter = SavedFilter & { params: Record<string, string>; shared?: boolean; mine?: boolean };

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

/** Dense issue-list toolbar: search, filter chips, sort, group, columns, saved filters. */
function FilterBar(props: FilterBarProps) {
  const t = useTranslations("issues");
  const hintId = React.useId();
  const [query, setQuery] = useValue(props.query, "");
  const [sort, setSort] = useValue(props.sort, "Updated");
  const [groupBy, setGroupBy] = useValue(props.groupBy, "None");
  const [hidden, setHidden] = useValue(props.hiddenColumns, [] as string[]);
  const columns = props.columns ?? DEFAULT_COLUMNS;
  const filters = props.filters ?? [];
  const saved = props.savedFilters ?? [];
  const [stored, setStored] = React.useState<StoredFilter[]>(props.storedFilters ?? []);
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [saveName, setSaveName] = React.useState("");
  const [saveShared, setSaveShared] = React.useState(false);
  const [savedMenuOpen, setSavedMenuOpen] = React.useState(false);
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

  // The parent owns the persisted list (server saved filters); mirror it locally so
  // optimistic saves show immediately and the confirmed list replaces them.
  React.useEffect(() => {
    setStored(props.storedFilters ?? []);
  }, [props.storedFilters]);

  const applyStored = (filter: StoredFilter) => {
    const queryText = filter.params.q ?? "";
    setQuery(queryText);
    // Not onQueryChange: the parent's apply handler writes the full param
    // record (incl. q) to the URL; the debounced query writer would race it
    // with stale params.
    props.onApplyFilterState?.({ params: filter.params });
    // Stored rows are plain buttons (they carry share/delete actions), so the
    // menu does not close on its own — close it explicitly or the page stays inert.
    setSavedMenuOpen(false);
  };

  const [savePending, setSavePending] = React.useState(false);
  const [busyFilterIds, setBusyFilterIds] = React.useState<ReadonlySet<string>>(new Set());
  const saveNameRef = React.useRef<HTMLInputElement>(null);

  const runFilterAction = async (id: string, action: () => unknown) => {
    if (busyFilterIds.has(id)) return;
    setBusyFilterIds((prev) => new Set(prev).add(id));
    try {
      await action();
    } finally {
      setBusyFilterIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const saveCurrent = async () => {
    const label = saveName.trim();
    if (!label || savePending) return;
    const next: StoredFilter = {
      id: `stored:${Date.now().toString(36)}`,
      label,
      params: props.paramsForSave?.() ?? {
        ...chipsToParams(filters.filter((chip) => chip.active).map((chip) => chip.id)),
        ...(query ? { q: query } : {}),
      },
      shared: saveShared,
      mine: true,
    };
    const merged = [...stored.filter((item) => !(item.mine !== false && item.label === label)), next];
    setStored(merged);
    setSavePending(true);
    try {
      const saved = (await props.onSaveStoredFilter?.(next)) ?? true;
      if (saved === false) {
        // Roll back the optimistic row, keep the dialog and typed name.
        setStored((prev) => prev.filter((item) => item.id !== next.id));
        setTimeout(() => saveNameRef.current?.focus(), 0);
        return;
      }
      setSaveName("");
      setSaveShared(false);
      setSaveOpen(false);
      if (props.onSaveStoredFilter) toast.success(t("filterSavedToast"));
    } finally {
      setSavePending(false);
    }
  };

  return (
    <div data-slot="filter-bar" className={cn("flex flex-col gap-2", props.className)}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-48 flex-1 flex-col gap-1 sm:max-w-72">
          <IssueSearchInput
            label={t("searchIssues")}
            placeholder={props.searchPlaceholder ?? t("searchIssues")}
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
                    setHidden(hidden.includes(column) ? [...hidden, column] : hidden.filter((item) => item !== column));
                    props.onToggleColumn?.(column);
                  }}
                >
                  {columnLabels[column] ?? column}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu open={savedMenuOpen} onOpenChange={setSavedMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" size="sm">
                <Bookmark className="size-4" /> {t("filterSaved")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t("filterSavedFilters")}</DropdownMenuLabel>
              {saved.length === 0 && stored.length === 0 ? <DropdownMenuItem disabled>{t("filterNoSaved")}</DropdownMenuItem> : null}
              {saved.map((filter) => (
                <DropdownMenuItem key={filter.id} onSelect={() => props.onApplySaved?.(filter.id)}>
                  {filter.label}
                </DropdownMenuItem>
              ))}
              {stored.map((filter) => (
                <div key={filter.id} className="flex items-center gap-1 px-2 py-1 text-sm">
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate rounded-md px-1 py-0.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
                    onClick={() => applyStored(filter)}
                  >
                    {filter.label}
                    {filter.shared ? <span className="ml-1.5 text-xs text-muted-foreground">({t("filterShared")})</span> : null}
                  </button>
                  {filter.mine !== false ? (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={busyFilterIds.has(filter.id) || filter.id.startsWith("stored:")}
                        aria-busy={busyFilterIds.has(filter.id) || undefined}
                        aria-label={filter.shared ? t("filterUnshare") : t("filterShare")}
                        title={filter.shared ? t("filterUnshare") : t("filterShare")}
                        onClick={() => void runFilterAction(filter.id, () => props.onToggleStoredShared?.(filter, !filter.shared))}
                      >
                        <Share2 className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={busyFilterIds.has(filter.id) || filter.id.startsWith("stored:")}
                        aria-busy={busyFilterIds.has(filter.id) || undefined}
                        aria-label={t("filterDeleteSaved")}
                        title={t("filterDeleteSaved")}
                        onClick={() => void runFilterAction(filter.id, () => props.onDeleteStored?.(filter))}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </>
                  ) : null}
                </div>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setSaveOpen(true)}>{t("filterSaveCurrent")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <ActiveFilterChips
        active={filters.filter((chip) => chip.active).map((chip) => ({ key: chip.id, label: chip.label }))}
        onRemove={(key) => props.onToggleFilter?.(key)}
        onClear={props.onClearFilters}
      />
      <Dialog
        open={saveOpen}
        onOpenChange={(open) => {
          if (!open && savePending) return;
          setSaveOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("filterSaveTitle")}</DialogTitle>
            <DialogDescription>{t("filterSaveDescription")}</DialogDescription>
          </DialogHeader>
          <Label htmlFor="filter-save-shared" className="flex items-center gap-2 text-sm font-normal">
            <Checkbox
              id="filter-save-shared"
              disabled={savePending}
              checked={saveShared}
              onCheckedChange={(checked) => setSaveShared(checked === true)}
            />
            {t("filterShareWithWorkspace")}
          </Label>
          <Input
            ref={saveNameRef}
            aria-label={t("filterNameAria")}
            placeholder={t("filterNamePlaceholder")}
            value={saveName}
            disabled={savePending}
            onChange={(event) => setSaveName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void saveCurrent();
            }}
          />
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={savePending} onClick={() => setSaveOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              type="button"
              onClick={() => void saveCurrent()}
              disabled={savePending || !saveName.trim()}
              aria-busy={savePending || undefined}
            >
              {t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export { FilterBar };
