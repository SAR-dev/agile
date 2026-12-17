"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { searchLinkableIssuesAction } from "@/app/actions/issues";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Spinner } from "@/components/ui/spinner";
import type { LinkableIssue } from "@/lib/issues/types";
import type { IssueChipData } from "./issue-node";
import { chipStatusFromCategory } from "./issue-node-base";

/** Search-and-pick dialog for inserting an issue chip into the page. */
export function IssuePicker({
  open,
  onOpenChange,
  workspaceId,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  onPick: (chip: IssueChipData) => void;
}) {
  const te = useTranslations("editor");
  const tc = useTranslations("common");
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<LinkableIssue[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryNonce is an intentional re-run trigger for the Retry button
  React.useEffect(() => {
    if (!open) return;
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
            if (!cancelled) setLoading(false);
          });
      },
      query ? 200 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, workspaceId, retryNonce, te]);

  const pick = (issue: LinkableIssue) => {
    onPick({ projectKey: issue.projectKey, number: issue.number, title: issue.title, status: chipStatusFromCategory(issue.category) });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{te("issuePickerTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{te("issuePickerDescription")}</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          aria-label={te("issueSearchPlaceholder")}
          placeholder={te("issueSearchPlaceholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="flex max-h-72 flex-col gap-1 overflow-y-auto" aria-busy={loading || undefined}>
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
          {results.map((issue) => (
            <button
              key={issue.id}
              type="button"
              onClick={() => pick(issue)}
              className="flex h-9 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
            >
              <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
              <IssueKey projectKey={issue.projectKey} number={issue.number} />
              <span className="min-w-0 flex-1 truncate">{issue.title}</span>
              <StatusLozenge category={issue.category} label={issue.statusName} />
            </button>
          ))}
          {!loading && !searchError && results.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{te("issueNoResults")}</p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
