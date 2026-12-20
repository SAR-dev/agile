"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { searchLinkableIssuesAction } from "@/app/actions/issues";
import { Input } from "@/components/ui/input";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Spinner } from "@/components/ui/spinner";
import type { LinkableIssue } from "@/lib/issues/types";
import { cn } from "@/lib/utils";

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
};

/**
 * The debounced issue search used by the wiki issue picker and inline
 * related-issue forms: one input, a result row per issue and the
 * loading/error/retry/empty states in one place.
 */
export function InlineIssueSearch({
  workspaceId,
  onPick,
  exclude,
  autoFocus,
  enabled = true,
  maxHeightClassName = "max-h-72",
  className,
}: InlineIssueSearchProps) {
  const te = useTranslations("editor");
  const tc = useTranslations("common");
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<LinkableIssue[]>([]);
  // The first search starts right after mount (when enabled): begin in the loading state so nothing flashes first.
  const [loading, setLoading] = React.useState(enabled);
  // "No results" is only true once a search has actually come back; before that there is nothing to say.
  const [settled, setSettled] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryNonce is an intentional re-run trigger for the Retry button
  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    setSearchError(null);
    const timer = window.setTimeout(
      () => {
        void searchLinkableIssuesAction({ workspaceId, query })
          .then((result) => {
            if (cancelled) return;
            if (result.ok) {
              setResults(result.data);
            } else {
              setResults([]);
              setSearchError(result.error.message);
            }
          })
          .catch(() => {
            if (!cancelled) {
              setResults([]);
              setSearchError(te("issueSearchFailed"));
            }
          })
          .finally(() => {
            if (cancelled) return;
            setLoading(false);
            setSettled(true);
          });
      },
      query ? 200 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      // Folded (or unmounted) mid-request: the answer is dropped, so do not leave a spinner behind for the next open.
      setLoading(false);
    };
  }, [enabled, query, workspaceId, retryNonce, te]);

  const visible = exclude ? results.filter((issue) => !exclude(issue)) : results;

  return (
    <div data-slot="inline-issue-search" className={cn("flex min-w-0 flex-col gap-2", className)}>
      <Input
        autoFocus={autoFocus}
        aria-label={te("issueSearchPlaceholder")}
        placeholder={te("issueSearchPlaceholder")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <section
        className={cn("flex flex-col gap-1 overflow-y-auto", maxHeightClassName)}
        aria-busy={loading || undefined}
        aria-label={te("issuePickerTitle")}
      >
        {loading ? (
          <span className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
            <Spinner /> {te("issueSearchLoading")}
          </span>
        ) : null}
        {searchError ? (
          <div className="flex items-center justify-between gap-2 py-2">
            <span role="alert" className="text-sm text-destructive">
              {searchError}
            </span>
            <button
              type="button"
              className="text-sm text-primary underline-offset-4 hover:underline"
              onClick={() => setRetryNonce((n) => n + 1)}
            >
              {tc("retry")}
            </button>
          </div>
        ) : null}
        {visible.map((issue) => (
          <button
            key={issue.id}
            type="button"
            onClick={() => onPick(issue)}
            className="flex h-9 items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent pointer-coarse:h-11"
          >
            <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
            <IssueKey projectKey={issue.projectKey} number={issue.number} />
            <span className="min-w-0 flex-1 truncate">{issue.title}</span>
            <StatusLozenge category={issue.category} label={issue.statusName} />
          </button>
        ))}
        {settled && !loading && !searchError && visible.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{te("issueNoResults")}</p>
        ) : null}
      </section>
    </div>
  );
}
