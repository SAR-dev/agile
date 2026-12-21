"use client";

import type { LinkableIssue } from "@/lib/issues/types";
import { IssueSearch } from "./issue-search/issue-search";

type InlineIssueSearchProps = {
  workspaceId: string;
  onPick: (issue: LinkableIssue) => void;
  /** Hides results that cannot be picked, for example issues the page already links. */
  exclude?: (issue: LinkableIssue) => boolean;
  autoFocus?: boolean;
  /**
   * `false` holds the search back (no request, no loading or empty message), for a form that sits folded in the
   * page and may never be opened. It searches as soon as this turns true, and again each time it turns true.
   */
  enabled?: boolean;
  /** Height cap for the result list; omit to grow in place. */
  maxHeightClassName?: string;
  className?: string;
  collapseResults?: boolean;
};

/**
 * Back-compat name for the shared issue search used by the wiki issue picker
 * and the inline related-issue form. New hosts should use `IssueSearch`.
 */
export function InlineIssueSearch({
  workspaceId,
  onPick,
  exclude,
  autoFocus,
  enabled,
  maxHeightClassName,
  className,
  collapseResults,
}: InlineIssueSearchProps) {
  return (
    <IssueSearch
      workspaceId={workspaceId}
      onPick={onPick}
      exclude={exclude}
      autoFocus={autoFocus}
      enabled={enabled}
      maxHeightClassName={maxHeightClassName}
      className={className}
      collapseResults={collapseResults}
    />
  );
}
