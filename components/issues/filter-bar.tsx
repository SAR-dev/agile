"use client";

import { ArrowDownUp, Bookmark, Columns3, Rows3, Search, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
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
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type FilterChip = { id: string; label: string; active?: boolean };
export type SavedFilter = { id: string; label: string };
/** A filter the user saved from this bar: the chips and query to restore. */
type StoredFilter = SavedFilter & { chips: string[]; query: string };

type FilterBarProps = {
  query?: string;
  onQueryChange?: (query: string) => void;
  filters?: FilterChip[];
  onToggleFilter?: (id: string) => void;
  /** Restore a whole filter state (chips + query), used by saved filters. */
  onApplyFilterState?: (state: { chips: string[]; query: string }) => void;
  sort?: string;
  onSortChange?: (value: string) => void;
  groupBy?: string;
  onGroupByChange?: (value: string) => void;
  columns?: string[];
  hiddenColumns?: string[];
  onToggleColumn?: (id: string) => void;
  savedFilters?: SavedFilter[];
  onApplySaved?: (id: string) => void;
  /** localStorage key under which this bar's saved filters persist. */
  storageKey?: string;
  className?: string;
};

const SORTS = ["Updated", "Created", "Priority", "Due date"];
const GROUPS = ["None", "Status", "Assignee", "Epic"];
const DEFAULT_COLUMNS = ["Key", "Summary", "Status", "Assignee", "Points"];

function readStored(key: string | undefined): StoredFilter[] {
  if (!key || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredFilter =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as SavedFilter).id === "string" &&
        typeof (item as SavedFilter).label === "string" &&
        Array.isArray((item as StoredFilter).chips) &&
        typeof (item as StoredFilter).query === "string",
    );
  } catch {
    return [];
  }
}

function writeStored(key: string | undefined, filters: StoredFilter[]): void {
  if (!key) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(filters));
  } catch {
    // Storage may be unavailable (private mode); the in-memory list still works.
  }
}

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
  const [query, setQuery] = useValue(props.query, "");
  const [sort, setSort] = useValue(props.sort, "Updated");
  const [groupBy, setGroupBy] = useValue(props.groupBy, "None");
  const [hidden, setHidden] = useValue(props.hiddenColumns, [] as string[]);
  const columns = props.columns ?? DEFAULT_COLUMNS;
  const filters = props.filters ?? [];
  const saved = props.savedFilters ?? [];
  const [stored, setStored] = React.useState<StoredFilter[]>([]);
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [saveName, setSaveName] = React.useState("");
  const storageKey = props.storageKey;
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
  };
  const columnLabels: Record<string, string> = {
    Key: t("filterColumnKey"),
    Summary: t("filterColumnSummary"),
    Status: t("filterColumnStatus"),
    Assignee: t("filterColumnAssignee"),
    Points: t("filterColumnPoints"),
  };

  // Load this bar's saved filters after mount (localStorage is client-only).
  React.useEffect(() => {
    setStored(readStored(storageKey));
  }, [storageKey]);

  const applyStored = (filter: StoredFilter) => {
    setQuery(filter.query);
    props.onQueryChange?.(filter.query);
    props.onApplyFilterState?.({ chips: filter.chips, query: filter.query });
  };

  const saveCurrent = () => {
    const label = saveName.trim();
    if (!label) return;
    const next: StoredFilter = {
      id: `stored:${Date.now().toString(36)}`,
      label,
      chips: filters.filter((chip) => chip.active).map((chip) => chip.id),
      query,
    };
    const merged = [...stored.filter((item) => item.label !== label), next];
    setStored(merged);
    writeStored(storageKey, merged);
    setSaveName("");
    setSaveOpen(false);
  };

  return (
    <div data-slot="filter-bar" className={cn("flex flex-wrap items-center gap-2", props.className)}>
      <div className="relative min-w-48 flex-1 sm:max-w-72">
        <Search className="absolute top-1.5 left-2.5 size-4 text-muted-foreground" />
        <Input
          aria-label={t("searchIssues")}
          placeholder={t("searchIssues")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            props.onQueryChange?.(event.target.value);
          }}
          className="h-7 pl-8 text-xs"
        />
      </div>
      <Button type="button" variant="secondary" size="sm" aria-label={t("filterMoreFilters")}>
        <SlidersHorizontal className="size-4" /> {t("filterFilters")}
      </Button>
      {filters.map((chip) => (
        <button
          key={chip.id}
          type="button"
          aria-pressed={chip.active}
          onClick={() => props.onToggleFilter?.(chip.id)}
          className={cn(
            "h-7 rounded-full border px-2.5 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/30",
            chip.active
              ? "border-primary/30 bg-primary-subtle text-primary-strong"
              : "border-border bg-card text-muted-foreground hover:bg-accent",
          )}
        >
          {chip.label}
        </button>
      ))}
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
        <DropdownMenu>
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
              <DropdownMenuItem key={filter.id} onSelect={() => applyStored(filter)}>
                {filter.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setSaveOpen(true)}>{t("filterSaveCurrent")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("filterSaveTitle")}</DialogTitle>
            <DialogDescription>{t("filterSaveDescription")}</DialogDescription>
          </DialogHeader>
          <Input
            aria-label={t("filterNameAria")}
            placeholder={t("filterNamePlaceholder")}
            value={saveName}
            onChange={(event) => setSaveName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") saveCurrent();
            }}
          />
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setSaveOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" onClick={saveCurrent} disabled={!saveName.trim()}>
              {t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export { FilterBar };
