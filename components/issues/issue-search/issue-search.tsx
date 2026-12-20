"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Kbd } from "@/components/ui/kbd";
import type { LinkableIssue } from "@/lib/issues/types";
import { cn } from "@/lib/utils";
import { IssueSearchInput } from "./issue-search-input";
import { IssueSearchResults } from "./issue-search-results";
import { useIssueSearch } from "./use-issue-search";

type IssueSearchProps = {
  workspaceId?: string;
  search?: (query: string) => Promise<LinkableIssue[]>;
  items?: LinkableIssue[];
  enabled?: boolean;
  exclude?: (issue: LinkableIssue) => boolean;
  onPick: (issue: LinkableIssue) => void;
  onEscape?: () => void;
  selectedId?: string | null;
  /** A chosen issue kept at the top even when the current search no longer returns it. */
  pin?: LinkableIssue | null;
  /** Accessible name and default placeholder for the field (defaults to the editor search text). */
  inputLabel?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  /** Rendered between the input and the result list (the link form's relation picker). */
  beforeResults?: React.ReactNode;
  maxHeightClassName?: string;
  className?: string;
};

/**
 * The one issue search, ready to use: input, combobox keyboard model
 * (`↑`/`↓` move, `Enter` picks, `Esc` escapes) and the shared result list.
 * Hosts add what surrounds it - a relation picker, a footer, a dialog.
 */
export function IssueSearch({
  workspaceId,
  search,
  items,
  enabled = true,
  exclude,
  onPick,
  onEscape,
  selectedId,
  pin,
  inputLabel,
  autoFocus,
  disabled,
  beforeResults,
  maxHeightClassName,
  className,
}: IssueSearchProps) {
  const te = useTranslations("editor");
  const listId = React.useId();
  const { query, setQuery, results, loading, settled, error, retry } = useIssueSearch({
    workspaceId,
    search,
    items,
    enabled,
    fallbackError: te("issueSearchFailed"),
  });
  const filtered = exclude ? results.filter((issue) => !exclude(issue)) : results;
  // A selected issue stays reachable (and visibly selected) even when the query no longer matches it.
  const visible = pin && !filtered.some((issue) => issue.id === pin.id) ? [pin, ...filtered] : filtered;
  const [activeIndex, setActiveIndex] = React.useState(0);

  // A new query starts at the top of its results. Picking an issue (which pins it) must not throw the cursor back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the query changes
  React.useEffect(() => setActiveIndex(0), [query]);

  // Results can shrink under a cursor that was further down: clamp rather than point at nothing.
  const current = Math.min(activeIndex, Math.max(visible.length - 1, 0));
  const active = visible[current];
  const optionId = (issue: LinkableIssue) => `${listId}-${issue.id}`;

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (visible.length === 0) return;
      event.preventDefault();
      setActiveIndex(event.key === "ArrowDown" ? Math.min(current + 1, visible.length - 1) : Math.max(current - 1, 0));
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      // Only when the caret has nowhere to go, so editing the text still works.
      const input = event.currentTarget;
      const atEdge = event.key === "Home" ? input.selectionStart === 0 : input.selectionEnd === input.value.length;
      if (!atEdge || visible.length === 0) return;
      event.preventDefault();
      setActiveIndex(event.key === "Home" ? 0 : visible.length - 1);
      return;
    }
    if (event.key === "Enter" && active) {
      event.preventDefault();
      onPick(active);
      return;
    }
    if (event.key === "Escape") onEscape?.();
  };

  return (
    <div data-slot="issue-search" className={cn("flex min-w-0 flex-col gap-2", className)}>
      <IssueSearchInput
        autoFocus={autoFocus}
        disabled={disabled}
        loading={loading}
        label={inputLabel ?? te("issueSearchPlaceholder")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery("")}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={visible.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active ? optionId(active) : undefined}
      />
      {beforeResults}
      <IssueSearchResults
        id={listId}
        query={query}
        results={visible}
        loading={loading}
        settled={settled}
        error={error}
        onRetry={retry}
        onPick={onPick}
        activeIndex={current}
        onActiveIndexChange={setActiveIndex}
        selectedId={selectedId}
        disabled={disabled}
        maxHeightClassName={maxHeightClassName}
      />
      {visible.length > 0 ? (
        <p className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground max-sm:hidden pointer-coarse:hidden">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          {te("issueSearchHintMove")}
          <Kbd>↵</Kbd>
          {te("issueSearchHintPick")}
        </p>
      ) : null}
    </div>
  );
}
