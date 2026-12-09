"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Client-side paging for lists that can grow without bound. The page index is clamped, so deleting the last
 * row of the last page (or narrowing a search) never leaves the list on an empty page.
 */
function usePagination<T>(items: readonly T[], pageSize: number) {
  const [requested, setPage] = React.useState(0);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requested, pageCount - 1);
  const start = page * pageSize;
  const pageItems = React.useMemo(() => items.slice(start, start + pageSize), [items, start, pageSize]);
  return {
    page,
    pageCount,
    pageItems,
    total: items.length,
    from: items.length === 0 ? 0 : start + 1,
    to: start + pageItems.length,
    setPage,
  };
}

/** "1–25 of 600" plus Previous and Next. Renders nothing when everything fits on one page. */
function Pagination({
  page,
  pageCount,
  from,
  to,
  total,
  onPageChange,
  label = "items",
  className,
}: {
  page: number;
  pageCount: number;
  from: number;
  to: number;
  total: number;
  onPageChange: (page: number) => void;
  label?: string;
  className?: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav
      data-slot="pagination"
      aria-label={`${label} pages`}
      className={cn("flex items-center justify-between gap-2 border-t border-border px-3 py-2", className)}
    >
      <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
        {from}–{to} of {total} {label}
      </span>
      <span className="flex items-center gap-1">
        <span className="mr-1 text-xs tabular-nums text-muted-foreground">
          Page {page + 1} of {pageCount}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label="Previous page"
          disabled={page === 0}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label="Next page"
          disabled={page >= pageCount - 1}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight className="size-4" />
        </Button>
      </span>
    </nav>
  );
}

export { Pagination, usePagination };
