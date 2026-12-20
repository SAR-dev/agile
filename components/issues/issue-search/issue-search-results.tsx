"use client";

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

/**
 * The issue result list shared by the link form and the wiki picker: one row
 * per issue with its type, key, title and status, plus loading, error/retry
 * and empty states. The input keeps focus; the active option is announced
 * through `aria-activedescendant`.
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
  const term = query.trim();

  // Keep the keyboard-active row in view while the arrows move through a long list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the active option changes
  React.useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  return (
    <div
      ref={listRef}
      id={id}
      role="listbox"
      aria-label={te("issuePickerTitle")}
      aria-busy={loading || undefined}
      className={cn("flex min-h-9 flex-col gap-0.5 overflow-y-auto", maxHeightClassName, className)}
    >
      {loading ? (
        <span className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
          <Spinner /> {te("issueSearchLoading")}
        </span>
      ) : null}
      {error ? (
        <div className="flex items-center justify-between gap-2 py-2">
          <span role="alert" className="text-sm text-destructive">
            {error}
          </span>
          <button type="button" className="text-sm text-primary underline-offset-4 hover:underline" onClick={onRetry}>
            {tc("retry")}
          </button>
        </div>
      ) : null}
      {results.map((issue, index) => (
        <button
          key={issue.id}
          id={`${id}-${issue.id}`}
          type="button"
          role="option"
          disabled={disabled}
          aria-selected={selectedId === issue.id}
          data-active={index === activeIndex}
          onMouseEnter={() => onActiveIndexChange(index)}
          onClick={() => onPick(issue)}
          className={cn(
            "flex h-9 w-full shrink-0 items-center gap-2 rounded-md px-2 text-left text-sm outline-none pointer-coarse:h-11",
            index === activeIndex && "bg-accent",
            selectedId === issue.id && "bg-primary-subtle",
          )}
        >
          <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
          <IssueKey projectKey={issue.projectKey} number={issue.number} />
          <span className="min-w-0 flex-1 truncate">{issue.title}</span>
          <StatusLozenge category={issue.category} label={issue.statusName} />
        </button>
      ))}
      {settled && !loading && !error && results.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{term ? t("noIssuesMatch", { query }) : te("issueNoResults")}</p>
      ) : null}
    </div>
  );
}
