"use client";

import { ArrowDownUp, Bookmark, Columns3, Rows3, Search, SlidersHorizontal } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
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

type FilterBarProps = {
  query?: string;
  onQueryChange?: (query: string) => void;
  filters?: FilterChip[];
  onToggleFilter?: (id: string) => void;
  sort?: string;
  onSortChange?: (value: string) => void;
  groupBy?: string;
  onGroupByChange?: (value: string) => void;
  columns?: string[];
  hiddenColumns?: string[];
  onToggleColumn?: (id: string) => void;
  savedFilters?: SavedFilter[];
  onApplySaved?: (id: string) => void;
  className?: string;
};

const SORTS = ["Updated", "Created", "Priority", "Due date"];
const GROUPS = ["None", "Status", "Assignee", "Epic"];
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
  const [query, setQuery] = useValue(props.query, "");
  const [sort, setSort] = useValue(props.sort, "Updated");
  const [groupBy, setGroupBy] = useValue(props.groupBy, "None");
  const [hidden, setHidden] = useValue(props.hiddenColumns, [] as string[]);
  const columns = props.columns ?? DEFAULT_COLUMNS;
  const filters = props.filters ?? [];
  const saved = props.savedFilters ?? [];

  return (
    <div data-slot="filter-bar" className={cn("flex flex-wrap items-center gap-2", props.className)}>
      <div className="relative min-w-48 flex-1 sm:max-w-72">
        <Search className="absolute top-1.5 left-2.5 size-4 text-muted-foreground" />
        <Input
          aria-label="Search issues"
          placeholder="Search issues"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            props.onQueryChange?.(event.target.value);
          }}
          className="h-7 pl-8 text-xs"
        />
      </div>
      <Button type="button" variant="secondary" size="sm" aria-label="More filters">
        <SlidersHorizontal className="size-4" /> Filters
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
              <ArrowDownUp className="size-4" /> Sort: {sort}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Sort by</DropdownMenuLabel>
            {SORTS.map((item) => (
              <DropdownMenuItem
                key={item}
                onSelect={() => {
                  setSort(item);
                  props.onSortChange?.(item);
                }}
              >
                {item}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="secondary" size="sm">
              <Rows3 className="size-4" /> Group: {groupBy}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Group by</DropdownMenuLabel>
            {GROUPS.map((item) => (
              <DropdownMenuItem
                key={item}
                onSelect={() => {
                  setGroupBy(item);
                  props.onGroupByChange?.(item);
                }}
              >
                {item}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="secondary" size="sm">
              <Columns3 className="size-4" /> Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
            {columns.map((column) => (
              <DropdownMenuCheckboxItem
                key={column}
                checked={!hidden.includes(column)}
                onCheckedChange={() => {
                  setHidden(hidden.includes(column) ? [...hidden, column] : hidden.filter((item) => item !== column));
                  props.onToggleColumn?.(column);
                }}
              >
                {column}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="secondary" size="sm">
              <Bookmark className="size-4" /> Saved
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Saved filters</DropdownMenuLabel>
            {saved.length === 0 ? <DropdownMenuItem disabled>No saved filters</DropdownMenuItem> : null}
            {saved.map((filter) => (
              <DropdownMenuItem key={filter.id} onSelect={() => props.onApplySaved?.(filter.id)}>
                {filter.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem>Save current filter…</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export { FilterBar };
