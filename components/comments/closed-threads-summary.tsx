"use client";

import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

/**
 * The quiet "N threads closed" line at the end of a discussion, and the closed
 * threads it discloses. Presentational: the caller loads the threads when opened.
 */
export function ClosedThreadsSummary({
  count,
  open,
  onToggle,
  loading,
  hasMore,
  onLoadMore,
  toggleRef,
  children,
}: {
  /** Closed threads in the whole discussion, loaded or not. */
  count: number;
  open: boolean;
  onToggle: () => void;
  loading?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  /** Lets the caller move focus here after closing a thread. */
  toggleRef?: React.Ref<HTMLButtonElement>;
  /** The loaded closed threads. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("tickets");
  const regionId = React.useId();
  if (count <= 0) return null;
  return (
    <div data-slot="closed-threads" className="flex flex-col gap-1 border-t border-border pt-2">
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={regionId}
        onClick={onToggle}
        className="flex w-fit items-center gap-1 rounded-md py-1 pr-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 max-md:min-h-11"
      >
        <ChevronRight className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")} aria-hidden="true" />
        {t("closedThreadsCount", { count })}
      </button>
      {/* Always in the DOM so `aria-controls` points at something while folded. */}
      <div id={regionId} hidden={!open} className="flex flex-col">
        {open ? children : null}
        {open && loading ? (
          <p className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
            <Spinner /> {t("loadingClosedThreads")}
          </p>
        ) : null}
        {open && hasMore && !loading ? (
          <div className="py-1">
            <Button type="button" variant="secondary" size="sm" onClick={onLoadMore}>
              {t("showOlderClosedThreads")}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
