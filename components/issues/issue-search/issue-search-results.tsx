"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Spinner } from "@/components/ui/spinner";
import type { LinkableIssue } from "@/lib/issues/types";
import { cn } from "@/lib/utils";

type IssueSearchResultsProps = {
  /** Id of the listbox, referenced by the input's `aria-controls`. */
  id: string;
  query: string;
  results: LinkableIssue[];
  loading: boolean;
  /** A search has come back at least once (no "no results" flash before that). */
  settled: boolean;
  error: string | null;
  onRetry: () => void;
  onPick: (issue: LinkableIssue) => void;
  /** Keyboard-active option, owned by the combobox. */
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  /** The chosen issue, when the host keeps a selection (link form). */
  selectedId?: string | null;
  disabled?: boolean;
  maxHeightClassName?: string;
  className?: string;
};

/** The title with the typed words marked, so a long list shows why each row matched. */
function MatchedTitle({ title, term }: { title: string; term: string }) {
  const needle = term.trim().toLowerCase();
  if (!needle) return title;
  const haystack = title.toLowerCase();
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, from)) {
    if (at > from) parts.push(title.slice(from, at));
    parts.push(
      <mark key={at} className="rounded-sm bg-highlight px-0.5 text-inherit">
        {title.slice(at, at + needle.length)}
      </mark>,
    );
    from = at + needle.length;
  }
  if (parts.length === 0) return title;
  if (from < title.length) parts.push(title.slice(from));
  return parts;
}

/**
 * The issue result list shared by the link form and the wiki picker: one row
 * per issue with its type, key, title and status. Loading, error/retry and the
 * empty note sit beside the listbox, never inside it, so the listbox holds
 * options only. The input keeps focus; the active option is announced through
 * `aria-activedescendant`.
 */
export function IssueSearchResults({
  id,
  query,
  results,
  loading,
  settled,
  error,
  onRetry,
  onPick,
  activeIndex,
  onActiveIndexChange,
  selectedId,
  disabled,
  maxHeightClassName = "max-h-72",
  className,
}: IssueSearchResultsProps) {
  const te = useTranslations("editor");
  const tc = useTranslations("common");
  const t = useTranslations("issues");
  const listRef = React.useRef<HTMLDivElement>(null);
  // A row the pointer is over becomes active without scrolling: only the arrow keys bring a row into view.
  const pointerMoved = React.useRef(false);
  const term = query.trim();
  const hasResults = results.length > 0;

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the active option changes
  React.useEffect(() => {
    if (pointerMoved.current) {
      pointerMoved.current = false;
      return;
    }
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  return (
    <div data-slot="issue-search-results" className={cn("flex min-w-0 flex-col", className)}>
      {/* The spinner already sits in the field; the words are only for a first load with nothing to show yet. */}
      {loading && !hasResults ? (
        <span className="flex items-center gap-2 px-1 py-3 text-sm text-muted-foreground">
          <Spinner /> {te("issueSearchLoading")}
        </span>
      ) : null}
      {error ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-danger-subtle px-3 py-2">
          <span role="alert" className="text-sm text-danger-strong">
            {error}
          </span>
          <button
            type="button"
            className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline pointer-coarse:py-2"
            onClick={onRetry}
          >
            {tc("retry")}
          </button>
        </div>
      ) : null}
      {/* The frame clips the scrollbar to the rounded corners. */}
      <div className={cn(hasResults && "overflow-hidden rounded-lg border border-border bg-card")}>
        <div
          ref={listRef}
          id={id}
          role="listbox"
          aria-label={te("issuePickerTitle")}
          aria-busy={loading || undefined}
          onMouseLeave={() => {
            pointerMoved.current = false;
          }}
          className={cn(
            "flex flex-col gap-0.5 overflow-y-auto overscroll-contain transition-opacity",
            hasResults ? "p-1" : "hidden",
            loading && hasResults && "opacity-60",
            maxHeightClassName,
          )}
        >
          {results.map((issue, index) => {
            const selected = selectedId === issue.id;
            return (
              <button
                key={issue.id}
                id={`${id}-${issue.id}`}
                type="button"
                role="option"
                // The input owns the keyboard (arrows, Enter); rows are not extra tab stops.
                tabIndex={-1}
                disabled={disabled}
                aria-selected={selected}
                data-active={index === activeIndex}
                onMouseMove={() => {
                  if (index === activeIndex) return;
                  pointerMoved.current = true;
                  onActiveIndexChange(index);
                }}
                onClick={() => onPick(issue)}
                className={cn(
                  "flex h-9 w-full shrink-0 items-center gap-2 rounded-md px-2 text-left text-sm outline-none transition-colors disabled:opacity-60 pointer-coarse:h-11",
                  index === activeIndex && "bg-accent",
                  selected && "bg-primary-subtle",
                  selected && index === activeIndex && "ring-1 ring-primary/30 ring-inset",
                )}
              >
                <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
                <IssueKey projectKey={issue.projectKey} number={issue.number} />
                <span className="min-w-0 flex-1 truncate" title={issue.title}>
                  <MatchedTitle title={issue.title} term={term} />
                </span>
                {issue.typeName ? <span className="shrink-0 text-xs text-muted-foreground max-sm:hidden">{issue.typeName}</span> : null}
                <StatusLozenge category={issue.category} label={issue.statusName} />
                {selectedId !== undefined ? (
                  <Check aria-hidden="true" className={cn("size-4 shrink-0 text-primary", !selected && "invisible")} />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      {settled && !loading && !error && !hasResults ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
          {term ? t("noIssuesMatch", { query }) : te("issueNoResults")}
        </p>
      ) : null}
    </div>
  );
}
